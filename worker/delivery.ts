import {ownerOnly} from "./accounts";
import { Hono } from "hono";
import { seal, unseal } from "./headers";
import { reserve, type Env } from "./engine";
export const delivery = new Hono<{Bindings:Env}>();
type Channel = "email" | "telegram";
type Job = {id:string;channel:Channel;revision:number;message:string;attempts:number;created:number;lease:string};
type Settings = {enabled:number;cipher:string|null;revision:number};
const valid = (s:string):s is Channel => s==="email" || s==="telegram";
const email = (s:unknown):s is string => typeof s==="string" && s.length<=254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s);
export const retryDelay = (attempt:number) => [60,300,900][attempt-1] ?? 900;
delivery.get("/notification-channels",ownerOnly,async c=>{
 const rows=await c.env.DB.prepare("SELECT channel,enabled,cipher IS NOT NULL AS configured FROM notification_channels ORDER BY channel").all();
 return c.json(rows.results);
});
delivery.put("/notification-channels/:channel",ownerOnly,async c=>{
 const channel=c.req.param("channel"), d=await c.req.json(), db=c.env.DB;
 if(!valid(channel)||typeof d?.enabled!=="boolean")return c.json({error:"Invalid channel settings"},400);
 const old=await db.prepare("SELECT * FROM notification_channels WHERE channel=?").bind(channel).first<Settings>();
 if(!old)return c.json({error:"Channel missing"},404);
 let cipher=old.cipher;
 if(d.clear===true){cipher=null;if(d.enabled)return c.json({error:"Disable channel before clearing credentials"},400);}
 else if(d.credentials!==undefined){
  const v=d.credentials;
  if(!v || typeof v.token!=="string" || !(channel==="email"?/^re_[A-Za-z0-9_-]{8,200}$/:/^\d{5,20}:[A-Za-z0-9_-]{20,100}$/).test(v.token) ||
   (channel==="email"? !email(v.from)||!email(v.to):typeof v.chat!=="string"||! /^-?\d{1,20}$/.test(v.chat)))return c.json({error:"Invalid credentials or destination"},400);
  if(!c.env.HEADER_KEY)return c.json({error:"Encryption unavailable"},503);
  cipher=await seal(channel==="email"?{token:v.token,from:v.from,to:v.to}:{token:v.token,chat:v.chat},c.env.HEADER_KEY,"notification",channel);
 }
 if(d.enabled&&!cipher)return c.json({error:"Configure credentials first"},400);
 const [changed]=await db.batch([db.prepare("UPDATE notification_channels SET enabled=?,cipher=?,revision=revision+1 WHERE channel=? AND revision=?").bind(+d.enabled,cipher,channel,old.revision),db.prepare("INSERT INTO audit(at,action,target) SELECT unixepoch(),'notification_channel_update',? WHERE changes()=1").bind(channel)]);
 if(!changed.meta.changes)return c.json({error:"Settings changed; refresh"},409);
 return c.json({ok:true});
});
delivery.get("/notification-deliveries",ownerOnly,async c=>c.json((await c.env.DB.prepare("SELECT id,event_id,channel,created,attempts,status,error,finished FROM notification_deliveries ORDER BY created DESC,id DESC LIMIT 100").all()).results));
delivery.post("/notification-channels/:channel/test",ownerOnly,async c=>{
 const channel=c.req.param("channel"),db=c.env.DB,at=Math.floor(Date.now()/1000);
 if(!valid(channel))return c.json({error:"Unknown channel"},400);
 const config=await db.prepare("SELECT enabled,cipher,revision FROM notification_channels WHERE channel=?").bind(channel).first<Settings>();
 if(!config?.enabled||!config.cipher)return c.json({error:"Enable and configure channel first"},409);
 const window=Math.floor(at/300);
 if(!await reserve(db,"notify-test:"+channel+":"+window,1,(window+1)*300))return c.json({error:"One test per channel per five minutes"},429);
 await db.prepare("INSERT INTO notification_deliveries(id,channel,revision,message,created,due) VALUES(?,?,?,?,?,?)").bind(crypto.randomUUID(),channel,config.revision,"PULSE test notification",at,at).run();
 return c.json({ok:true},202);
});
export async function sendDelivery(job:Job, credentials:Record<string,string>, request:typeof fetch=fetch){
 const mail=job.channel==="email";
 const url=mail?"https://api.resend.com/emails":"https://api.telegram.org/bot"+credentials.token+"/sendMessage";
 const headers:Record<string,string>={"Content-Type":"application/json"};
 if(mail){headers.Authorization="Bearer "+credentials.token;headers["Idempotency-Key"]="pulse-"+job.id;}
 const safeMessage = job.message.replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
 const html = `<div style="max-width:540px;margin:auto;padding:24px;font:16px/1.5 system-ui,sans-serif;color:#15221b"><strong style="color:#186544">PULSE</strong><hr><p>${safeMessage}</p></div>`;
 const response=await request(url,{method:"POST",headers,redirect:"manual",signal:AbortSignal.timeout(8000),body:JSON.stringify(mail?{from:credentials.from,to:[credentials.to],subject:"PULSE monitoring alert",text:job.message,html}:{chat_id:credentials.chat,text:job.message})});
 const status=response.status;
 let ok=response.ok;
 if(!mail&&ok){const data=await response.json() as {ok?:boolean};ok=data.ok===true;}
 else await response.body?.cancel();
 return {ok,retry:status===429||(mail&&status>=500),error:ok?null:"Provider HTTP "+status};
}
export async function processDeliveries(env:Env){
 const db=env.DB,at=Math.floor(Date.now()/1000);
 // Never replay ambiguous Telegram sends after a worker crash.
 await db.prepare("UPDATE notification_deliveries SET status='failed',finished=?,error='Delivery outcome unknown',lease=NULL WHERE id IN (SELECT id FROM notification_deliveries WHERE status='sending' AND due<=? AND (channel='telegram' OR attempts>=4) LIMIT 10)").bind(at,at).run();
 const ids=await db.prepare("SELECT id FROM notification_deliveries WHERE (status='pending' OR (status='sending' AND channel='email')) AND due<=? AND attempts<4 ORDER BY due LIMIT 2").bind(at).all<{id:string}>();
 for(const {id} of ids.results){
  const lease=crypto.randomUUID();
  const job=await db.prepare("UPDATE notification_deliveries SET status='sending',lease=?,due=?,attempts=attempts+1 WHERE id=? AND (status='pending' OR (status='sending' AND channel='email')) AND due<=? AND attempts<4 RETURNING *").bind(lease,at+120,id,at).first<Job>();
  if(!job)continue;
  const config=await db.prepare("SELECT enabled,cipher,revision FROM notification_channels WHERE channel=?").bind(job.channel).first<Settings>();
  let status="failed",error:string|null=null,due=at;
  if(!config?.enabled||!config.cipher||config.revision!==job.revision){status="cancelled";error="Channel settings changed";}
  else if(at-job.created>3600){error="Delivery expired";}
  else if(!env.HEADER_KEY){error="Encryption unavailable";}
  else {
   const day=Math.floor(at/86400)*86400;
   if(!await reserve(db,"notify:"+job.channel+":"+day,50,day+86400)){error="Daily delivery limit reached";}
   else {
    let credentials:Record<string,string>|undefined;
    try{credentials=await unseal(config.cipher,env.HEADER_KEY,"notification",job.channel);}catch{error="Credential decryption failed";}
    if(credentials)try{
     const result=await sendDelivery(job,credentials);
     error=result.error;
     if(result.ok)status="sent";
     else if(result.retry&&job.attempts<4){status="pending";due=at+retryDelay(job.attempts);}
    }catch{error="Delivery outcome unknown";if(job.channel==="email"&&job.attempts<4){status="pending";due=at+retryDelay(job.attempts);}}
   }
  }
  await db.prepare("UPDATE notification_deliveries SET status=?,error=?,due=?,finished=?,lease=NULL WHERE id=? AND lease=?").bind(status,error,due,status==="pending"?null:at,id,lease).run();
 }
 if(Math.floor(at/60)%10===0)await db.prepare("DELETE FROM notification_deliveries WHERE id IN (SELECT id FROM notification_deliveries WHERE finished<? LIMIT 48)").bind(at-90*86400).run();
}
