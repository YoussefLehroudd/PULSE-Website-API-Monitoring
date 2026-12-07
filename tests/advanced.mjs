import test from "node:test";
import assert from "node:assert/strict";
import { harness } from "./harness.mjs";
test("private API monitors, project organization, maintenance and domain evidence", async () => {
  let body = '{"health":{"ok":true}}',
    sent,
    delay = 0;
  const { mf, db, key } = await harness({
    outboundService: async (req) => {
      const u = new URL(req.url);
      if (u.hostname === "cloudflare-dns.com")
        return Response.json({
          Status: 0,
          Answer: [{ type: 1, data: "93.184.216.34" }],
        });
      if (u.hostname === "rdap.verisign.com")
        return Response.json({
          ldhName: "EXAMPLE.COM",
          events: [
            { eventAction: "expiration", eventDate: "2030-01-01T00:00:00Z" },
          ],
        });
      sent = { method: req.method, auth: req.headers.get("Authorization") };
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      return new Response(body);
    },
  });
  const base = "https://pulse.test",
    headers = { Origin: base, "Content-Type": "application/json" };
  async function req(path, method = "GET", data) {
    return mf.dispatchFetch(base + "/api/" + path, {
      method,
      headers,
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  }
  try {
    assert.equal((await req("groups")).status, 401);
    const login = await req("login", "POST", { key });
    headers.Cookie = login.headers.get("set-cookie").split(";")[0];
    const group = await (
      await req("groups", "POST", { name: "Applications" })
    ).json();
    assert.equal(
      (await req("groups/" + group.id, "PUT", { name: "Production" })).status,
      200,
    );
    const settings = {
      name: "Example",
      url: "https://pulse-fixture.pages.dev/health",
      group_id: group.id,
      tags: "Web, API,web",
      method: "POST",
      interval: 5,
      failures_needed: 1,
      recoveries_needed: 3,
      json_rule: "health.ok",
      expect_text: "true",
      timeout_ms: 500,
      headers: { Authorization: "Bearer isolated-fixture" },
    };
    assert.equal((await req("monitors", "POST", settings)).status, 400);
    assert.equal(
      (
        await req("monitors", "POST", {
          ...settings,
          authorize_post: true,
          url: "https://untrusted.example.com",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await req("monitors", "POST", {
          ...settings,
          authorize_post: true,
          headers: { Host: "invalid" },
        })
      ).status,
      400,
    );
    const saved = await req("monitors", "POST", {
      ...settings,
      authorize_post: true,
    });
    assert.equal(saved.status, 201);
    const { id } = await saved.json(),
      path = "monitors/" + id;
    const read = async () => await (await req("overview")).json();
    const m = (await read()).monitors[0];
    assert.equal(m.tags, "web,api");
    assert.equal(m.has_headers, 1);
    assert.ok(!JSON.stringify(m).includes("Bearer"));
    assert.ok(!("sealed_headers" in m));
    assert.ok(
      !(
        await db.prepare("SELECT sealed_headers FROM monitors").first()
      ).sealed_headers.includes("isolated-fixture"),
    );
    async function check() {
      await db
        .prepare("UPDATE monitors SET checked=0,due=0 WHERE id=?")
        .bind(id)
        .run();
      assert.equal((await req(path + "/check", "POST")).status, 200);
    }
    await check();
    assert.deepEqual(sent, { method: "POST", auth: "Bearer isolated-fixture" });
    assert.equal((await req(path + "/check", "POST")).status, 409);
    body = '{"other":false}';
    await check();
    assert.equal((await read()).monitors[0].status, "down");
    const start = Math.floor(Date.now() / 1000);
    assert.equal(
      (
        await req("maintenance", "POST", {
          starts: start,
          ends: start + 3600,
          description: "Upgrade",
          groups: [group.id],
          monitors: [],
        })
      ).status,
      201,
    );
    body = '{"health":{"ok":true}}';
    await check();
    let o = await read();
    assert.equal(o.recent[0].maintenance, 1);
    assert.equal(o.series[0].total, 2);
    assert.equal(o.series[0].passed, 1);
    assert.equal(o.series[0].planned, 1);
    assert.equal((await (await req("maintenance")).json())[0].state, "active");
    await db
      .prepare(
        "UPDATE maintenance_windows SET starts=starts-4000,ends=ends-4000",
      )
      .run();
    await check();
    await check();
    assert.equal((await read()).monitors[0].status, "recovering");
    await check();
    assert.equal((await read()).monitors[0].status, "online");
    body = "x".repeat(16385);
    await check();
    assert.equal((await read()).monitors[0].status, "unknown");
    delay = 800;
    await check();
    assert.equal((await read()).monitors[0].error, "Request timed out");
    assert.equal(
      (await req("bulk", "POST", { ids: [id], paused: true })).status,
      200,
    );
    assert.equal((await read()).monitors[0].paused, 1);
    assert.equal(
      (await req("bulk", "POST", { ids: [id], paused: false })).status,
      200,
    );
    assert.equal((await (await req("groups")).json())[0].total, 5);
    const ctx = await (await req("monitor-context/" + id)).json();
    assert.equal(ctx.certificate_expires, null);
    assert.equal(ctx.expires, null);
    const changed = {
      ...settings,
      url: "https://www.example.com",
      method: "GET",
      expect_text: "",
      json_rule: "",
      headers: undefined,
    };
    assert.equal((await req(path, "PUT", changed)).status, 200);
    assert.equal((await read()).monitors[0].has_headers, 0);
    assert.equal(
      (await (await req("monitor-context/" + id)).json()).expires,
      1893456000,
    );
    assert.equal((await req("groups/" + group.id, "DELETE")).status, 200);
    assert.equal((await read()).monitors[0].group_id, null);
    assert.equal(
      (
        await db
          .prepare("SELECT count(*) n FROM pulse_migrations WHERE version=3")
          .first()
      ).n,
      1,
    );
  } finally {
    await mf.dispose();
  }
});
