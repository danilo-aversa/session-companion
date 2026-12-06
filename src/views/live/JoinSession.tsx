import { useEffect,useRef,useState } from "react";
import type { GuestCapability,Identity,LiveService,PairRequest } from "../../domain/live/contracts";
import { TextInput, Button,ChoiceField,Field,Status } from "../../ui";
import { LivePanel,PairingStatus } from "../../ui/live/LivePrimitives";

export interface JoinPrefill {secret:string;capability:GuestCapability}
const pairKey=(uid:string)=>"sc-live-pair-v1:"+uid;
const pairRoleKey=(uid:string)=>pairKey(uid)+":role";
function savedRole(uid:string):GuestCapability{try{const role=localStorage.getItem(pairRoleKey(uid));return role==="reader"||role==="projection"?role:"player";}catch{return "player";}}
const roles=[{value:"reader",label:"Reader · trusted DM device"},{value:"projection",label:"Projection"},{value:"player",label:"Player"}] as const;
function savedPair(uid:string){try{return localStorage.getItem(pairKey(uid));}catch{return null;}}
function remember(uid:string,id:string|null,role?:GuestCapability){try{if(id){localStorage.setItem(pairKey(uid),id);if(role)localStorage.setItem(pairRoleKey(uid),role);}else{localStorage.removeItem(pairKey(uid));localStorage.removeItem(pairRoleKey(uid));}}catch{/* Auth still revalidates the request. */}}
export function JoinSession({service,identity,prefill,onPaired,onIdentity,onActivity}:{service:LiveService;identity:Identity|null;prefill:JoinPrefill|null;onPaired:(sessionId:string,role:GuestCapability)=>void;onIdentity:(identity:Identity)=>void;onActivity?:(busy:boolean)=>void}){
 const [secret,setSecret]=useState(prefill?.secret??""),[capability,setCapability]=useState<GuestCapability>(prefill?.capability??(identity?savedRole(identity.uid):"player")),[name,setName]=useState(""),[request,setRequest]=useState<PairRequest|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[offline,setOffline]=useState(false);
 const [resume,setResume]=useState(()=>identity?.anonymous&&!prefill?savedPair(identity.uid):null);
 const [retry,setRetry]=useState(0);
 useEffect(()=>{onActivity?.(busy);return()=>onActivity?.(false);},[busy,onActivity]);
 const life=useRef(0),active=useRef(false);
 useEffect(()=>{const token=++life.current;return()=>{if(life.current===token)life.current++;};},[service]);
 useEffect(()=>{
  if(!identity?.anonymous)return;
  if(!resume&&!request)return;
  let alive=true,timer:number|undefined;
  const memberId=request?.memberId??resume!;
  const poll=async()=>{
   try{
    const next=await service.pairing(memberId);
    if(!alive)return;
    setOffline(false);
    if(!next){remember(identity.uid,null);setResume(null);setRequest(null);setError("Pairing unavailable. Ask for a new invitation.");return;}
    setRequest(old=>old?.status===next.status&&old.memberId===next.memberId?old:next);
    if(next.status==="approved"){onPaired(next.sessionId,capability);return;}
    if(next.status==="pending")timer=window.setTimeout(()=>void poll(),2000);
    else remember(identity.uid,null);
   }catch{if(alive){setOffline(true);timer=window.setTimeout(()=>void poll(),5000);}}
  };
  void poll();return()=>{alive=false;if(timer!==undefined)window.clearTimeout(timer);};
 },[service,identity?.uid,identity?.anonymous,resume,request?.memberId,retry,capability]);
 async function pair(){
  if(active.current||identity&&!identity.anonymous)return;
  active.current=true;const token=life.current;setBusy(true);setError(null);
  try{
   const guest=identity??await service.signInGuest();
   if(!guest.anonymous)throw Error("Guest identity required");
   if(life.current!==token)return;
   onIdentity(guest);
   const next=await service.pair(secret.trim().toLowerCase(),capability,name.trim());
   if(life.current!==token)return;
   setSecret("");setRequest(next);setResume(next.memberId);
   if(next.status==="approved"||next.status==="pending")remember(guest.uid,next.memberId,capability);
   if(next.status==="approved")onPaired(next.sessionId,capability);
  }catch{if(life.current===token)setError("Pairing could not be completed. Check the invitation and connection, or ask the Director for a new code.");}
  finally{active.current=false;if(life.current===token)setBusy(false);}
 }
 function restart(){if(identity)remember(identity.uid,null);setRequest(null);setResume(null);setSecret("");setError(null);setOffline(false);}
 if(identity&&!identity.anonymous)return <Status tone="error">This browser is signed in as Director. Use a separate browser profile or sign out before pairing a guest device.</Status>;
 const valid=/^([a-f0-9]{10}|[a-f0-9]{64})$/i.test(secret.trim())&&name.trim().length>0&&name.trim().length<=80&&!/[<>\x00-\x1f]/.test(name);
 return <div className="sc-d-join">
  {error&&<Status tone="error">{error}</Status>}
  {request||resume?<><PairingStatus state={offline?"offline":request?.status==="pending"?"pending":request?.status==="approved"?"connecting":request?.status==="denied"?"denied":request?.status==="revoked"?"revoked":request?.status==="expired"?"expired":"connecting"} onRetry={()=>setRetry(n=>n+1)}/><Button onClick={restart} disabled={busy}>Use another invitation</Button></>:
  <LivePanel title="Join a live session"><div className="sc-d-form">
   <Field label="Pairing code"><TextInput autoComplete="off" spellCheck={false} value={secret} maxLength={256} disabled={busy} onChange={event=>setSecret(event.currentTarget.value)}/></Field>
   <ChoiceField label="Device role" value={capability} disabled={busy} options={roles} onChange={value=>setCapability(value as GuestCapability)}/>
   <Field label="Device name"><TextInput autoComplete="off" value={name} maxLength={80} disabled={busy} onChange={event=>setName(event.currentTarget.value)}/></Field>
   <Button variant="primary" icon="check" disabled={busy||!valid} onClick={()=>void pair()}>{busy?"Requesting…":"Request pairing"}</Button>
   <p className="sc-meta">An invitation starts a request. The Director must approve this device before access is granted.</p>
  </div></LivePanel>}
 </div>;
}
