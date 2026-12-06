import { useEffect,useRef,useState } from "react";
import type { Identity,LiveService,OwnerSnapshot,SessionSummary } from "../../domain/live/contracts";
import { TextInput, Button,Field,Status } from "../../ui";
import { LivePanel } from "../../ui/live/LivePrimitives";
import { CreateLiveSession,RestoreLiveSession } from "./SessionSetup";

export function DirectorEntry({service,identity,onIdentity,onSession,onJoin,onActivity}:{service:LiveService;identity:Identity|null;onIdentity:(identity:Identity|null)=>void;onSession:(sessionId:string)=>void;onJoin:()=>void;onActivity?:(busy:boolean)=>void}){
 const [email,setEmail]=useState(""),[password,setPassword]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 const [sessions,setSessions]=useState<SessionSummary[]|null>(null),[retry,setRetry]=useState(0);
 const [childBusy,setChildBusy]=useState(false);
 const locked=busy||childBusy;
 useEffect(()=>{onActivity?.(locked);return()=>onActivity?.(false);},[locked,onActivity]);
 const [view,setView]=useState<"sessions"|"create"|"restore">("sessions");
 const active=useRef(false);
 useEffect(()=>{
  let alive=true;setSessions(null);
  if(identity&&!identity.anonymous)void service.list().then(rows=>{if(alive)setSessions(rows);}).catch(()=>{if(alive)setError("Unable to load sessions.");});
  return()=>{alive=false;};
 },[service,identity?.uid,identity?.anonymous,retry]);
 async function signIn(){
  if(active.current)return;active.current=true;setBusy(true);setError(null);
  try{const user=await service.signIn(email.trim(),password);setPassword("");onIdentity(user);}
  catch{setError("Sign-in failed. Check your credentials and the configured service.");}
  finally{active.current=false;setBusy(false);}
 }
 async function signOut(){
  if(active.current)return;active.current=true;setBusy(true);setError(null);
  try{await service.signOut();setSessions(null);onIdentity(null);setView("sessions");}
  catch{setError("Sign-out could not be confirmed.");}
  finally{active.current=false;setBusy(false);}
 }
 const created=(snapshot:OwnerSnapshot)=>onSession(snapshot.id);
 return <div className="sc-d-shell">
  <div className="sc-d-heading"><div><h1>Live sessions</h1><p className="sc-meta">Online collaboration · local preparation remains separate</p></div><div className="sc-actions">{identity&&<Button disabled={locked} onClick={()=>void signOut()}>Sign out</Button>}<Button icon="person" disabled={locked} onClick={onJoin}>Join a session</Button></div></div>
  {error&&<Status tone="error">{error}</Status>}
  {!identity?<div className="sc-d-join"><LivePanel title="Director sign-in"><div className="sc-d-form">
   <Field label="Email"><TextInput type="email" autoComplete="username" value={email} maxLength={254} disabled={busy} onChange={e=>setEmail(e.currentTarget.value)}/></Field>
   <Field label="Password"><TextInput type="password" autoComplete="current-password" value={password} maxLength={1024} disabled={busy} onChange={e=>setPassword(e.currentTarget.value)} onKeyDown={e=>{if(e.key==="Enter"&&email.trim()&&password&&!busy)void signIn();}}/></Field>
   <Button variant="primary" disabled={busy||!email.trim()||!password} onClick={()=>void signIn()}>{busy?"Signing in…":"Sign in"}</Button>
   <p className="sc-meta">Use a provisioned Director account. Guests do not need an owner account.</p>
  </div></LivePanel></div>:identity.anonymous?<LivePanel title="Guest device"><p className="sc-meta">Continue pairing with your retained guest identity.</p><Button variant="primary" onClick={onJoin}>Join or resume pairing</Button></LivePanel>:<>
  <nav className="sc-d-director-tabs" aria-label="Live session actions"><Button disabled={locked} aria-current={view==="sessions"?"page":undefined} onClick={()=>setView("sessions")}>Sessions</Button><Button disabled={locked} icon="plus" aria-current={view==="create"?"page":undefined} onClick={()=>setView("create")}>New session</Button><Button disabled={locked} icon="upload" aria-current={view==="restore"?"page":undefined} onClick={()=>setView("restore")}>Restore</Button></nav>
  {view==="sessions"?<LivePanel title="Your sessions" action={<Button icon="reset" onClick={()=>{setError(null);setRetry(v=>v+1);}}>Refresh</Button>}>{sessions===null?(error?<Status tone="error">Session list unavailable. Refresh to retry.</Status>:<Status>Loading sessions…</Status>):sessions.length?<ul className="sc-d-member-list">{sessions.map(session=><li className="sc-d-member" key={session.id}><div className="sc-d-member-top"><div className="sc-d-member-copy"><strong>{session.title}</strong><span className="sc-meta">{session.status} · expires {new Date(session.expiresAt).toLocaleString()}</span></div><Button onClick={()=>onSession(session.id)}>Open session</Button></div></li>)}</ul>:<div className="sc-d-stack"><p className="sc-meta">No live sessions.</p><Button variant="primary" icon="plus" onClick={()=>setView("create")}>Create session</Button></div>}</LivePanel>:view==="create"?<CreateLiveSession service={service} onCreated={created} onActivity={setChildBusy}/>:<RestoreLiveSession service={service} onCreated={created} onActivity={setChildBusy}/>}
  </>}
 </div>;
}
