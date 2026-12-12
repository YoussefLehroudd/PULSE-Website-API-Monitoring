import { probe } from "./probe";
import { transition } from "./incidents";
import type { Monitor } from "../shared/schema";
export type Env = {
  DB: D1Database;
  HEADER_KEY?: string;
  OWNER_KEY_HASH: string;
  TRUSTED_FETCH_HOSTS?: string;
};
export const now = () => Math.floor(Date.now() / 1000);
export async function reserve(
  db: D1Database,
  key: string,
  max: number,
  expires: number,
) {
  const r = await db
    .prepare(
      "INSERT INTO counters VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<? RETURNING count",
    )
    .bind(key, expires, max)
    .first();
  return !!r;
}
export async function run(
  db: D1Database,
  id: string,
  manual = false,
  trustedHosts = "",
  secret = "",
  account?:string,
) {
  const at = now(),
    token = crypto.randomUUID();
  const m = await db
    .prepare(
      "UPDATE monitors SET lease=?,lease_until=? WHERE id=? AND (? IS NULL OR account=?) AND (account='owner' OR EXISTS(SELECT 1 FROM members WHERE members.id=monitors.account AND disabled=0 AND verifier IS NOT NULL)) AND paused=0 AND lease_until<=? AND (? OR due<=?) AND (checked IS NULL OR checked<=? - CASE WHEN method='POST' THEN 300 ELSE 15 END) RETURNING *",
    )
    .bind(token, at + 40, id,account??null,account??null, at, +manual, at, at)
    .first<
      Monitor & {account:string;
        failures: number;
        confirmed_failures: number;
        confirmed_failure_at: number | null;
      }
    >();
  if (!m) return false;
  const day = Math.floor(at / 86400) * 86400;
  if (!(await reserve(db, "checks:" + day, 3600, day + 86400))) {
    await db
      .prepare(
        "UPDATE monitors SET due=?,lease=NULL,lease_until=0 WHERE id=? AND lease=?",
      )
      .bind(day + 86400, id, token)
      .run();
    return false;
  }
  const maintenance = !!(await db
    .prepare(
      "SELECT 1 FROM maintenance_targets t JOIN maintenance_windows w ON w.id=t.window_id WHERE t.monitor=? AND w.starts<=? AND w.ends>? LIMIT 1",
    )
    .bind(id, at, at)
    .first());
  const r = await probe(m, trustedHosts, secret);
  const next = transition(r, m, at);
  const active = await db
    .prepare(
      "SELECT id,recovery_count FROM incidents WHERE monitor=? AND resolved IS NULL",
    )
    .bind(id)
    .first<{ id: number; recovery_count: number }>();
  const recovering =
    !!active && r.ok && active.recovery_count + 1 < (m.recoveries_needed ?? 2);
  const status = maintenance
    ? "maintenance"
    : recovering
      ? "recovering"
      : active && !r.ok && next.classification !== "unknown"
        ? "down"
        : next.status;
  const stmt = (sql: string, ...args: unknown[]) =>
    db.prepare(sql).bind(...args);
  const guard = " FROM monitors WHERE id=? AND lease=?";
  const aggregates = (["hour", "day"] as const).map((unit) => {
    const table = unit === "day" ? "daily" : "hourly",
      bucket = unit === "day" ? day : Math.floor(at / 3600) * 3600;
    return stmt(
      "INSERT INTO " +
        table +
        " (monitor," +
        unit +
        ",total,passed,latency,measured,inconclusive,planned) SELECT id,?,1,?,?,?,?,?" +
        guard +
        " ON CONFLICT(monitor," +
        unit +
        ") DO UPDATE SET total=total+1,passed=passed+excluded.passed,latency=latency+excluded.latency,measured=measured+excluded.measured,inconclusive=inconclusive+excluded.inconclusive,planned=planned+excluded.planned",
      bucket,
      +(r.ok && !maintenance),
      r.ms ?? 0,
      +(r.ms !== null),
      +(!maintenance && next.classification === "unknown"),
      +maintenance,
      id,
      token,
    );
  });
  const incidentWrites: D1PreparedStatement[] = [];
  if (!maintenance && !active && next.status === "down") {
    incidentWrites.push(
      stmt(
        "INSERT INTO incidents(monitor,started,detected,reason) SELECT id,?,?,?" +
          guard +
          " ON CONFLICT DO NOTHING",
        next.first,
        at,
        r.error ?? "Unexpected HTTP status",
        id,
        token,
      ),
      stmt(
        "INSERT INTO incident_events(incident,at,kind,detail) SELECT i.id,?,'opened',i.reason FROM incidents i JOIN monitors m ON m.id=i.monitor WHERE m.id=? AND m.lease=? AND i.resolved IS NULL AND i.detected=? AND NOT EXISTS (SELECT 1 FROM incident_events e WHERE e.incident=i.id AND e.kind='opened')",
        at,
        id,
        token,
        at,
      ),
    );
  } else if (!maintenance && active && (r.ok || active.recovery_count > 0)) {
    const resolved =
      r.ok && active.recovery_count + 1 >= (m.recoveries_needed ?? 2);
    const kind = resolved ? "resolved" : r.ok ? "recovering" : "recovery_reset";
    incidentWrites.push(
      stmt(
        "INSERT INTO incident_events(incident,at,kind,detail) SELECT i.id,?,?,? FROM incidents i JOIN monitors m ON m.id=i.monitor WHERE i.id=? AND i.resolved IS NULL AND m.id=? AND m.lease=?",
        at,
        kind,
        r.error,
        active.id,
        id,
        token,
      ),
      stmt(
        "UPDATE incidents SET recovery_count=?,resolved=? WHERE id=? AND resolved IS NULL AND EXISTS (SELECT 1 FROM monitors WHERE id=? AND lease=?)",
        r.ok ? active.recovery_count + 1 : 0,
        resolved ? at : null,
        active.id,
        id,
        token,
      ),
    );
  }
  // Record only newly confirmed transitions, inside the observation transaction.
  // No historical backfill and no notification for inconclusive or maintenance samples.
  if (!maintenance && ((!active && next.status === "down") ||
      (active && r.ok && active.recovery_count + 1 >= (m.recoveries_needed ?? 2)))) {
    const kind = active ? "resolved" : "opened";
    const member=m.account!=="owner";
    incidentWrites.push(stmt(
      member?"INSERT INTO member_events(account,incident,monitor,monitor_name,kind,at) SELECT m.account,i.id,m.id,m.name,?,? FROM incidents i JOIN monitors m ON m.id=i.monitor JOIN members s ON s.id=m.account WHERE m.id=? AND m.lease=? AND s.enabled=1 AND (?='opened' OR s.recovery=1) AND ((?='opened' AND i.detected=? AND i.resolved IS NULL) OR (?='resolved' AND i.id=? AND i.resolved=?)) ON CONFLICT DO NOTHING":
      "INSERT INTO notification_events(incident,monitor,monitor_name,kind,at) SELECT i.id,m.id,m.name,?,? FROM incidents i JOIN monitors m ON m.id=i.monitor JOIN notification_settings s ON s.id=1 WHERE m.id=? AND m.lease=? AND s.enabled=1 AND (?='opened' OR s.recovery=1) AND ((?='opened' AND i.detected=? AND i.resolved IS NULL) OR (?='resolved' AND i.id=? AND i.resolved=?)) ON CONFLICT DO NOTHING",
      kind,at,id,token,kind,kind,at,kind,active?.id??0,at
    ));
    if(!member)incidentWrites.push(stmt("INSERT INTO notification_deliveries(id,event_id,channel,revision,message,created,due) SELECT lower(hex(randomblob(16))),n.id,c.channel,c.revision,'PULSE: ' || n.monitor_name || CASE n.kind WHEN 'opened' THEN ' — confirmed outage' ELSE ' — recovered' END,n.at,n.at FROM notification_events n JOIN monitors m ON m.id=n.monitor CROSS JOIN notification_channels c WHERE n.monitor=? AND m.lease=? AND n.kind=? AND n.at=? AND c.enabled=1 AND c.cipher IS NOT NULL ON CONFLICT(event_id,channel) DO NOTHING",id,token,kind,at));
  }
  await db.batch([
    stmt(
      "INSERT INTO checks(monitor,at,ok,ms,code,error,classification,maintenance) SELECT id,?,?,?,?,?,?,?" +
        guard,
      at,
      +r.ok,
      r.ms,
      r.code,
      r.error,
      next.classification,
      +maintenance,
      id,
      token,
    ),
    ...aggregates,
    ...incidentWrites,
    ...(maintenance && active?.recovery_count
      ? [
          stmt(
            "UPDATE incidents SET recovery_count=0 WHERE id=? AND EXISTS(SELECT 1 FROM monitors WHERE id=? AND lease=?)",
            active.id,
            id,
            token,
          ),
        ]
      : []),
    stmt(
      "UPDATE monitors SET checked=?,due=?,lease=NULL,lease_until=0,status=?,code=?,ms=?,error=?,failures=?,confirmed_failures=?,confirmed_failure_at=? WHERE id=? AND lease=?",
      at,
      at +
        (["verifying", "recovering"].includes(status) ? 60 : m.interval * 60),
      status,
      r.code,
      r.ms,
      r.error,
      r.ok ? 0 : m.failures + 1,
      maintenance ? 0 : next.failures,
      maintenance ? null : next.first,
      id,
      token,
    ),
  ]);
  return true;
}
export async function tick(
  db: D1Database,
  time: number,
  trustedHosts = "",
  secret = "",
) {
  const at = Math.floor(time / 1000);
  const due = await db
    .prepare(
      "SELECT id FROM monitors WHERE (account='owner' OR EXISTS(SELECT 1 FROM members WHERE members.id=monitors.account AND disabled=0 AND verifier IS NOT NULL)) AND paused=0 AND due<=? AND lease_until<=? ORDER BY due LIMIT 3",
    )
    .bind(at, at)
    .all<{ id: string }>();
  // At most two simultaneous probes and four concurrent DNS lookups.
  for (let i = 0; i < due.results.length; i += 2)
    await Promise.all(
      due.results
        .slice(i, i + 2)
        .map((m) => run(db, m.id, false, trustedHosts, secret)),
    );
  if (Math.floor(at / 60) % 10 === 0) {
    await db.batch([
      db
        .prepare(
          "DELETE FROM checks WHERE id IN (SELECT id FROM checks WHERE at<? LIMIT 48)",
        )
        .bind(at - 30 * 86400),
      db.prepare("DELETE FROM traffic WHERE id IN (SELECT id FROM traffic WHERE at<? LIMIT 32)").bind(at-30*86400),
      db.prepare("DELETE FROM hourly WHERE hour<?").bind(at - 2 * 86400),
      db.prepare("DELETE FROM member_events WHERE id IN (SELECT id FROM member_events WHERE at<? LIMIT 48)").bind(at-90*86400),
      db.prepare("DELETE FROM sessions WHERE expires<=?").bind(at),
      db.prepare("DELETE FROM counters WHERE expires<=?").bind(at),
      db.prepare("DELETE FROM audit WHERE at<?").bind(at - 90 * 86400),
      db.prepare("DELETE FROM notification_events WHERE id IN (SELECT id FROM notification_events WHERE at<? LIMIT 48)").bind(at - 90 * 86400),
    ]);
  }
}
