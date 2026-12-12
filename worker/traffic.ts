import { Hono } from "hono";
import { z } from "zod";
import { digest, ownerOnly } from "./accounts";
import { now, type Env } from "./engine";

type App = { Bindings: Env };
const event = z
  .object({
    tab: z.string().uuid(),
    source: z.enum([
      "LinkedIn",
      "GitHub",
      "Google",
      "Portfolio",
      "Direct / unknown",
      "Other",
      "PULSE",
      "Facebook",
      "Instagram",
      "X",
      "Bing",
    ]),
    page: z.enum([
      "Home",
      "Sign in",
      "Overview",
      "Monitors",
      "Activity",
      "Incidents",
      "Groups",
      "Maintenance",
      "Notifications",
      "Alert Settings",
      "Users",
      "Analytics",
    ]),
  })
  .strict();

export const traffic = new Hono<App>();
export const publicTraffic = new Hono<App>();
function collect(workspace: boolean) {
  return async (c: import("hono").Context<App>) => {
    const origin = c.req.header("Origin");
    if (
      !origin ||
      (origin !== new URL(c.req.url).origin &&
        (workspace || origin !== "https://pulse.youssefhrd.com"))
    )
      return c.body(null, 403);
    const ua = c.req.header("User-Agent") || "";
    if (/bot|crawler|spider|preview|headless|slurp/i.test(ua))
      return c.body(null, 204);
    const input = event.safeParse(await c.req.json().catch(() => null));
    if (
      !input.success ||
      workspace === ["Home", "Sign in"].includes(input.data.page)
    )
      return c.body(null, 400);
    const { tab, page, source } = input.data;
    const at = now(),
      day = at - (at % 86400);
    const account = workspace ? c.get("account") : null;
    const key = await digest([day, tab, account].join(":"));
    const country = String(
      c.req.raw.cf?.country || c.req.header("CF-IPCountry") || "XX",
    );
    const device = /ipad|tablet/i.test(ua)
      ? "Tablet"
      : /mobile|android|iphone/i.test(ua)
        ? "Mobile"
        : "Desktop";
    // Atomic admission. The first and last IDs bound today's inserts without scanning the day.
    await c.env.DB.prepare(
      `INSERT INTO traffic(at,session_key,account,page,source,country,device)
 SELECT ?,?,?,?,?,?,?
 WHERE COALESCE((SELECT id FROM traffic ORDER BY id DESC LIMIT 1)-
 (SELECT id FROM traffic WHERE at>=? ORDER BY at,id LIMIT 1)+1,0)<1500
 AND NOT EXISTS(SELECT 1 FROM traffic WHERE session_key=? AND at>=? LIMIT 1 OFFSET 19)`,
    )
      .bind(
        at,
        key,
        account,
        page,
        source,
        /^[A-Z]{2}$/.test(country) ? country : "XX",
        device,
        day,
        key,
        at - 60,
      )
      .run();
    return c.body(null, 204);
  };
}
publicTraffic.post("/visit", collect(false));
traffic.post("/view", collect(true));
traffic.get("/traffic", ownerOnly, async (c) => {
  const days = Number(c.req.query("days") || 1);
  if (![1, 7, 30].includes(days)) return c.body(null, 400);
  const end = now(),
    start = end - days * 86400;
  const db = c.env.DB;
  const [metrics, recent] = await db.batch([
    db
      .prepare(
        `SELECT count(*) views,count(DISTINCT session_key) sessions,
 count(DISTINCT CASE WHEN country<>'XX' THEN country END) countries,
 count(DISTINCT CASE WHEN source='LinkedIn' THEN session_key END) linkedin
 FROM traffic WHERE at>=?`,
      )
      .bind(start),
    db
      .prepare(
        `SELECT t.id,t.at,t.page,t.source,t.country,t.device,substr(t.session_key,1,6) visitor,
 CASE WHEN t.account='owner' THEN 'Owner' WHEN t.account IS NOT NULL THEN coalesce(m.email,'Former member') END identity
 FROM traffic t LEFT JOIN members m ON t.account=m.id
 WHERE t.at>=? ORDER BY t.at DESC,t.id DESC LIMIT 100`,
      )
      .bind(start),
  ]);
  const ranks = await db.batch(
    ["country", "source", "page"].map((field) =>
      db
        .prepare(
          "SELECT " +
            field +
            " label,count(*) views FROM traffic WHERE at>=? GROUP BY " +
            field +
            " ORDER BY views DESC,label LIMIT 6",
        )
        .bind(start),
    ),
  );
  return c.json({
    metrics: metrics.results[0],
    recent: recent.results,
    ranks: ranks.map((r) => r.results),
  });
});
