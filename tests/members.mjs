import { test } from "node:test";
import assert from "node:assert/strict";
import { harness } from "./harness.mjs";
test("login throttling isolates source addresses while limiting guesses", async () => {
  const { mf, key } = await harness();
  const request = (path, body, ip) => mf.dispatchFetch("https://pulse.test/api/" + path, {
    method: "POST",
    headers: { Origin: "https://pulse.test", "Content-Type": "application/json", "CF-Connecting-IP": ip },
    body: JSON.stringify(body),
  });
  try {
    const login = await request("login", { key }, "192.0.2.1");
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const invitation = await mf.dispatchFetch("https://pulse.test/api/members", {
      method: "POST",
      headers: { Origin: "https://pulse.test", "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify({email: "throttle@example.com"}),
    });
    const { invite } = await invitation.json();
    const email = "throttle@example.com", proof = "a".repeat(64);
    assert.equal((await request("member-login", { email, proof, invite }, "192.0.2.2")).status, 200);
    for (let i=0; i<10; i++)
      assert.equal((await request("member-login", {email, proof: "b".repeat(64)}, "192.0.2.3")).status, 401);
    assert.equal((await request("member-login", {email, proof: "b".repeat(64)}, "192.0.2.3")).status, 429);
    assert.equal((await request("member-login", {email, proof}, "192.0.2.4")).status, 200);
    for (let i=0; i<20; i++)
      assert.equal((await request("member-login", {email: `missing${i}@example.com`, proof}, "192.0.2.5")).status, 401);
    assert.equal((await request("member-login", {email: "another@example.com", proof}, "192.0.2.5")).status, 429);
  } finally { await mf.dispose(); }
});
test("invitation, private monitoring, alert isolation and session revocation", async () => {
  const { mf, key, db } = await harness({
    outboundService: async (req) =>
      new URL(req.url).hostname === "cloudflare-dns.com"
        ? Response.json({
            Status: 0,
            Answer:
              new URL(req.url).searchParams.get("type") === "A"
                ? [{ type: 1, data: "93.184.216.34" }]
                : [],
          })
        : new Response("test", { status: 503 }),
  });
  function client() {
    let cookie = "";
    return async (path, method = "GET", body, status = 200) => {
      const r = await mf.dispatchFetch("https://pulse.test/api/" + path, {
        method,
        headers: {
          Cookie: cookie,
          Origin: "https://pulse.test",
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      assert.equal(r.status, status, path);
      if (r.headers.has("set-cookie"))
        cookie = r.headers.get("set-cookie").split(";")[0];
      return r.json();
    };
  }
  try {
    const owner = client(),
      a = client(),
      b = client(),
      guest = client();
    await guest("members", "GET", null, 401);
    await owner("login", "POST", { key });
    const email = "a@example.com",
      proof = "a".repeat(64);
    const { id, invite } = await owner("members", "POST", { email }, 201);
    const second = await owner(
      "members",
      "POST",
      { email: "b@example.com" },
      201,
    );
    await guest(
      "member-login",
      "POST",
      { email, proof, invite: second.invite },
      401,
    );
    await a("member-login", "POST", { email, proof, invite });
    await guest("member-login", "POST", { email, proof, invite }, 401);
    await guest("member-login", "POST", { email, proof: "b".repeat(64) }, 401);
    await b("member-login", "POST", {
      email: "b@example.com",
      invite: second.invite,
      proof,
    });
    for (const path of [
      "members",
      "notification-channels",
      "notification-deliveries",
    ])
      await a(path, "GET", null, 403);
    await a("notification-channels/email/test", "POST", {}, 403);
    await a("members/owner", "PATCH", { disabled: true }, 403);
    const group = await a("groups", "POST", { name: "Team" }, 200);
    await b("groups", "POST", { name: "Team" }, 200);
    const data = {
      name: "Secret A",
      url: "https://pulse-fixture.pages.dev/",
      group_id: group.id,
      account: "owner",
    };
    await b("monitors", "POST", data, 400);
    await a("monitors", "POST", { ...data, interval: 1 }, 403);
    const monitor = await a("monitors", "POST", data, 201),
      path = "monitors/" + monitor.id;
    assert.equal((await a("overview")).groups[0].name, "Team");
    await b(path, "DELETE", null, 404);
    await b(path, "PATCH", { paused: true }, 404);
    await b(path, "PUT", { ...data, group_id: null }, 409);
    await b(path + "/check", "POST", {}, 409);
    await b("bulk", "POST", { ids: [monitor.id], paused: true });
    await b("groups/" + group.id, "DELETE");
    await b("monitor-context/" + monitor.id, "GET", null, 404);
    const starts = Math.floor(Date.now() / 1000) + 600;
    const window = {
      description: "A only",
      starts,
      ends: starts + 300,
      groups: [],
      monitors: [monitor.id],
    };
    await b("maintenance", "POST", window, 400);
    await a("maintenance", "POST", window, 201);
    assert.equal((await b("maintenance")).length, 0);
    await a(path + "/check", "POST", {});
    await db.prepare("UPDATE monitors SET checked=0,due=0").run();
    await (
      await mf.getWorker()
    ).scheduled({ scheduledTime: Date.now(), cron: "* * * * *" });
    const incidents = await a("incidents");
    assert.equal(incidents.length, 1);
    assert.equal((await a("notifications")).unread, 1);
    await a("notification-settings", "PUT", {
      enabled: false,
      recovery: false,
    });
    for (const other of [owner, b]) {
      const view = await other("overview");
      for (const field of ["series", "recent", "monitors"])
        assert.deepEqual(view[field], []);
      assert.deepEqual(await other(path + "/history"), []);
      assert.equal((await other("notifications")).unread, 0);
      assert.equal((await other("notifications")).settings.enabled, 1);
      await other("notifications/read-all", "POST", {});
      await other("incidents/" + incidents[0].id, "GET", null, 404);
    }
    assert.equal((await a("notifications")).unread, 1);
    assert.equal(
      (
        await db
          .prepare("SELECT count(*) n FROM notification_deliveries")
          .first()
      ).n,
      0,
    );
    const listing = JSON.stringify(await owner("members"));
    assert(
      !listing.includes(proof) &&
        !listing.includes(invite) &&
        !listing.includes("verifier"),
    );
    await owner("members/" + id, "PATCH", { disabled: true });
    await a("overview", "GET", null, 401);
    await guest("member-login", "POST", { email, proof }, 401);
    await owner("members/" + id, "PATCH", { disabled: false });
    await guest("member-login", "POST", { email, proof });
    assert.equal((await guest("overview")).monitors[0].name, "Secret A");
    const memberId = (await guest("overview")).identity.id;
    const day = Math.floor(Date.now() / 86400000);
    await db
      .prepare("INSERT OR REPLACE INTO counters VALUES(?,20,?)")
      .bind("on-demand:" + memberId + ":" + day, (day + 1) * 86400)
      .run();
    await guest(path + "/check", "POST", {}, 429);
    const revoked = await owner(
      "members",
      "POST",
      { email: "expired@example.com" },
      201,
    );
    await owner("members/" + revoked.id, "DELETE");
    await guest(
      "member-login",
      "POST",
      { email: "expired@example.com", proof, invite: revoked.invite },
      401,
    );
  } finally {
    await mf.dispose();
  }
});

test("traffic is owner-only, bounded and identities are server-side",async()=>{
 const {mf,key,db}=await harness();
 try{
 const base="https://pulse.test",url=base+"/api/";
 const post=(p,value,cookie="",origin=base)=>mf.dispatchFetch(url+p,{method:"POST",headers:{Origin:origin,"Content-Type":p==="visit"?"text/plain":"application/json",Cookie:cookie,"User-Agent":"Mobile Safari"},body:JSON.stringify(value),cf:{country:"MA"}});
 const data={page:"Home",source:"LinkedIn",tab:crypto.randomUUID()};
 const get=cookie=>mf.dispatchFetch(url+"traffic",{headers:{Cookie:cookie}});
 assert.equal((await get("")).status,401);
 assert.equal((await post("visit",data,"","https://example.org")).status,403);
 assert.equal((await post("visit",{...data,identity:"owner"})).status,400);
 assert.equal((await post("visit",data,"","https://pulse.youssefhrd.com")).status,204);
 const token=r=>r.headers.get("set-cookie").split(";")[0];
 const owner=token(await post("login",{key}));
 const email="visit@example.org";
 const {invite}=await (await post("members",{email},owner)).json();
 const member=token(await post("member-login",{email,invite,proof:"a".repeat(64)}));
 assert.equal((await get(member)).status,403);
 assert.equal((await post("view",{...data,page:"Monitors"},member)).status,204);
 const result=await (await get(owner)).json();
 assert.equal(result.metrics.views,2);
 assert.equal(result.metrics.linkedin,2);
 assert.equal(result.recent[0].identity,email);
 assert.equal(result.recent[1].identity,null);
 assert.equal(result.recent[1].country,"MA");
 assert(!JSON.stringify(result).includes(data.tab));
 for(let i=0;i<21;i++) await post("visit",data);
 assert.equal((await (await get(owner)).json()).metrics.views,21);
 await db.prepare("INSERT INTO traffic SELECT 1500,unixepoch(),'fixture',NULL,'Home','Other','XX','Mobile'").run();
 await post("visit",{...data,tab:crypto.randomUUID()});
 assert.equal((await db.prepare("SELECT max(id) n FROM traffic").first()).n,1500);
 }finally{await mf.dispose()}
});
