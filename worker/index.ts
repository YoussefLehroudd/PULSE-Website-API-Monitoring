import {traffic,publicTraffic} from "./traffic";
import { Hono } from "hono";
import { getCookie, deleteCookie } from "hono/cookie";
import { bodyLimit } from "hono/body-limit";
import { workspace } from "./workspace";
import { delivery, processDeliveries } from "./delivery";
import { notifications } from "./notifications";
import { validHeaders, seal } from "./headers";
import { nativeHost } from "./probe";
import { advanced, config } from "../shared/schema";
import { type Env, now, reserve, run, tick } from "./engine";
const api = new Hono<{ Bindings: Env }>();
import {session, digest, enter, authenticated, access, admin} from "./accounts";
api.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
  if (
    !["GET", "HEAD"].includes(c.req.method) &&
    !(c.req.method==="POST" && c.req.path==="/api/visit" && c.req.header("Content-Type")?.split(";")[0]==="text/plain") &&
    (c.req.header("Origin") !== new URL(c.req.url).origin ||
      c.req.header("Content-Type") !== "application/json")
  )
    return c.json({ error: "Invalid request origin or content type" }, 403);
  await next();
});
api.use(
  "*",
  bodyLimit({
    maxSize: 4096,
    onError: (c) => c.json({ error: "Request too large" }, 413),
  }),
);
api.get("/api/health", (c) => c.json({ service: "pulse", ok: true }));
api.post("/api/login", async (c) => {
  const at = now(),
    window = Math.floor(at / 900),
    ip = c.req.header("CF-Connecting-IP") ?? "local";
  const { key } = await c.req.json();
  if (typeof key !== "string" || key.length > 128)
    return c.json({ error: "Invalid owner key" }, 401);
  if (
    !(await reserve(
      c.env.DB,
      "login:" + window + ":" + (await digest(ip)),
      8,
      (window + 1) * 900,
    ))
  )
    return c.json({ error: "Try again after 15 minutes" }, 429);
  if (!c.env.OWNER_KEY_HASH || (await digest(key)) !== c.env.OWNER_KEY_HASH)
    return c.json({ error: "Invalid owner key" }, 401);
  return enter(c);
});
api.route("/api",publicTraffic);
api.route("/api",access);
api.use("/api/*", authenticated);
api.route("/api",traffic);
api.route("/api",admin);
api.post("/api/logout", async (c) => {
  await c.env.DB.prepare("DELETE FROM sessions WHERE digest=?")
    .bind(await digest(getCookie(c, session)!))
    .run();
  deleteCookie(c, session, { path: "/", secure: true });
  return c.json({ ok: true });
});
api.route("/api", workspace);
api.route("/api", notifications);
api.route("/api", delivery);
api.get("/api/overview", async (c) => {
  const days = Number(c.req.query("days") ?? 1);
  if (![1, 7, 30, 90].includes(days))
    return c.json({ error: "Invalid date range" }, 400);
  const unit = days === 1 ? "hour" : "day",
    size = days === 1 ? 3600 : 86400,
    span = days === 1 ? 24 : days;
  const start = (Math.floor(now() / size) - span + 1) * size;
  const rows = await c.env.DB.batch([
    c.env.DB.prepare(
      "SELECT id,name,url,interval,method,expected,slow,paused,due,checked,CASE WHEN status='maintenance' THEN 'pending' ELSE status END status,code,ms,error,group_id,tags,timeout_ms,failures_needed,recoveries_needed,expect_text,json_rule,warning_days,(sealed_headers IS NOT NULL) has_headers, EXISTS(SELECT 1 FROM maintenance_targets t JOIN maintenance_windows w ON w.id=t.window_id WHERE t.monitor=monitors.id AND w.starts<=unixepoch() AND w.ends>unixepoch()) maintenance_active, (SELECT 100.0*SUM(passed)/NULLIF(SUM(total-planned-inconclusive),0) FROM daily WHERE monitor=monitors.id AND day>=?) uptime30 FROM monitors WHERE account=? ORDER BY name COLLATE NOCASE",
    ).bind((Math.floor(now()/86400)-29)*86400,c.get("account")),
    c.env.DB.prepare(
      "SELECT " +
        unit +
        " AS at,SUM(total-inconclusive-planned) total,SUM(planned) planned,SUM(inconclusive) inconclusive,SUM(passed) passed,SUM(latency) latency,SUM(measured) measured FROM " +
        (days === 1 ? "hourly" : "daily") +
        " WHERE " +
        unit +
        ">=? AND monitor IN (SELECT id FROM monitors WHERE account=?) GROUP BY " +
        unit +
        " ORDER BY " +
        unit,
    ).bind(start,c.get("account")),
    c.env.DB.prepare(
      "SELECT c.id,c.monitor,m.name,c.at,c.ok,c.ms,c.code,c.error,c.classification,c.maintenance FROM checks c JOIN monitors m ON m.id=c.monitor WHERE m.account=? ORDER BY c.at DESC,c.id DESC LIMIT 30",
    ).bind(c.get("account")),
    c.env.DB.prepare("SELECT id,CASE WHEN account='owner' THEN name ELSE substr(name,38) END name FROM monitor_groups WHERE account=? ORDER BY name").bind(c.get("account")),
    c.env.DB.prepare("SELECT count(*) AS count FROM incidents WHERE resolved IS NULL AND monitor IN (SELECT id FROM monitors WHERE account=?)").bind(c.get("account")),
  ]);
  return c.json({
    identity:{role:c.get("account")==="owner"?"owner":"member", email:c.get("email"),id:c.get("account")},
    groups: rows[3].results,
    activeIncidents: (rows[4].results[0] as { count: number }).count,
    monitors: rows[0].results,
    series: rows[1].results,
    recent: rows[2].results,
  });
});

api.get("/api/incidents", async (c) => {
  const state = c.req.query("state") ?? "all";
  if (!["all", "active", "resolved"].includes(state))
    return c.json({ error: "Invalid incident state" }, 400);
  const filter =
    state === "active"
      ? " AND i.resolved IS NULL"
      : state === "resolved"
        ? " AND i.resolved IS NOT NULL"
        : "";
  const result = await c.env.DB.prepare(
    "SELECT i.*,m.name AS monitor_name FROM incidents i JOIN monitors m ON m.id=i.monitor WHERE m.account=?" +
      filter +
      " ORDER BY i.detected DESC,i.id DESC LIMIT 100",
  ).bind(c.get("account")).all();
  return c.json(result.results);
});
api.get("/api/incidents/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isSafeInteger(id) || id < 1)
    return c.json({ error: "Invalid incident ID" }, 400);
  const incident = await c.env.DB.prepare(
    "SELECT i.*,m.name AS monitor_name FROM incidents i JOIN monitors m ON m.id=i.monitor WHERE i.id=? AND m.account=?",
  )
    .bind(id,c.get("account"))
    .first();
  if (!incident) return c.json({ error: "Incident missing" }, 404);
  const events = await c.env.DB.prepare(
    "SELECT id,at,kind,detail FROM incident_events WHERE incident=? ORDER BY at,id LIMIT 200",
  )
    .bind(id)
    .all();
  return c.json({ incident, events: events.results });
});
api.get("/api/monitors/:id/history", async (c) =>
  c.json(
    (
      await c.env.DB.prepare(
        "SELECT id,at,ok,ms,code,error,classification,maintenance FROM checks WHERE monitor=? AND monitor IN (SELECT id FROM monitors WHERE account=?) ORDER BY at DESC,id DESC LIMIT 100",
      )
        .bind(c.req.param("id"),c.get("account"))
        .all()
    ).results,
  ),
);
const columns = [
  "name",
  "url",
  "interval",
  "method",
  "expected",
  "slow",
  "group_id",
  "tags",
  "timeout_ms",
  "failures_needed",
  "recoveries_needed",
  "expect_text",
  "json_rule",
  "warning_days",
] as const;
api.on(["POST", "PUT"], "/api/monitors/:id?", async (c) => {
  const post = c.req.method === "POST",
    id = post ? crypto.randomUUID() : c.req.param("id");
  if (!id || (post && c.req.param("id")))
    return c.json({ error: "Invalid route" }, 404);
  const input = await c.req.json();
  const data = config.extend(advanced.shape).safeParse(input);
  if (!data.success)
    return c.json(
      {
        error: data.error.issues
          .map((x) => x.path.join(".") + " " + x.message)
          .join(", "),
      },
      400,
    );
  const db = c.env.DB,
    values = columns.map((k) => data.data[k]);
  const d = data.data,
    u = new URL(d.url),
    trusted = c.env.TRUSTED_FETCH_HOSTS ?? "";
  if(c.get("account")!=="owner" && (d.method==="POST" || d.interval<5 || d.group_id===""))
    return c.json({error:"Members can monitor with GET or HEAD at intervals of five minutes or more"},403);
  if (
    d.method === "POST" &&
    (input.authorize_post !== true ||
      d.interval < 5 ||
      u.protocol !== "https:" ||
      !trusted
        .split(",")
        .map((s) => s.trim())
        .includes(u.hostname))
  )
    return c.json(
      {
        error:
          "POST requires explicit authorization, an operator-trusted HTTPS host and a five-minute minimum interval",
      },
      400,
    );
  if (
    (d.expect_text || d.json_rule) &&
    (d.method === "HEAD" || !nativeHost(u.hostname, trusted))
  )
    return c.json(
      {
        error:
          "Body assertions require a trusted or supported hosted endpoint and GET or POST",
      },
      400,
    );
  if (
    d.group_id &&
    !(await db
      .prepare("SELECT 1 FROM monitor_groups WHERE id=? AND account=?")
      .bind(d.group_id,c.get("account"))
      .first())
  )
    return c.json({ error: "Group missing" }, 400);
  let cipher: string | null = null;
  if (input.headers !== undefined) {
    if (
      !validHeaders(input.headers) ||
      (Object.keys(input.headers).length && u.protocol !== "https:")
    )
      return c.json({ error: "Use supported headers and HTTPS" }, 400);
    if (Object.keys(input.headers).length) {
      if (!c.env.HEADER_KEY)
        return c.json({ error: "Header encryption unavailable" }, 503);
      cipher = await seal(input.headers, c.env.HEADER_KEY, id, d.url);
    }
  }
  const cap =
    "(SELECT COALESCE(SUM(1440/interval),0) FROM monitors WHERE id<>?)+1440/?<=2880";
  const sql = post
    ? "INSERT INTO monitors(account,id,due,sealed_headers," +
      columns.join(",") +
      ") SELECT ?,?,?,?," +
      columns.map(() => "?").join(",") +
      " WHERE (SELECT COUNT(*) FROM monitors)<20 AND (?='owner' OR (SELECT COUNT(*) FROM monitors WHERE account=?)<2) AND " +
      cap
    : "UPDATE monitors SET sealed_headers=CASE WHEN ?=1 OR url<>? THEN ? ELSE sealed_headers END," +
      columns.map((k) => k + "=?").join(",") +
      ",due=?,lease=NULL,lease_until=0,status='pending',checked=NULL,code=NULL,ms=NULL,error=NULL,failures=0,confirmed_failures=0,confirmed_failure_at=NULL WHERE id=? AND account=? AND " +
      cap;
  const args = post
    ? [c.get("account"),id, now(), cipher, ...values,c.get("account"),c.get("account")]
    : [+(input.headers !== undefined), d.url, cipher, ...values, now(), id,c.get("account")];
  const editGuard = post
    ? ""
    : " AND NOT EXISTS (SELECT 1 FROM incidents WHERE monitor=monitors.id AND resolved IS NULL)";
  const result = await db.batch([
    db.prepare(sql + editGuard).bind(...args, id, data.data.interval),
    db
      .prepare(
        "INSERT INTO audit(at,action,target) SELECT ?,?,? WHERE changes()>0",
      )
      .bind(now(), post ? "create" : "edit", id),
  ]);
  if (!result[0].meta.changes)
    return c.json(
      {
        error:
          "Check monitor access, active incidents and capacity (2 monitors per member, 20 total, 2,880 scheduled checks/day)",
      },
      409,
    );
  return c.json({ id }, post ? 201 : 200);
});
api.post("/api/monitors/:id/check", async(c,next)=>{
 const day=Math.floor(now()/86400);
 if(c.get("account")!=="owner"&&!await reserve(c.env.DB,"on-demand:"+c.get("account")+":"+day,20,(day+1)*86400))
 return c.json({error:"Daily manual check limit reached"},429);
 await next();
}, async (c) =>
  (await run(
    c.env.DB,
    c.req.param("id"),
    true,
    c.env.TRUSTED_FETCH_HOSTS,
    c.env.HEADER_KEY,c.get("account"),
  ))
    ? c.json({ ok: true })
    : c.json(
        { error: "Paused, recently checked, busy or daily budget reached" },
        409,
      ),
);
api.on(["PATCH", "DELETE"], "/api/monitors/:id", async (c) => {
  const id = c.req.param("id"),
    db = c.env.DB,
    remove = c.req.method === "DELETE";
  const paused = remove ? false : (await c.req.json()).paused;
  if (typeof paused !== "boolean")
    return c.json({ error: "Invalid pause setting" }, 400);
  const mutation = remove
    ? db.prepare("DELETE FROM monitors WHERE id=? AND account=?").bind(id,c.get("account"))
    : db
        .prepare(
          "UPDATE monitors SET paused=?,due=?,lease=NULL,lease_until=0,confirmed_failures=0,confirmed_failure_at=NULL,failures=0 WHERE id=? AND account=?",
        )
        .bind(+paused, now(), id,c.get("account"));
  const [r] = await db.batch([
    mutation,
    db
      .prepare(
        "INSERT INTO audit(at,action,target) SELECT ?,?,? WHERE changes()>0",
      )
      .bind(now(), remove ? "delete" : paused ? "pause" : "resume", id),
    ...(!remove
      ? [
          db
            .prepare(
              "UPDATE incidents SET recovery_count=0 WHERE monitor=? AND resolved IS NULL AND recovery_count>0 AND monitor IN (SELECT id FROM monitors WHERE account=?)",
            )
            .bind(id,c.get("account")),
        ]
      : []),
  ]);
  return r.meta.changes
    ? c.json({ ok: true })
    : c.json({ error: "Monitor missing" }, 404);
});
api.onError((e, c) =>
  c.json(
    { error: e instanceof SyntaxError ? "Invalid JSON" : "Request failed" },
    e instanceof SyntaxError ? 400 : 500,
  ),
);
export default {
  fetch: api.fetch,
  scheduled: (event: ScheduledController, env: Env, ctx: ExecutionContext) =>
    ctx.waitUntil(
      tick(
        env.DB,
        event.scheduledTime,
        env.TRUSTED_FETCH_HOSTS,
        env.HEADER_KEY,
      ).then(() => processDeliveries(env).catch(() => { console.error("Notification outbox processing failed"); })),
    ),
};
