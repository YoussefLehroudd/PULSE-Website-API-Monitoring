import { z } from "zod";
export function target(raw: string) {
  const u = new URL(raw);
  if (
    !["http:", "https:"].includes(u.protocol) ||
    u.username ||
    u.password ||
    u.port ||
    u.hash ||
    u.search ||
    u.href.length > 1000 ||
    !/^([a-z0-9-]+\.)+[a-z]{2,63}$/i.test(u.hostname) ||
    /\.(localhost|internal|local|test|invalid|home|lan|onion|arpa)$/.test(
      u.hostname,
    )
  )
    throw Error(
      "Use a public HTTP(S) hostname, standard port and path without credentials or query parameters.",
    );
  return u;
}
export const config = z.object({
  name: z.string().trim().min(1).max(64),
  url: z.string().transform((v, ctx) => {
    try {
      return target(v).href;
    } catch {
      ctx.addIssue({ code: "custom", message: "Invalid public endpoint" });
      return z.NEVER;
    }
  }),
  interval: z
    .union([
      z.literal(1),
      z.literal(5),
      z.literal(10),
      z.literal(15),
      z.literal(30),
      z.literal(60),
    ])
    .default(5),
  method: z.enum(["GET", "HEAD", "POST"]).default("GET"),
  expected: z.number().int().min(200).max(599).default(200),
  slow: z.number().int().min(50).max(30000).default(1500),
});
export const advanced = z.object({
  group_id: z.string().max(64).nullable().default(null),
  tags: z
    .string()
    .max(160)
    .regex(/^[a-zA-Z0-9 ,_-]*$/)
    .default("")
    .transform((s) =>
      [
        ...new Set(
          s
            .split(",")
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean),
        ),
      ].join(","),
    ),
  timeout_ms: z.number().int().min(500).max(12000).default(8000),
  failures_needed: z.number().int().min(1).max(6).default(2),
  recoveries_needed: z.number().int().min(1).max(6).default(2),
  expect_text: z.string().max(256).default(""),
  json_rule: z
    .string()
    .max(128)
    .regex(/^(?:|\$|[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+){0,7})$/)
    .default(""),
  warning_days: z.number().int().min(1).max(180).default(30),
});
export type Settings = z.infer<typeof config> &
  Partial<z.infer<typeof advanced>>;
export type Monitor = Settings & {
  uptime30?: number | null;
  has_headers?: number;
  maintenance_active?: number;
  id: string;
  paused: number;
  due: number;
  checked: number | null;
  status: string;
  code: number | null;
  ms: number | null;
  error: string | null;
};
export type Bucket = {
  at: number;
  total: number;
  inconclusive?: number;
  passed: number;
  latency: number;
  measured: number;
};
export type Check = {
  monitor?: string;
  id: number;
  name: string;
  classification?: string;
  maintenance?: number;
  at: number;
  ok: number;
  ms: number | null;
  code: number | null;
  error: string | null;
};
export type Overview = {
  identity:{id:string;role:"owner"|"member";email:string|null};
  activeIncidents: number;
  groups: { id: string; name: string }[];
  monitors: Monitor[];
  series: Bucket[];
  recent: Check[];
};
