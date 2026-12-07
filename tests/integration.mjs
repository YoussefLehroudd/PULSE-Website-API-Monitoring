import test from "node:test";
import assert from "node:assert/strict";
import { harness } from "./harness.mjs";
test("authenticated CRUD, leases, scheduling, verification and durable rollups", async () => {
  let dnsAddress = "93.184.216.34";
  let status = 200,
    attempts = 0;
  const { mf, db, key } = await harness({
    outboundService: async (req) => {
      const u = new URL(req.url);
      if (u.hostname === "cloudflare-dns.com")
        return Response.json({
          Status: 0,
          Answer:
            u.searchParams.get("type") === "A"
              ? [{ type: 1, data: dnsAddress }]
              : [],
        });
      attempts++;
      return new Response("", { status });
    },
  });
  let cookie = "";
  async function request(
    path,
    method = "GET",
    body,
    origin = "https://pulse.test",
  ) {
    return mf.dispatchFetch("https://pulse.test/api/" + path, {
      method,
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        Cookie: cookie,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  }
  try {
    assert.equal((await request("overview")).status, 401);
    assert.equal((await request("incidents")).status, 401);
    assert.equal(
      (await request("login", "POST", { key }, "https://wrong.test")).status,
      403,
    );
    assert.equal(
      (await request("login", "POST", { key: "wrong" })).status,
      401,
    );
    const login = await request("login", "POST", { key });
    assert.equal(login.status, 200);
    cookie = login.headers.get("set-cookie").split(";")[0];
    const settings = {
      name: "Integration fixture",
      url: "https://pulse-fixture.pages.dev/",
    };
    const saved = await request("monitors", "POST", settings);
    assert.equal(saved.status, 201);
    const { id } = await saved.json(),
      path = "monitors/" + id;
    const pair = await Promise.all([
      request(path + "/check", "POST"),
      request(path + "/check", "POST"),
    ]);
    assert.deepEqual(pair.map((r) => r.status).sort(), [200, 409]);
    assert.equal(attempts, 1);
    const worker = await mf.getWorker();
    async function tick() {
      await db
        .prepare("UPDATE monitors SET checked=0,due=0 WHERE id=?")
        .bind(id)
        .run();
      await worker.scheduled({ scheduledTime: Date.now(), cron: "* * * * *" });
    }
    status = 503;
    await tick();
    assert.equal(
      (await db.prepare("SELECT status FROM monitors").first()).status,
      "verifying",
    );
    await tick();
    assert.equal(
      (await db.prepare("SELECT status FROM monitors").first()).status,
      "down",
    );
    const opened = await (await request("incidents?state=active")).json();
    assert.equal(opened.length,1);
    await tick();
    assert.equal((await (await request("incidents?state=active")).json()).length,1);
    status = 200;
    await tick();
    assert.equal((await db.prepare("SELECT status FROM monitors").first()).status,"recovering");
    await tick();
    const detail = await (await request("incidents/"+opened[0].id)).json();
    assert.ok(detail.incident.resolved !== null);
    assert.deepEqual(detail.events.map(e=>e.kind),["opened","recovering","resolved"]);
    const stats = await (await request("overview?days=90")).json();
    assert.equal(stats.series[0].total, 6);
    assert.equal(stats.series[0].passed, 3);
    assert.equal(stats.monitors[0].status, "online");
    assert.equal((await request(path, "PATCH", { paused: true })).status, 200);
    assert.equal((await request(path + "/check", "POST")).status, 409);
    assert.equal(
      (await request(path, "PUT", { ...settings, name: "Changed" })).status,
      200,
    );
    assert.equal((await request(path, "PATCH", { paused: false })).status, 200);
    // Reject the unsafe DNS answer before contacting the monitored host.
    dnsAddress = "10.0.0.4";
    const before = attempts;
    await tick();
    assert.equal(attempts, before);
    assert.equal(
      (
        await db
          .prepare("SELECT error FROM monitors WHERE id=?")
          .bind(id)
          .first()
      ).error,
      "No permitted public address",
    );
    const afterUnknown = await (await request("overview?days=90")).json();
    assert.equal(afterUnknown.series[0].total, 6);
    assert.equal(afterUnknown.series[0].inconclusive, 1);
    assert.equal(afterUnknown.monitors[0].status, "unknown");
    assert.equal((await (await request("incidents?state=active")).json()).length,0);
    // Both automatic and manual checks use the same daily capacity reservation.
    await db
      .prepare("UPDATE counters SET count=3600 WHERE key LIKE 'checks:%'")
      .run();
    await tick();
    const deferred = await db
      .prepare("SELECT due,lease FROM monitors WHERE id=?")
      .bind(id)
      .first();
    assert.equal(deferred.due, (Math.floor(Date.now() / 86400000) + 1) * 86400);
    assert.equal(deferred.lease, null);
    assert.equal(attempts, before);
    const firstFast = await request("monitors", "POST", {
      ...settings,
      interval: 1,
    });
    assert.equal(firstFast.status, 201);
    assert.equal(
      (await request("monitors", "POST", { ...settings, interval: 1 })).status,
      409,
    );
    assert.equal((await request(path, "DELETE")).status, 200);
    assert.equal(
      (await db.prepare("SELECT COUNT(*) n FROM checks").first()).n,
      0,
    );
    assert.equal((await request("logout", "POST")).status, 200);
    assert.equal((await request("overview")).status, 401);
  } finally {
    await mf.dispose();
  }
});
