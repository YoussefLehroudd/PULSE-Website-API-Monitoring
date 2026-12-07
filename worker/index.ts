import { Hono } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { bodyLimit } from "hono/body-limit";
import { config } from "../shared/schema";
import { type Env, now, reserve, run, tick } from "./engine";
const api = new Hono<{ Bindings: Env }>();
const session = "__Host-pulse";
async function digest(s: string) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
}
api.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  c.header("X-Content-Type-Options", "nosniff");
  if (
    !["GET", "HEAD"].includes(c.req.method) &&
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
  const token = crypto.randomUUID() + crypto.randomUUID();
  await c.env.DB.prepare("INSERT INTO sessions VALUES(?,?)")
    .bind(await digest(token), at + 43200)
    .run();
  setCookie(c, session, token, {
    httpOnly: true,
    secure: true,
    sameSite: "Strict",
    path: "/",
    maxAge: 43200,
  });
  return c.json({ ok: true });
});
api.use("/api/*", async (c, next) => {
  const token = getCookie(c, session);
  if (
    !token ||
    token.length !== 72 ||
    !(await c.env.DB.prepare(
      "SELECT 1 FROM sessions WHERE digest=? AND expires>?",
    )
      .bind(await digest(token), now())
      .first())
  )
    return c.json({ error: "Sign in required" }, 401);
  await next();
});
api.post("/api/logout", async (c) => {
  await c.env.DB.prepare("DELETE FROM sessions WHERE digest=?")
    .bind(await digest(getCookie(c, session)!))
    .run();
  deleteCookie(c, session, { path: "/", secure: true });
  return c.json({ ok: true });
});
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
      "SELECT id,name,url,interval,method,expected,slow,paused,due,checked,status,code,ms,error FROM monitors ORDER BY name COLLATE NOCASE",
    ),
    c.env.DB.prepare(
      "SELECT " +
        unit +
        " AS at,SUM(total-inconclusive) total,SUM(inconclusive) inconclusive,SUM(passed) passed,SUM(latency) latency,SUM(measured) measured FROM " +
        (days === 1 ? "hourly" : "daily") +
        " WHERE " +
        unit +
        ">=? GROUP BY " +
        unit +
        " ORDER BY " +
        unit,
    ).bind(start),
    c.env.DB.prepare(
      "SELECT c.id,m.name,c.at,c.ok,c.ms,c.code,c.error,c.classification FROM checks c JOIN monitors m ON m.id=c.monitor ORDER BY c.at DESC LIMIT 30",
    ),
  ]);
  return c.json({
    monitors: rows[0].results,
    series: rows[1].results,
    recent: rows[2].results,
  });
});
// Owner-only routes: registered after the session middleware.
api.get("/api/incidents", async (c) => {
  const state = c.req.query("state") ?? "all";
  if (!["all","active","resolved"].includes(state)) return c.json({error:"Invalid incident state"},400);
  const filter = state === "active" ? " WHERE i.resolved IS NULL" : state === "resolved" ? " WHERE i.resolved IS NOT NULL" : "";
  const result = await c.env.DB.prepare("SELECT i.*,m.name AS monitor_name FROM incidents i JOIN monitors m ON m.id=i.monitor"+filter+" ORDER BY i.detected DESC,i.id DESC LIMIT 100").all();
  return c.json(result.results);
});
api.get("/api/incidents/:id", async (c) => {
  const id = Number(c.req.param("id"));
  if (!Number.isSafeInteger(id) || id < 1) return c.json({error:"Invalid incident ID"},400);
  const incident = await c.env.DB.prepare("SELECT i.*,m.name AS monitor_name FROM incidents i JOIN monitors m ON m.id=i.monitor WHERE i.id=?").bind(id).first();
  if (!incident) return c.json({error:"Incident missing"},404);
  const events = await c.env.DB.prepare("SELECT id,at,kind,detail FROM incident_events WHERE incident=? ORDER BY at,id LIMIT 200").bind(id).all();
  return c.json({incident,events:events.results});
});
api.get("/api/monitors/:id/history", async (c) =>
  c.json(
    (
      await c.env.DB.prepare(
        "SELECT id,at,ok,ms,code,error,classification FROM checks WHERE monitor=? ORDER BY at DESC LIMIT 100",
      )
        .bind(c.req.param("id"))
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
] as const;
api.on(["POST", "PUT"], "/api/monitors/:id?", async (c) => {
  const post = c.req.method === "POST",
    id = post ? crypto.randomUUID() : c.req.param("id");
  if (!id || (post && c.req.param("id")))
    return c.json({ error: "Invalid route" }, 404);
  const data = config.safeParse(await c.req.json());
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
  const cap =
    "(SELECT COALESCE(SUM(1440/interval),0) FROM monitors WHERE id<>?)+1440/?<=2880";
  const sql = post
    ? "INSERT INTO monitors(id,due," +
      columns.join(",") +
      ") SELECT ?,?," +
      columns.map(() => "?").join(",") +
      " WHERE (SELECT COUNT(*) FROM monitors)<20 AND " +
      cap
    : "UPDATE monitors SET " +
      columns.map((k) => k + "=?").join(",") +
      ",due=?,lease=NULL,lease_until=0,status='pending',checked=NULL,code=NULL,ms=NULL,error=NULL,failures=0,confirmed_failures=0,confirmed_failure_at=NULL WHERE id=? AND " +
      cap;
  const args = post ? [id, now(), ...values] : [...values, now(), id];
  const editGuard = post ? "" : " AND NOT EXISTS (SELECT 1 FROM incidents WHERE monitor=monitors.id AND resolved IS NULL)";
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
          "Monitor missing, active incident prevents editing, or workspace capacity reached (20 endpoints, 2,880 scheduled checks/day)",
      },
      409,
    );
  return c.json({ id }, post ? 201 : 200);
});
api.post("/api/monitors/:id/check", async (c) =>
  (await run(c.env.DB, c.req.param("id"), true, c.env.TRUSTED_FETCH_HOSTS))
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
    ? db.prepare("DELETE FROM monitors WHERE id=?").bind(id)
    : db
        .prepare(
          "UPDATE monitors SET paused=?,due=?,lease=NULL,lease_until=0,confirmed_failures=0,confirmed_failure_at=NULL,failures=0 WHERE id=?",
        )
        .bind(+paused, now(), id);
  const [r] = await db.batch([
    mutation,
    db
      .prepare(
        "INSERT INTO audit(at,action,target) SELECT ?,?,? WHERE changes()>0",
      )
      .bind(now(), remove ? "delete" : paused ? "pause" : "resume", id),
    ...(!remove ? [db.prepare("UPDATE incidents SET recovery_count=0 WHERE monitor=? AND resolved IS NULL AND recovery_count>0").bind(id)] : []),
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
    ctx.waitUntil(tick(env.DB, event.scheduledTime, env.TRUSTED_FETCH_HOSTS)),
};
