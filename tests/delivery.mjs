import test from "node:test";
import assert from "node:assert/strict";
import { harness } from "./harness.mjs";
test("owner-only encrypted channel settings, bounded queue and mocked provider outcomes",async()=>{
 const calls=[];let emailStatus=500,telegramStatus=500;
 const {mf,db,key}=await harness({outboundService:async req=>{
 const u=new URL(req.url);calls.push({host:u.hostname,id:req.headers.get("Idempotency-Key"),body:await req.json()});
 const status=u.hostname==="api.resend.com"?emailStatus:telegramStatus;
 if(status===307)return Response.redirect("https://redirect.invalid/fixture",307);
 return Response.json({ok:status===200},{status});
 }});
 let cookie="";
 const request=(path,method="GET",body)=>mf.dispatchFetch("https://pulse.test/api/"+path,{method,headers:{Origin:"https://pulse.test","Content-Type":"application/json",Cookie:cookie},body:body===undefined?undefined:JSON.stringify(body)});
 try{
 assert.equal((await request("notification-channels")).status,401);
 const login=await request("login","POST",{key});assert.equal(login.status,200);cookie=login.headers.get("set-cookie").split(";")[0];
 const token="re_fixture_secret_123456";
 assert.equal((await request("notification-channels/email","PUT",{enabled:true,credentials:{token,from:"sender@example.com",to:"owner@example.com"}})).status,200);
 assert.equal((await request("notification-channels/telegram","PUT",{enabled:true,credentials:{token:"123456789:abcdefghijklmnopqrstuvwx",chat:"12345"}})).status,200);
 const settings=await (await request("notification-channels")).text();assert.ok(!settings.includes(token));assert.ok(!settings.includes("owner@example.com"));
 const stored=await db.prepare("SELECT cipher FROM notification_channels WHERE channel='email'").first();assert.ok(stored.cipher&&!stored.cipher.includes(token));
 for(const c of ["email","telegram"]){assert.equal((await request("notification-channels/"+c+"/test","POST",{})).status,202);assert.equal((await request("notification-channels/"+c+"/test","POST",{})).status,429);}
 const worker=await mf.getWorker(), tick=()=>worker.scheduled({scheduledTime:Date.now(),cron:"* * * * *"});
 await tick();
 const rows=await (await request("notification-deliveries")).json();
 assert.equal(rows.find(r=>r.channel==="email").status,"pending");
 assert.equal(rows.find(r=>r.channel==="telegram").status,"failed");
 assert.equal(calls.length,2);
 emailStatus=200;await db.prepare("UPDATE notification_deliveries SET due=0 WHERE status='pending'").run();await tick();
 assert.equal(calls.filter(x=>x.host==="api.telegram.org").length,1);
 const mails=calls.filter(x=>x.host==="api.resend.com");assert.equal(mails.length,2);assert.ok(mails[0].id);assert.equal(mails[0].id,mails[1].id);
 assert.equal((await db.prepare("SELECT status FROM notification_deliveries WHERE channel='email'").first()).status,"sent");
 await db.prepare("UPDATE counters SET count=50 WHERE key LIKE 'notify:email:%'").run();
 await db.prepare("INSERT INTO notification_deliveries(id,channel,revision,message,created,due) SELECT 'quota','email',revision,'fixture',unixepoch(),0 FROM notification_channels WHERE channel='email'").run();
 await tick();assert.equal(calls.length,3);assert.equal((await db.prepare("SELECT error FROM notification_deliveries WHERE id='quota'").first()).error,"Daily delivery limit reached");
 // A scheduler backlog larger than the ten-row cleanup batch must never replay Telegram.
 await db.prepare("WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<15) INSERT INTO notification_deliveries(id,channel,revision,message,created,due,status,attempts) SELECT 'expired-'||n,'telegram',1,'fixture',unixepoch(),0,'sending',1 FROM seq").run();
 await Promise.all([tick(),tick()]);
 assert.equal(calls.length,3);
 assert.equal((await db.prepare("SELECT count(*) n FROM notification_deliveries WHERE id LIKE 'expired-%' AND status='failed'").first()).n,15);
 telegramStatus=429;
 await db.prepare("INSERT INTO notification_deliveries(id,channel,revision,message,created,due) SELECT 'limited',channel,revision,'fixture',unixepoch(),0 FROM notification_channels WHERE channel='telegram'").run();
 await tick();
 const limited=await db.prepare("SELECT status,attempts,due-created AS delay FROM notification_deliveries WHERE id='limited'").first();
 assert.equal(limited.status,"pending");assert.equal(limited.attempts,1);assert.ok(limited.delay>=60);
 telegramStatus=307;
 await db.prepare("UPDATE notification_deliveries SET due=0 WHERE id='limited'").run();
 await tick();
 assert.equal((await db.prepare("SELECT status FROM notification_deliveries WHERE id='limited'").first()).status,"failed");
 assert.ok(calls.every(c=>["api.telegram.org","api.resend.com"].includes(c.host)));
 }finally{await mf.dispose();}
});
