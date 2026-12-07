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
  method: z.enum(["GET", "HEAD"]).default("GET"),
  expected: z.number().int().min(200).max(599).default(200),
  slow: z.number().int().min(50).max(30000).default(1500),
});
export type Settings = z.infer<typeof config>;
export type Monitor = Settings & {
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
  id: number;
  name: string;
  classification?: "legacy" | "pass" | "unknown" | "http_failure";
  at: number;
  ok: number;
  ms: number | null;
  code: number | null;
  error: string | null;
};
export type Overview = {
  monitors: Monitor[];
  series: Bucket[];
  recent: Check[];
};
