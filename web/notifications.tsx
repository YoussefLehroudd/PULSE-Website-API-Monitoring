import { useEffect, useRef, useState } from "react";
import { Bell, CheckCheck, Save, Check, CheckCircle2, AlertCircle, RefreshCw, Settings2, X } from "lucide-react";
import { ChannelSettings } from "./channel-settings";
import { api } from "./api";

type Notice = { id:number; incident:number; monitor:string; monitor_name:string; kind:"opened"|"resolved"; at:number; read_at:number|null };
type Preferences = {enabled:number; recovery:number};
type Inbox = {events:Notice[]; unread:number; settings:Preferences};
export function useInbox(active:boolean, revision:unknown) {
 const [inbox,setInbox]=useState<Inbox|null>(null);
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const request=useRef(0);
 async function refresh(){
  const ticket=++request.current;
  try {const next=await api<Inbox>("notifications");if(ticket===request.current){setInbox(next);setError("");}}
  catch(e){if(ticket===request.current)setError((e as Error).message);}
 }
 useEffect(()=>{if(active)void refresh();else {request.current++;setInbox(null);setError("");}
 return ()=>{request.current++;};},[active,revision]);
 async function change(path:string,method="POST",body?:unknown){
  setBusy(true);setError("");
  try{await api(path,method,body??{});await refresh();}
  catch(e){setError((e as Error).message);}
  finally{setBusy(false);}
 }
 return {inbox,error,busy,refresh,change};
}
type InboxState=ReturnType<typeof useInbox>;
function NoticeRow({n,state,close}:{n:Notice;state:InboxState;close?:()=>void}){
 const restored=n.kind==="resolved";
 return <div className={"noticeRow "+(!n.read_at?"noticeUnread":"")}>
 <div className={"noticeIcon "+(restored?"online":"down")}>{restored?<CheckCircle2 size={19}/>:<AlertCircle size={19}/>}</div>
 <div className="grow"><b>{n.monitor_name}</b><small>{restored?"Service recovered":"Confirmed incident"} · {new Date(n.at*1000).toLocaleString()}</small>
 <a href="#Incidents" onClick={()=>{if(!n.read_at)void state.change("notifications/"+n.id+"/read");close?.();}}>View incident history</a></div>
 {!n.read_at&&<button disabled={state.busy} aria-label={"Mark "+n.monitor_name+" notification as read"} title="Mark as read" onClick={()=>void state.change("notifications/"+n.id+"/read")}><Check size={15}/></button>}
 </div>;
}
export function NotificationBell({state}:{state:InboxState}){
 const [open,setOpen]=useState(false);
 const ref=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!open)return;const click=(e:PointerEvent)=>{if(!ref.current?.contains(e.target as Node))setOpen(false);};const key=(e:KeyboardEvent)=>{if(e.key==="Escape")setOpen(false);};document.addEventListener("pointerdown",click);document.addEventListener("keydown",key);return()=>{document.removeEventListener("pointerdown",click);document.removeEventListener("keydown",key);};},[open]);
 return <div className="noticeAnchor" ref={ref}><button className="noticeBell" aria-label="Open notification inbox" aria-expanded={open} onClick={()=>{setOpen(!open);if(!open)void state.refresh();}}><Bell size={18}/>{!!state.inbox?.unread&&<span className="noticeCount">{Math.min(99,state.inbox.unread)}{state.inbox.unread>99?"+":""}</span>}</button>
 {open&&<section className="noticePopover" aria-label="Recent notifications"><header><h2>Notifications</h2><button aria-label="Close notifications" onClick={()=>setOpen(false)}><X size={15}/></button></header>
 {state.error&&<p role="alert">{state.error}</p>}
 {state.inbox?.events.length?state.inbox.events.slice(0,5).map(n=><NoticeRow key={n.id} n={n} state={state} close={()=>setOpen(false)}/>):<div className="empty"><Bell size={22}/>{state.inbox?"You're all caught up":"Loading notifications…"}</div>}
 <footer><a href="#Notifications" onClick={()=>setOpen(false)}>View all notifications</a><button disabled={!state.inbox?.unread||state.busy} onClick={()=>void state.change("notifications/read-all")}>Read all</button></footer></section>}
 </div>;
}
export function NotificationCenter({state}:{state:InboxState}){
 const [filter,setFilter]=useState("all"),[query,setQuery]=useState("");
 const rows=(state.inbox?.events??[]).filter(n=>(filter==="all"||(filter==="unread"?!n.read_at:n.kind===filter))&&n.monitor_name.toLowerCase().includes(query.toLowerCase()));
 return <><div className="noticeSummary"><article><small>Unread</small><strong>{state.inbox?.unread??"—"}</strong></article><article><small>Recent alerts</small><strong>{state.inbox?.events.length??"—"}</strong></article><article><small>In-app alerts</small><strong>{state.inbox?state.inbox.settings.enabled?"Active":"Disabled":"—"}</strong></article></div>
 <section className="panel"><header><h2><Bell size={16}/> Alert history</h2><div className="filters"><input aria-label="Search notifications" placeholder="Find service" value={query} onChange={e=>setQuery(e.target.value)}/><select aria-label="Notification filter" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All alerts</option><option value="unread">Unread</option><option value="opened">Incidents</option><option value="resolved">Recoveries</option></select><button aria-label="Refresh notifications" onClick={()=>void state.refresh()}><RefreshCw size={14}/></button><button disabled={state.busy||!state.inbox?.unread} onClick={()=>void state.change("notifications/read-all")}><CheckCheck size={16}/> Mark all as read</button></div></header>
 {state.error&&<p role="alert">{state.error}</p>}
 {rows.length?rows.map(n=><NoticeRow key={n.id} n={n} state={state}/>):<div className="empty"><Bell size={25}/>{state.inbox?"No notifications in this view":"Loading notifications…"}</div>}
 <div className="noticeFoot"><small>Latest 100 alerts · retained for 90 days</small><a href="#Alert Settings">Alert settings</a></div></section></>;
}
export function AlertSettings({state,owner}:{state:InboxState;owner:boolean}){
 const settings=state.inbox?.settings;
 const [enabled,setEnabled]=useState(true),[recovery,setRecovery]=useState(true);
 useEffect(()=>{if(settings){setEnabled(!!settings.enabled);setRecovery(!!settings.recovery);}},[settings?.enabled,settings?.recovery]);
 return <><section className="panel"><header><h2><Settings2 size={17}/> Notification preferences</h2><span className={"badge "+(settings?.enabled?"online":"paused")}>{settings?settings.enabled?"Enabled":"Disabled":"Loading"}</span></header>
 <form className="noticeSettings" onSubmit={e=>{e.preventDefault();void state.change("notification-settings","PUT",{enabled,recovery});}}>
 <label className="noticeToggle"><div><b>Incident alerts</b><small>Record alerts for newly confirmed service outages.</small></div><input type="checkbox" role="switch" aria-label="Incident alerts" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/></label>
 <label className="noticeToggle"><div><b>Recovery alerts</b><small>Notify when a confirmed incident resolves.</small></div><input type="checkbox" role="switch" aria-label="Recovery alerts" checked={recovery} disabled={!enabled} onChange={e=>setRecovery(e.target.checked)}/></label>
 {state.error&&<p role="alert">{state.error}</p>}
 <button className="primary" disabled={!settings||state.busy||(enabled===!!settings.enabled&&recovery===!!settings.recovery)}><Save size={16}/> Save preferences</button></form></section>{owner&&<ChannelSettings/>}</>;
}
