import { Hono } from "hono";
import { z } from "zod";
import { reserve, type Env } from "./engine";
import { boundedText } from "./inspection";
export const workspace = new Hono<{ Bindings: Env }>();
const groupSchema = z.object({ name: z.string().trim().min(1).max(56) });
const ids = z.array(z.string().min(1).max(64)).min(1).max(20);
workspace.get("/groups", async (c) => {
  const since = Math.floor(Date.now() / 86400000) * 86400 - 29 * 86400;
  const result = await c.env.DB.prepare(
    "SELECT g.id,CASE WHEN g.account='owner' THEN g.name ELSE substr(g.name,38) END name,COUNT(DISTINCT m.id) monitors,COALESCE(SUM(d.total-d.inconclusive-d.planned),0) total,SUM(d.passed) passed,SUM(d.latency) latency,SUM(d.measured) measured FROM monitor_groups g LEFT JOIN monitors m ON m.group_id=g.id LEFT JOIN daily d ON d.monitor=m.id AND d.day>=? WHERE g.account=? GROUP BY g.id ORDER BY g.name",
  )
    .bind(since,c.get("account"))
    .all();
  return c.json(result.results);
});
workspace.on(["POST", "PUT"], "/groups/:id?", async (c) => {
  const d = groupSchema.safeParse(await c.req.json());
  if (!d.success)
    return c.json({ error: "Enter a group name (1–56 characters)" }, 400);
  const create = c.req.method === "POST",
    id = create?crypto.randomUUID():c.req.param("id")??"",account=c.get("account"),
    name=account==="owner"?d.data.name:account+":"+d.data.name;
  const q = create
    ? "INSERT OR IGNORE INTO monitor_groups(id,name,account) SELECT ?,?,? WHERE (SELECT COUNT(*) FROM monitor_groups WHERE account=?)<50"
    : "UPDATE OR IGNORE monitor_groups SET name=? WHERE id=? AND account=?";
  const r = await c.env.DB.prepare(q)
    .bind(...(create ? [id,name,account,account] : [name,id,account]))
    .run();
  return r.meta.changes
    ? c.json({ id })
    : c.json(
        { error: "Name unavailable, group missing or group limit reached" },
        409,
      );
});
workspace.delete("/groups/:id", async (c) => {
  await c.env.DB.prepare("DELETE FROM monitor_groups WHERE id=? AND account=?")
    .bind(c.req.param("id"),c.get("account"))
    .run();
  return c.json({ ok: true });
});
workspace.post("/bulk", async (c) => {
  const b = z
    .object({ ids, paused: z.boolean() })
    .safeParse(await c.req.json());
  if (!b.success) return c.json({ error: "Select up to 20 monitors" }, 400);
  const list = b.data.ids,
    marks = list.map(() => "?").join(","),
    db = c.env.DB;
  await db.batch([
    db
      .prepare(
        "UPDATE monitors SET paused=?,due=unixepoch(),lease=NULL,lease_until=0,confirmed_failures=0,confirmed_failure_at=NULL,failures=0 WHERE account=? AND id IN (" +
          marks +
          ")",
      )
      .bind(+b.data.paused,c.get("account"), ...list),
    db
      .prepare(
        "UPDATE incidents SET recovery_count=0 WHERE resolved IS NULL AND monitor IN (SELECT id FROM monitors WHERE account=?) AND monitor IN (" +
          marks +
          ")",
      )
      .bind(c.get("account"),...list),
    db
      .prepare("INSERT INTO audit(at,action,target) VALUES(unixepoch(),?,?)")
      .bind(b.data.paused ? "bulk_pause" : "bulk_resume", list.join(",")),
  ]);
  return c.json({ ok: true });
});
workspace.get("/maintenance", async (c) =>
  c.json(
    (
      await c.env.DB.prepare(
        "SELECT w.*,group_concat(m.name,', ') services,CASE WHEN w.ends<=unixepoch() THEN 'completed' WHEN w.starts<=unixepoch() THEN 'active' ELSE 'scheduled' END state FROM maintenance_windows w LEFT JOIN maintenance_targets t ON t.window_id=w.id LEFT JOIN monitors m ON m.id=t.monitor WHERE w.account=? GROUP BY w.id ORDER BY w.starts DESC LIMIT 200",
      ).bind(c.get("account")).all()
    ).results,
  ),
);
workspace.post("/maintenance", async (c) => {
  const b = z
    .object({
      description: z.string().trim().min(1).max(180),
      starts: z.number().int(),
      ends: z.number().int(),
      monitors: z.array(z.string().max(64)).max(20),
      groups: z.array(z.string().max(64)).max(50),
    })
    .safeParse(await c.req.json());
  const now = Math.floor(Date.now() / 1000);
  if (
    !b.success ||
    b.data.ends <= Math.max(now, b.data.starts) ||
    b.data.starts < now - 60 ||
    b.data.ends - b.data.starts > 31 * 86400
  )
    return c.json(
      { error: "Choose a current or future window of up to 31 days" },
      400,
    );
  const { description, starts, ends, monitors, groups } = b.data,
    db = c.env.DB,
    id = crypto.randomUUID();
  const rows = (
    await db
      .prepare("SELECT id,group_id FROM monitors WHERE account=?").bind(c.get("account"))
      .all<{ id: string; group_id: string }>()
  ).results.filter(
    (m) => monitors.includes(m.id) || groups.includes(m.group_id),
  );
  if (!rows.length)
    return c.json(
      { error: "Select at least one existing monitor or nonempty group" },
      400,
    );
  await db.batch([
    db
      .prepare("INSERT INTO maintenance_windows VALUES(?,?,?,?,?)")
      .bind(id, description, starts, ends,c.get("account")),
    ...rows.map((m) =>
      db.prepare("INSERT INTO maintenance_targets VALUES(?,?)").bind(id, m.id),
    ),
  ]);
  return c.json({ id }, 201);
});
workspace.get("/monitor-context/:id", async (c) => {
  const db = c.env.DB,
    id = c.req.param("id");
  const m = await db
    .prepare("SELECT url,warning_days,code,checked FROM monitors WHERE id=? AND account=?")
    .bind(id,c.get("account"))
    .first<{
      url: string;
      warning_days: number;
      code: number | null;
      checked: number | null;
    }>();
  if (!m) return c.json({ error: "Monitor missing" }, 404);
  const incidents = (
    await db
      .prepare(
        "SELECT id,started,resolved,reason FROM incidents WHERE monitor=? ORDER BY detected DESC LIMIT 30",
      )
      .bind(id)
      .all()
  ).results;
  const u = new URL(m.url),
    domain = u.hostname.split(".").slice(-2).join("."),
    tld = domain.split(".")[1];
  let expires: number | null = null,
    checked: number | null = null;
  if (["com", "net"].includes(tld)) {
    // Reserve before network I/O. Concurrent detail requests reuse a single lookup per day.
    const reserved = await db
      .prepare(
        "INSERT INTO domain_cache VALUES(?,unixepoch(),NULL) ON CONFLICT(domain) DO UPDATE SET checked=unixepoch(),expires=NULL WHERE checked<unixepoch()-86400 RETURNING checked",
      )
      .bind(domain)
      .first();
    const day = Math.floor(Date.now() / 86400000);
    if (reserved && (await reserve(db, "rdap:" + day, 20, (day + 1) * 86400)))
      try {
        const res = await fetch(
          "https://rdap.verisign.com/" + tld + "/v1/domain/" + domain,
          {
            redirect: "manual",
            signal: AbortSignal.timeout(3500),
            headers: { accept: "application/rdap+json" },
          },
        );
        if (res.ok) {
          const payload = JSON.parse(await boundedText(res, 32768));
          if (payload.ldhName?.toLowerCase() === domain) {
            const event = payload.events?.find(
              (e: { eventAction: string }) => e.eventAction === "expiration",
            );
            const value = Date.parse(event?.eventDate);
            if (Number.isFinite(value))
              await db
                .prepare("UPDATE domain_cache SET expires=? WHERE domain=?")
                .bind(Math.floor(value / 1000), domain)
                .run();
          }
        }
      } catch {
        /* Registrar availability does not affect monitor availability. */
      }
    const cached = await db
      .prepare("SELECT checked,expires FROM domain_cache WHERE domain=?")
      .bind(domain)
      .first<{ checked: number; expires: number | null }>();
    expires = cached?.expires ?? null;
    checked = cached?.checked ?? null;
  }
  return c.json({
    incidents,
    domain,
    expires,
    checked,
    warning_days: m.warning_days,
    https:
      u.protocol === "https:" && m.code !== null
        ? "TLS connection observed"
        : u.protocol === "https:"
          ? "Unconfirmed"
          : "HTTP only",
    certificate_expires: null,
  });
});

import { nativeHost, publicAddresses } from "./probe";
workspace.get("/favicon/:id", async (c) => {
  const row = await c.env.DB.prepare("SELECT url FROM monitors WHERE id=? AND account=?")
    .bind(c.req.param("id"),c.get("account"))
    .first<{ url: string }>();
  if (!row) return c.body(null, 404);
  const u = new URL(row.url);
  if (
    u.protocol !== "https:" ||
    !nativeHost(u.hostname, c.env.TRUSTED_FETCH_HOSTS ?? "")
  )
    return c.body(null, 404);
  const key = new Request("https://pulse-cache.invalid/icon/" + u.hostname);
  const cache = await caches.open("pulse-service-icons");
  const deliver = (r: Response) =>
    new Response(r.body, {
      status: r.status,
      headers: {
        "Cache-Control": "private,no-store",
        "Content-Type":
          r.headers.get("Content-Type") ?? "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
      },
    });
  const cached = await cache.match(key);
  if (cached) return deliver(cached);
  const day = Math.floor(Date.now() / 86400000);
  if (!(await reserve(c.env.DB, "icons:" + day, 20, (day + 1) * 86400)))
    return c.body(null, 404);
  let result = new Response(null, {
    status: 404,
    headers: { "Cache-Control": "public,max-age=86400" },
  });
  try {
    const signal = AbortSignal.timeout(2500);
    await publicAddresses(u.hostname, signal);
    const res = await fetch(u.origin + "/favicon.ico", {
      redirect: "manual",
      signal,
    });
    const mime = res.headers.get("Content-Type")?.split(";")[0];
    if (
      res.ok &&
      ["image/png", "image/x-icon", "image/vnd.microsoft.icon"].includes(
        mime ?? "",
      )
    ) {
      const reader = res.body?.getReader(),
        parts: Uint8Array[] = [];
      let size = 0;
      if (reader)
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.length;
            if (size > 32768) throw Error("Icon too large");
            parts.push(value);
          }
        } finally {
          void reader.cancel().catch(() => {});
        }
      const data = new Uint8Array(size);
      let offset = 0;
      for (const part of parts) {
        data.set(part, offset);
        offset += part.length;
      }
      const png = [137, 80, 78, 71, 13, 10, 26, 10].every(
          (v, i) => data[i] === v,
        ),
        ico =
          size >= 22 &&
          data[0] === 0 &&
          data[1] === 0 &&
          data[2] === 1 &&
          data[3] === 0;
      if (png || ico)
        result = new Response(data, {
          headers: {
            "Content-Type": png ? "image/png" : "image/x-icon",
            "Cache-Control": "public,max-age=604800",
            "X-Content-Type-Options": "nosniff",
          },
        });
    } else void res.body?.cancel().catch(() => {});
  } catch {
    /* An icon failure uses the service initials. */
  }
  await cache.put(key, result.clone());
  return deliver(result);
});
