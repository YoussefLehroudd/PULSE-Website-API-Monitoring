import { Miniflare } from "miniflare";
import { readFile } from "node:fs/promises";
import { createHash, randomBytes } from "node:crypto";
export async function harness(options = {}) {
  const key = randomBytes(32).toString("hex");
  const mf = new Miniflare({
    modules: true,
    scriptPath: "build/worker.js",
    compatibilityDate: "2026-06-01",
    d1Databases: ["DB"],
    bindings: {
      OWNER_KEY_HASH: createHash("sha256").update(key).digest("hex"),
    },
    ...options,
  });
  const db = await mf.getD1Database("DB");
  const sql = await readFile("migrations/0001.sql", "utf8");
  await db.batch(
    sql
      .split(";")
      .map((x) => x.trim())
      .filter(Boolean)
      .map((s) => db.prepare(s)),
  );
  return { mf, db, key };
}
