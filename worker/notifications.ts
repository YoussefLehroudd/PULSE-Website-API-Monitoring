import { Hono } from "hono";
import type { Env } from "./engine";
export const notifications = new Hono<{Bindings: Env}>();
notifications.get("/notifications", async c => {
 const db=c.env.DB;
 const unread=c.req.query("unread")==="1";
 const account=c.get("account");
 const [events,count,settings]=await db.batch(account!=="owner"?[
 db.prepare("SELECT * FROM member_events WHERE account=? "+(unread?"AND read_at IS NULL ":"")+"ORDER BY at DESC,id DESC LIMIT 100").bind(account),
 db.prepare("SELECT COUNT(*) AS n FROM member_events WHERE account=? AND read_at IS NULL").bind(account),
 db.prepare("SELECT enabled,recovery FROM members WHERE id=?").bind(account)
 ]:[
 db.prepare("SELECT * FROM notification_events "+(unread?"WHERE read_at IS NULL ":"")+"ORDER BY at DESC,id DESC LIMIT 100"),
 db.prepare("SELECT COUNT(*) AS n FROM notification_events WHERE read_at IS NULL"),
 db.prepare("SELECT enabled,recovery FROM notification_settings WHERE id=1")
 ]);
 return c.json({events:events.results,unread:(count.results[0] as {n?:number}|undefined)?.n??0,settings:settings.results[0]});
});
notifications.post("/notifications/read-all",async c=>{
 if(c.get("account")!=="owner")await c.env.DB.prepare("UPDATE member_events SET read_at=unixepoch() WHERE account=? AND read_at IS NULL").bind(c.get("account")).run();
 else await c.env.DB.prepare("UPDATE notification_events SET read_at=unixepoch() WHERE read_at IS NULL").run();
 return c.json({ok:true});
});
notifications.post("/notifications/:id/read",async c=>{
 const id=Number(c.req.param("id"));
 if(!Number.isSafeInteger(id)||id<1)return c.json({error:"Invalid notification"},400);
 const r=c.get("account")!=="owner"?await c.env.DB.prepare("UPDATE member_events SET read_at=COALESCE(read_at,unixepoch()) WHERE id=? AND account=?").bind(id,c.get("account")).run():await c.env.DB.prepare("UPDATE notification_events SET read_at=COALESCE(read_at,unixepoch()) WHERE id=?").bind(id).run();
 return r.meta.changes?c.json({ok:true}):c.json({error:"Notification missing"},404);
});
notifications.put("/notification-settings",async c=>{
 const d=await c.req.json();
 if(typeof d?.enabled!=="boolean"||typeof d?.recovery!=="boolean")return c.json({error:"Invalid preferences"},400);
 await c.env.DB.batch([
 c.get("account")!=="owner"?c.env.DB.prepare("UPDATE members SET enabled=?,recovery=? WHERE id=?").bind(+d.enabled,+d.recovery,c.get("account")):c.env.DB.prepare("UPDATE notification_settings SET enabled=?,recovery=? WHERE id=1").bind(+d.enabled,+d.recovery),
 c.env.DB.prepare("INSERT INTO audit(at,action,target) VALUES(unixepoch(),'notification_settings',?)").bind(c.get('account'))
 ]);
 return c.json({ok:true});
});
