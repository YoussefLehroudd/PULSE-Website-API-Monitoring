// Publish a tested build to the existing PULSE resources.
import { readFile } from "node:fs/promises";
import "./assets.mjs";
const {
  CLOUDFLARE_API_TOKEN: token,
  CLOUDFLARE_ACCOUNT_ID: account,
  PULSE_DB_ID: db,
} = process.env;
if (!token || !account || !db)
  throw Error(
    "Set CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID and PULSE_DB_ID",
  );
const base = "https://api.cloudflare.com/client/v4",
  root = "/accounts/" + account;
async function cf(path, method = "GET", body, auth = token) {
  const form = body instanceof FormData;
  const response = await fetch(base + path, {
    method,
    headers: {
      Authorization: "Bearer " + auth,
      ...(body && !form ? { "Content-Type": "application/json" } : {}),
    },
    body: form ? body : JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok || !payload.success)
    throw Error(
      method +
        " " +
        path +
        " " +
        response.status +
        " " +
        JSON.stringify(payload.errors),
    );
  return payload.result;
}
const database = await cf(root + "/d1/database/" + db);
if (database.name !== "pulse-db")
  throw Error("PULSE database identity mismatch");
const project = root + "/pages/projects/pulse",
  engine = root + "/workers/scripts/pulse-monitoring-engine";
await cf(project);
await cf(root + "/d1/database/" + db + "/query", "POST", {
  sql: await readFile("migrations/0001.sql", "utf8"),
});
// Apply the additive incident migration once. Fail closed on partial schemas.
const queryPath = root + "/d1/database/" + db + "/query";
const columns = async (table) => {
  const result = await cf(queryPath, "POST", {sql: "PRAGMA table_info(" + table + ")"});
  return new Set(result[0].results.map((row) => row.name));
};
const required = {
  monitors: ["confirmed_failure_at","confirmed_failures"],
  checks: ["classification"],
  hourly: ["inconclusive"],
  daily: ["inconclusive"],
  incidents: ["id","monitor","started","detected","resolved","reason","recovery_count"],
  incident_events: ["id","incident","at","kind","detail"],
};
async function migrationState() {
  let found = 0, expected = 0;
  for (const [table, names] of Object.entries(required)) {
    const actual = await columns(table);
    for (const name of names) { expected++; if(actual.has(name)) found++; }
  }
  return {found, expected};
}
const before = await migrationState();
if (before.found === 0) {
  await cf(queryPath, "POST", {sql: await readFile("migrations/0002.sql","utf8")});
} else if (before.found !== before.expected) {
  throw Error("Partial incident migration detected; inspect D1 before publishing");
}
const after = await migrationState();
if (after.found !== after.expected) throw Error("Incident schema verification failed");
const form = new FormData();
form.append(
  "metadata",
  new Blob(
    [
      JSON.stringify({
        main_module: "worker.js",
        compatibility_date: "2026-06-01",
        compatibility_flags: ["global_fetch_strictly_public"],
        keep_bindings: ["secret_text"],
        bindings: [
          { type: "d1", name: "DB", id: db },
          {
            type: "plain_text",
            name: "TRUSTED_FETCH_HOSTS",
            text: process.env.TRUSTED_FETCH_HOSTS ?? "www.youssefhrd.com",
          },
        ],
      }),
    ],
    { type: "application/json" },
  ),
);
form.append(
  "worker.js",
  new File([await readFile("build/worker.js")], "worker.js", {
    type: "application/javascript+module",
  }),
);
await cf(engine, "PUT", form);
await cf(engine + "/schedules", "PUT", [{ cron: "* * * * *" }]);
await cf(project, "PATCH", {
  deployment_configs: {
    production: {
      services: {
        ENGINE: {
          service: "pulse-monitoring-engine",
          environment: "production",
        },
      },
      fail_open: false,
    },
    preview: { fail_open: false },
  },
});
const { jwt } = await cf(project + "/upload-token");
const uploaded = await cf(
  "/pages/assets/upload",
  "POST",
  JSON.parse(await readFile(".pulse/assets.json", "utf8")),
  jwt,
);
if (uploaded.unsuccessful_keys?.length)
  throw Error("Pages asset upload incomplete");
const deploy = new FormData();
deploy.append("branch", "main");
deploy.append("manifest", await readFile(".pulse/manifest.json", "utf8"));
for (const file of ["_headers", "_routes.json"])
  deploy.append(file, new File([await readFile("public/" + file)], file));
const worker = new FormData();
worker.append("metadata", JSON.stringify({ main_module: "index.js" }));
worker.append(
  "index.js",
  new File([await readFile("pages/index.js")], "index.js", {
    type: "application/javascript+module",
  }),
);
deploy.append(
  "_worker.bundle",
  new File([await new Response(worker).blob()], "_worker.bundle"),
);
const rollout = await cf(project + "/deployments", "POST", deploy);
for (let attempt = 0; attempt < 60; attempt++) {
  const current = await cf(project + "/deployments/" + rollout.id);
  if (current.latest_stage.status === "failure")
    throw Error("Pages deployment failed");
  if (
    current.latest_stage.name === "deploy" &&
    current.latest_stage.status === "success"
  ) {
    console.log(current.url);
    break;
  }
  if (attempt === 59) throw Error("Pages deployment verification timed out");
  await new Promise((done) => setTimeout(done, 2000));
}
