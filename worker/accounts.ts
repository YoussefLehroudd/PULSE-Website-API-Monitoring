import { Hono, type Context, type MiddlewareHandler } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import { now, reserve, type Env } from "./engine";

declare module "hono" {
  interface ContextVariableMap {
    account: string;
    email: string | null;
  }
}
type Pulse = { Bindings: Env };
export const session = "__Host-pulse";
const bytes = new TextEncoder();
export async function digest(value: string) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes.encode(value))),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
}
export async function enter(
  c: Context<Pulse>,
  account = "owner",
  verifier?: string,
) {
  const token = crypto.randomUUID() + crypto.randomUUID();
  const result = await c.env.DB.prepare(
    "INSERT INTO sessions(digest,expires,account) SELECT ?,?,? WHERE ?='owner' OR EXISTS(SELECT 1 FROM members WHERE id=? AND disabled=0 AND verifier=?)",
  )
    .bind(
      await digest(token),
      now() + 43200,
      account,
      account,
      account,
      verifier ?? null,
    )
    .run();
  if (!result.meta.changes)
    return c.json({ error: "Sign-in unavailable" }, 403);
  setCookie(c, session, token, {
    httpOnly: true,
    secure: true,
    sameSite: "Strict",
    path: "/",
    maxAge: 43200,
  });
  return c.json({ ok: true });
}
export const authenticated: MiddlewareHandler<Pulse> = async (c, next) => {
  const token = getCookie(c, session);
  const row =
    token?.length === 72
      ? await c.env.DB.prepare(
          "SELECT s.account,m.email FROM sessions s LEFT JOIN members m ON m.id=s.account WHERE s.digest=? AND s.expires>? AND (s.account='owner' OR (m.disabled=0 AND m.verifier IS NOT NULL))",
        )
          .bind(await digest(token), now())
          .first<{ account: string; email: string | null }>()
      : null;
  if (!row) return c.json({ error: "Sign in required" }, 401);
  if (
    row.account !== "owner" &&
    !["GET", "HEAD"].includes(c.req.method) &&
    c.req.path !== "/api/view" &&
    c.req.path !== "/api/logout"
  ) {
    const day = Math.floor(now() / 86400);
    if (
      !(await reserve(
        c.env.DB,
        "writes:" + row.account + ":" + day,
        100,
        (day + 1) * 86400,
      ))
    )
      return c.json({ error: "Daily workspace change limit reached" }, 429);
  }
  c.set("account", row.account);
  c.set("email", row.email);
  await next();
};
export const ownerOnly: MiddlewareHandler<Pulse> = async (c, next) => {
  if (c.get("account") !== "owner")
    return c.json({ error: "Owner access required" }, 403);
  await next();
};
const email = z.string().trim().toLowerCase().max(254).email();
const proof = z.string().regex(/^[0-9a-f]{64}$/);
const input = z.object({
  email,
  proof,
  invite: z.string().length(72).optional(),
});
export const access = new Hono<Pulse>();
// A separate HMAC domain binds the browser-stretched password to the random member UUID.
async function verifier(
  secret: string,
  id: string,
  value: string,
  stored: string | null,
) {
  const key = await crypto.subtle.importKey(
    "raw",
    bytes.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
  const data = bytes.encode("pulse/member/v1/" + id + "/" + value);
  if (stored)
    return (await crypto.subtle.verify(
      "HMAC",
      key,
      Uint8Array.from(atob(stored), (c) => c.charCodeAt(0)),
      data,
    ))
      ? stored
      : null;
  return btoa(
    String.fromCharCode(
      ...new Uint8Array(await crypto.subtle.sign("HMAC", key, data)),
    ),
  );
}
access.post("/member-login", async (c) => {
  const parsed = input.safeParse(await c.req.json());
  if (!parsed.success)
    return c.json({ error: "Check your email and credentials" }, 400);
  if (!c.env.HEADER_KEY)
    return c.json({ error: "Account service unavailable" }, 503);
  const d = parsed.data,
    db = c.env.DB,
    slot = Math.floor(now() / 900);
  const ip = c.req.header("CF-Connecting-IP") ?? "local";
  if (
    !(await reserve(
      db,
      "signin:" + slot + ":" + (await digest(ip)),
      20,
      (slot + 1) * 900,
    )) ||
    !(await reserve(
      db,
      "member-ip:" + slot + ":" + (await digest(ip + "\n" + d.email)),
      10,
      (slot + 1) * 900,
    ))
  )
    return c.json({ error: "Please try again in 15 minutes" }, 429);
  const row = await db
    .prepare("SELECT id,verifier FROM members WHERE email=? AND disabled=0")
    .bind(d.email)
    .first<{ id: string; verifier: string | null }>();
  const hash = await verifier(
    c.env.HEADER_KEY,
    row?.id ?? crypto.randomUUID(),
    d.proof,
    row?.verifier ?? null,
  );
  const fail = () =>
    c.json(
      {
        error: "Invalid credentials, expired invitation or unavailable account",
      },
      401,
    );
  if (!row || !hash) return fail();
  if (d.invite) {
    const [registered] = await db.batch([
      db
        .prepare(
          "UPDATE members SET verifier=?,invite_hash=NULL,expires=NULL WHERE id=? AND disabled=0 AND verifier IS NULL AND invite_hash=? AND expires>unixepoch()",
        )
        .bind(hash, row.id, await digest(d.invite)),
      db
        .prepare(
          "INSERT INTO audit(at,action,target) SELECT unixepoch(),'register',? WHERE changes()>0",
        )
        .bind(row.id),
    ]);
    if (!registered.meta.changes) return fail();
  } else if (!row.verifier) return fail();
  return enter(c, row.id, hash);
});
export const admin = new Hono<Pulse>();
admin.get("/members", ownerOnly, async (c) =>
  c.json(
    (
      await c.env.DB.prepare(
        "SELECT id,email,created,expires,disabled,verifier IS NOT NULL AS joined,(SELECT count(*) FROM monitors WHERE account=members.id) AS monitors FROM members ORDER BY created DESC",
      ).all()
    ).results,
  ),
);
admin.post("/members", ownerOnly, async (c) => {
  const d = z.object({ email }).safeParse(await c.req.json());
  if (!d.success) return c.json({ error: "Enter a valid email" }, 400);
  const id = crypto.randomUUID(),
    invite = crypto.randomUUID() + crypto.randomUUID(),
    db = c.env.DB;
  const [r] = await db.batch([
    db
      .prepare(
        "INSERT OR IGNORE INTO members(id,email,created,invite_hash,expires) SELECT ?,?,unixepoch(),?,unixepoch()+86400 WHERE (SELECT COUNT(*) FROM members)<20",
      )
      .bind(id, d.data.email, await digest(invite)),
    db
      .prepare(
        "INSERT INTO audit(at,action,target) SELECT unixepoch(),'invite',? WHERE changes()>0",
      )
      .bind(id),
  ]);
  return r.meta.changes
    ? c.json({ id, invite }, 201)
    : c.json(
        { error: "Email already invited or 20-account limit reached" },
        409,
      );
});
admin.delete("/members/:id", ownerOnly, async (c) => {
  const id = c.req.param("id");
  const [r] = await c.env.DB.batch([
    c.env.DB.prepare(
      "DELETE FROM members WHERE id=? AND verifier IS NULL",
    ).bind(id),
    c.env.DB.prepare(
      "INSERT INTO audit(at,action,target) SELECT unixepoch(),'revoke_invite',? WHERE changes()>0",
    ).bind(id),
  ]);
  return r.meta.changes
    ? c.json({ ok: true })
    : c.json({ error: "Invitation unavailable" }, 409);
});
admin.patch("/members/:id", ownerOnly, async (c) => {
  const id = c.req.param("id"),
    { disabled } = await c.req.json();
  if (!z.string().uuid().safeParse(id).success || typeof disabled !== "boolean")
    return c.json({ error: "Invalid member" }, 400);
  const db = c.env.DB;
  const [r] = await db.batch([
    db
      .prepare(
        "UPDATE members SET disabled=? WHERE id=? AND verifier IS NOT NULL",
      )
      .bind(+disabled, id),
    db
      .prepare(
        "INSERT INTO audit(at,action,target) SELECT unixepoch(),?,? WHERE changes()>0",
      )
      .bind(disabled ? "suspend" : "restore", id),
    db.prepare("DELETE FROM sessions WHERE account=?").bind(id),
    db
      .prepare(
        "UPDATE monitors SET lease=NULL,lease_until=0 WHERE account=? AND lease IS NOT NULL",
      )
      .bind(id),
  ]);
  return r.meta.changes
    ? c.json({ ok: true })
    : c.json({ error: "Account unavailable" }, 404);
});
