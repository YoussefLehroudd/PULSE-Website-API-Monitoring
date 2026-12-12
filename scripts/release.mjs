// Publish a tested build to the existing PULSE resources.
import { randomBytes } from "node:crypto";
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
  const result = await cf(queryPath, "POST", {
    sql: "PRAGMA table_info(" + table + ")",
  });
  return new Set(result[0].results.map((row) => row.name));
};
const required = {
  monitors: ["confirmed_failure_at", "confirmed_failures"],
  checks: ["classification"],
  hourly: ["inconclusive"],
  daily: ["inconclusive"],
  incidents: [
    "id",
    "monitor",
    "started",
    "detected",
    "resolved",
    "reason",
    "recovery_count",
  ],
  incident_events: ["id", "incident", "at", "kind", "detail"],
};
async function migrationState() {
  let found = 0,
    expected = 0;
  for (const [table, names] of Object.entries(required)) {
    const actual = await columns(table);
    for (const name of names) {
      expected++;
      if (actual.has(name)) found++;
    }
  }
  return { found, expected };
}
const before = await migrationState();
if (before.found === 0) {
  await cf(queryPath, "POST", {
    sql: await readFile("migrations/0002.sql", "utf8"),
  });
} else if (before.found !== before.expected) {
  throw Error(
    "Partial incident migration detected; inspect D1 before publishing",
  );
}
const after = await migrationState();
if (after.found !== after.expected)
  throw Error("Incident schema verification failed");
// Previously released databases may predate the migration ledger.
const query = async (sql) => (await cf(queryPath, "POST", { sql }))[0].results;
const migration = await readFile("migrations/0003.sql", "utf8");
const additions = [
  ...migration.matchAll(/ALTER TABLE (\w+) ADD COLUMN (\w+)/g),
].map((m) => [m[1], m[2]]);
const tables = [...migration.matchAll(/CREATE TABLE (\w+)/g)].map((m) => m[1]);
const indexes = [...migration.matchAll(/CREATE INDEX (\w+)/g)].map((m) => m[1]);
async function verifyAdvanced() {
  const names = new Set(
    (
      await query(
        "SELECT name FROM sqlite_master WHERE type IN ('table','index')",
      )
    ).map((r) => r.name),
  );
  for (const idx of [
    "incidents_one_open",
    "incidents_history",
    "incident_events_history",
  ])
    if (!names.has(idx)) throw Error("Incomplete Phase 2A index: " + idx);
  const actual = new Map();
  for (const [t] of additions)
    if (!actual.has(t)) actual.set(t, await columns(t));
  const parts = [
    ...tables.map((t) => names.has(t)),
    ...indexes.map((i) => names.has(i)),
    ...additions.map(([t, k]) => actual.get(t).has(k)),
  ];
  if (
    parts.every(Boolean) &&
    (await query("SELECT version FROM pulse_migrations WHERE version=3"))
      .length === 1
  )
    return true;
  if (parts.some(Boolean))
    throw Error("Partial migration 0003; inspect D1 before publishing");
  return false;
}
if (!(await verifyAdvanced())) {
  await cf(queryPath, "POST", { sql: migration });
  if (!(await verifyAdvanced()))
    throw Error("Migration 0003 verification failed");
}
async function verifyTableDefinitions(version) {
 const migration = await readFile("migrations/" + version + ".sql", "utf8");
 const normalize = sql => sql.trim().replace(/\s+/g, " ");
 for (const statement of migration.split(";")) {
  const table = /^CREATE TABLE (notification_\w+)/.exec(statement.trim())?.[1];
  if (!table) continue;
  const [stored] = await query("SELECT sql FROM sqlite_master WHERE type='table' AND name='" + table + "'");
  if (!stored || normalize(stored.sql) !== normalize(statement)) throw Error("Unexpected table constraints: " + table);
 }
}
async function verifyUnique(table, expected) {
 const indexes = await query("PRAGMA index_list(" + table + ")");
 for (const index of indexes) {
  if (!index.unique || index.partial || !/^\w+$/.test(index.name)) continue;
  const cols = await query("PRAGMA index_info(" + index.name + ")");
  if (JSON.stringify(cols.map(col => col.name)) === JSON.stringify(expected)) return;
 }
 throw Error("Missing unique constraint on " + table);
}
async function verifyNotifications() {
 const objects=["notification_events","notification_settings","notifications_recent","notifications_unread"];
 const names=new Set((await query("SELECT name FROM sqlite_master WHERE type IN ('table','index')")).map(r=>r.name));
 const ledger=(await query("SELECT version FROM pulse_migrations WHERE version=4")).length===1;
 const parts=objects.map(n=>names.has(n));
 if(parts.every(Boolean)&&ledger){
  const required={notification_events:["id","incident","monitor","monitor_name","kind","at","read_at"],notification_settings:["id","enabled","recovery"]};
  for(const [table,keys] of Object.entries(required)){const actual=await columns(table);if(keys.some(k=>!actual.has(k)))throw Error("Incomplete notification schema");}
  for(const [index,keys] of [["notifications_recent",["at","id"]],["notifications_unread",["read_at","at"]]]){
 const actual=(await query("PRAGMA index_info("+index+")")).map(r=>r.name);
 if(JSON.stringify(actual)!==JSON.stringify(keys))throw Error("Incorrect notification index: "+index);
 }
 await verifyTableDefinitions("0004");
 await verifyUnique("notification_events", ["incident","kind","monitor","at"]);
 if((await query("SELECT id FROM notification_settings WHERE id=1")).length!==1)throw Error("Notification settings missing");
  return true;
 }
 if(parts.some(Boolean)||ledger)throw Error("Partial migration 0004; inspect D1 before publishing");
 return false;
}
if(!(await verifyNotifications())){
 await cf(queryPath,"POST",{sql:await readFile("migrations/0004.sql","utf8")});
 if(!(await verifyNotifications()))throw Error("Migration 0004 verification failed");
}
const deliveryObjects=["notification_channels","notification_deliveries","notification_delivery_due","notification_delivery_recent"];
async function verifyDelivery(){
 const names=new Set((await query("SELECT name FROM sqlite_master WHERE type IN ('table','index')")).map(r=>r.name));
 const parts=deliveryObjects.map(n=>names.has(n));
 const ledger=(await query("SELECT version FROM pulse_migrations WHERE version=5")).length===1;
 if(parts.every(Boolean)&&ledger){
 const required={notification_channels:["channel","enabled","cipher","revision"],notification_deliveries:["id","event_id","channel","revision","message","created","due","attempts","status","lease","error","finished"]};
 for(const [table,keys] of Object.entries(required)){const actual=await columns(table);if(keys.some(k=>!actual.has(k)))throw Error("Incomplete delivery schema: "+table);}
 for(const [index,keys] of [["notification_delivery_due",["status","due"]],["notification_delivery_recent",["created"]]]){
 const actual=(await query("PRAGMA index_info("+index+")")).map(r=>r.name);
 if(JSON.stringify(actual)!==JSON.stringify(keys))throw Error("Incorrect delivery index: "+index);
 }
 await verifyTableDefinitions("0005");
 await verifyUnique("notification_deliveries", ["event_id","channel"]);
 const links = await query("PRAGMA foreign_key_list(notification_deliveries)");
 if (!links.some(link => link.table === "notification_channels" && link.from === "channel" && link.to === "channel")) throw Error("Missing delivery channel reference");
 if((await query("SELECT channel FROM notification_channels WHERE channel IN ('email','telegram')")).length!==2)throw Error("Missing notification channel settings");
 return true;
 }
 if(parts.some(Boolean)||ledger)throw Error("Partial migration 0005");
 return false;
}
if(!(await verifyDelivery())){
 await cf(queryPath,"POST",{sql:await readFile("migrations/0005.sql","utf8")});
 if(!(await verifyDelivery()))throw Error("Migration 0005 verification failed");
}
for(const [version,prefix] of [[6,"member"],[7,"traffic"]]){
const accountSchema=await readFile("migrations/000"+version+".sql","utf8");
async function verifyAccounts(){
 const names=new Map((await query("SELECT name,sql FROM sqlite_master WHERE type IN ('table','index') AND name GLOB '"+prefix+"*'")).map(r=>[r.name,r.sql]));
 const normalize=s=>s.trim().replace(/\s+/g," ");
 const parts=[];
 for(const sql of accountSchema.split(";").map(s=>s.trim())){
 const name=/^CREATE (?:TABLE|INDEX) (\w+)/.exec(sql)?.[1];
 if(name){
 if(names.has(name)&&normalize(names.get(name))!==normalize(sql))throw Error("Incorrect schema for "+name);
 parts.push(names.has(name));
 }
 const table=/^ALTER TABLE (\w+)/.exec(sql)?.[1];
 if(table){
 const col=(await query("PRAGMA table_info("+table+")")).find(x=>x.name==="account");
 if(col&&(col.type!=="TEXT"||!col.notnull||col.dflt_value!=="'owner'"))throw Error("Invalid account column on "+table);
 parts.push(!!col);
 }
 }
 parts.push((await query("SELECT version FROM pulse_migrations WHERE version="+version)).length===1);
 if(parts.every(Boolean))return true;
 if(parts.some(Boolean))throw Error("Partial migration "+version);
 return false;
}
if(!await verifyAccounts()){
 await cf(queryPath,"POST",{sql:accountSchema});
 if(!await verifyAccounts())throw Error("Migration verification failed for "+version);
}
}
const secrets = await cf(engine + "/secrets");
const extraBindings = [];
if (!secrets.some((s) => s.name === "HEADER_KEY")) {
  if (
    (
      await query(
        "SELECT 1 FROM monitors WHERE sealed_headers IS NOT NULL UNION ALL SELECT 1 FROM notification_channels WHERE cipher IS NOT NULL UNION ALL SELECT 1 FROM members WHERE verifier IS NOT NULL LIMIT 1",
      )
    ).length
  )
    throw Error("Restore existing header encryption key before releasing");
  extraBindings.push({
    type: "secret_text",
    name: "HEADER_KEY",
    text: randomBytes(32).toString("base64"),
  });
}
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
          ...extraBindings,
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
