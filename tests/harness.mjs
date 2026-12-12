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
      HEADER_KEY:randomBytes(32).toString("base64"),TRUSTED_FETCH_HOSTS:"pulse-fixture.pages.dev",
      OWNER_KEY_HASH: createHash("sha256").update(key).digest("hex"),
    },
    ...options,
  });
  const db = await mf.getD1Database("DB");
  for (const migration of ["0001.sql","0002.sql","0003.sql","0004.sql","0005.sql","0006.sql","0007.sql"]) {
  const sql = await readFile("migrations/"+migration, "utf8");
  await db.batch(
    sql
      .split(";")
      .map((x) => x.trim())
      .filter(Boolean)
      .map((s) => db.prepare(s)),
  );
  }
  return { mf, db, key };
}
