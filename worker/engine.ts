import { probe } from "./probe";
import type { Monitor } from "../shared/schema";
export type Env = {
  DB: D1Database;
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
) {
  const at = now(),
    token = crypto.randomUUID();
  const m = await db
    .prepare(
      "UPDATE monitors SET lease=?,lease_until=? WHERE id=? AND paused=0 AND lease_until<=? AND (? OR due<=?) AND (checked IS NULL OR checked<=?) RETURNING *",
    )
    .bind(token, at + 40, id, at, +manual, at, at - 15)
    .first<Monitor & { failures: number }>();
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
  const r = await probe(m, trustedHosts);
  const status = r.ok
    ? r.ms !== null && r.ms > m.slow
      ? "degraded"
      : "online"
    : m.failures >= 1
      ? "down"
      : "verifying";
  const stmt = (sql: string, ...args: unknown[]) =>
    db.prepare(sql).bind(...args);
  const guard = " FROM monitors WHERE id=? AND lease=?";
  const aggregates = (["hour", "day"] as const).map((unit) => {
    const table = unit === "day" ? "daily" : "hourly",
      bucket = unit === "day" ? day : Math.floor(at / 3600) * 3600;
    return stmt(
      "INSERT INTO " +
        table +
        " SELECT id,?,1,?,?,?" +
        guard +
        " ON CONFLICT(monitor," +
        unit +
        ") DO UPDATE SET total=total+1,passed=passed+excluded.passed,latency=latency+excluded.latency,measured=measured+excluded.measured",
      bucket,
      +r.ok,
      r.ms ?? 0,
      +(r.ms !== null),
      id,
      token,
    );
  });
  await db.batch([
    stmt(
      "INSERT INTO checks(monitor,at,ok,ms,code,error) SELECT id,?,?,?,?,?" +
        guard,
      at,
      +r.ok,
      r.ms,
      r.code,
      r.error,
      id,
      token,
    ),
    ...aggregates,
    stmt(
      "UPDATE monitors SET checked=?,due=?,lease=NULL,lease_until=0,status=?,code=?,ms=?,error=?,failures=? WHERE id=? AND lease=?",
      at,
      at + (status === "verifying" ? 60 : m.interval * 60),
      status,
      r.code,
      r.ms,
      r.error,
      r.ok ? 0 : m.failures + 1,
      id,
      token,
    ),
  ]);
  return true;
}
export async function tick(db: D1Database, time: number, trustedHosts = "") {
  const at = Math.floor(time / 1000);
  const due = await db
    .prepare(
      "SELECT id FROM monitors WHERE paused=0 AND due<=? AND lease_until<=? ORDER BY due LIMIT 3",
    )
    .bind(at, at)
    .all<{ id: string }>();
  // At most two simultaneous probes and four concurrent DNS lookups.
  for (let i = 0; i < due.results.length; i += 2)
    await Promise.all(
      due.results
        .slice(i, i + 2)
        .map((m) => run(db, m.id, false, trustedHosts)),
    );
  if (Math.floor(at / 60) % 10 === 0) {
    await db.batch([
      db
        .prepare(
          "DELETE FROM checks WHERE id IN (SELECT id FROM checks WHERE at<? LIMIT 48)",
        )
        .bind(at - 30 * 86400),
      db.prepare("DELETE FROM hourly WHERE hour<?").bind(at - 2 * 86400),
      db.prepare("DELETE FROM sessions WHERE expires<=?").bind(at),
      db.prepare("DELETE FROM counters WHERE expires<=?").bind(at),
      db.prepare("DELETE FROM audit WHERE at<?").bind(at - 90 * 86400),
    ]);
  }
}
