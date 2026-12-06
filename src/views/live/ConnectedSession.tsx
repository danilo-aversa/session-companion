import type {DetailRequest,DetailPage} from "../../domain/character/detail-read";
import {useDMOwnerVisibility,useDMNavigationLock} from "../../app/dm-navigation";
import { useEffect,useRef,useState } from "react";
import type { CommandResult,ConnectionState as ServiceState,LiveAction,LiveConnection,LiveService,LiveSnapshot,Invite } from "../../domain/live/contracts";
import { Button,ConfirmDialog,Status,type Theme } from "../../ui";
import { LiveShell,PairingStatus,type ConnectionState } from "../../ui/live/LivePrimitives";
import { Director } from "./Director";
import type {MarkPublication} from "../../ui/map/annotations";
import type {ProjectionHandout} from "../../app/projection-channel";
import {LocalMapProjection} from "./LocalMapProjection";
import { SharedCharacterSheet } from "./SharedCharacterSheet";
import type {LanGuest} from "../../data/lan-service";
import {ChooseTableCharacter} from "./TableJoin";
import { RemoteReader } from "./RemoteReader";
import { RemoteProjection } from "./RemoteProjection";
import { RemoteGuestDisclosure } from "../session-tools/RemoteTools";
import { LiveCommandNotSent, sameCommandPreimage,liveNetworkAvailable } from "../../data/live-connection";
import { confirmedOnline,visibleSnapshot,confirmedReceipt } from "./session-ui-state";
import {VITAL_QUEUE_LIMIT,canPreviewSheetAction,planVitalEdit,matchesVitalEdit,optimisticVitals,replayVitalEdits,type VitalEdit} from "./optimistic-vitals";

const initialState:ServiceState={status:"connecting",snapshot:null,pending:null};
const hintKey=(id:string)=>"sc-live-role-hint:"+id;
export function rememberRoleHint(id:string,role:string){try{sessionStorage.setItem(hintKey(id),role);}catch{/* Presentation hint only. */}}
export function projectionHint(id:string){try{return sessionStorage.getItem(hintKey(id))==="projection";}catch{return false;}}
const connectionLabel=(state:ServiceState,conflict:boolean):ConnectionState=>state.status==="denied"?"revoked":state.status==="stale"?"offline":state.status==="connecting"?"connecting":conflict?"conflict":"online";
const resultMessage=(result:CommandResult)=>result.kind==="conflict"?"The shared state changed. The confirmed snapshot has been refreshed; review before trying again.":result.kind==="denied"?"This action is no longer authorized.":result.kind==="invalid"?"The service rejected this action.":result.kind==="rate-limited"?"Too many requests. Wait before trying again.":"";
export interface ConnectedSessionProps{
 service:LiveService;sessionId:string;createConnection:(service:LiveService,sessionId:string)=>LiveConnection;
 theme:Theme;guest?:LanGuest;exitError?:string|null;exitPending?:boolean;onExit:()=>void;inviteLink:(invite:Invite)=>string;
 qrMatrix?:(link:string)=>Promise<readonly (readonly boolean[])[]>;
}
export function ConnectedSession({service,sessionId,createConnection,theme,guest,exitError,exitPending,onExit,inviteLink,qrMatrix}:ConnectedSessionProps){
 // The data-layer host owns the only local-authority marker; LAN guests do not.
 const localAuthority=service.localAuthority===true;
 const [projectionTarget,setProjectionTarget]=useState<HTMLDivElement|null>(null);
 const [qrProjection,setQrProjection]=useState(false);
 const [publicMarks,setPublicMarks]=useState<MarkPublication|null>(null),[handout,setHandout]=useState<ProjectionHandout|null>(null);
 useEffect(()=>{setQrProjection(false);setPublicMarks(null);setHandout(null)},[sessionId]);
 const [state,setState]=useState<ServiceState>(initialState),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null),[conflict,setConflict]=useState(false);
 const [projection,setProjection]=useState(()=>!localAuthority&&projectionHint(sessionId)),[network,setNetwork]=useState(()=>navigator.onLine);
 const [fresh,setFresh]=useState(false),[toolsOperation,setToolsOperation]=useState<"idle"|"busy"|"unknown">("idle"),[confirmExit,setConfirmExit]=useState(false);
 const binding=useRef<{service:LiveService;sessionId:string}|null>(null);
 const connection=useRef<LiveConnection|null>(null),active=useRef(false),life=useRef(0),foreground=useRef(true);
 const vitalQueue=useRef<VitalEdit[]>([]),drainingVitals=useRef(false),[vitalEdits,setVitalEdits]=useState<VitalEdit[]>([]);
 function publishVitals(next:VitalEdit[]){vitalQueue.current=next;setVitalEdits(next);}

 useEffect(()=>{
  let live=true;const token=++life.current;active.current=false;drainingVitals.current=false;publishVitals([]);setBusy(false);setConflict(false);setError(null);setNotice(null);setState(initialState);setProjection(!localAuthority&&(guest?.capability==="projection"||projectionHint(sessionId)));setFresh(false);setToolsOperation("idle");setConfirmExit(false);foreground.current=document.visibilityState!=="hidden";
  const c=createConnection(service,sessionId);connection.current=c;binding.current={service,sessionId};
  const unsubscribe=c.subscribe(next=>{
   if(!live||life.current!==token)return;
   setState(next);
   if(next.status==="confirmed"&&next.snapshot){rememberRoleHint(sessionId,next.snapshot.capability);setProjection(next.snapshot.capability==="projection");setFresh(foreground.current&&liveNetworkAvailable(service));}
   else setFresh(false);
  });
  setState(c.getState());c.start();
  const off=()=>{setNetwork(false);setFresh(false);if(liveNetworkAvailable(service))void c.refresh().catch(()=>{});};
  const on=()=>{foreground.current=document.visibilityState!=="hidden";setNetwork(navigator.onLine);setFresh(false);void c.refresh().catch(()=>{});};
  const pagehide=()=>{foreground.current=false;setFresh(false);};
  const visibility=()=>{foreground.current=document.visibilityState!=="hidden";if(!foreground.current)setFresh(false);else on();};
  window.addEventListener("offline",off);window.addEventListener("online",on);window.addEventListener("pagehide",pagehide);window.addEventListener("pageshow",on);document.addEventListener("visibilitychange",visibility);
  return()=>{live=false;life.current++;unsubscribe();c.close();connection.current=null;binding.current=null;window.removeEventListener("offline",off);window.removeEventListener("online",on);window.removeEventListener("pagehide",pagehide);window.removeEventListener("pageshow",on);document.removeEventListener("visibilitychange",visibility);};
 },[service,sessionId,createConnection,localAuthority,guest?.capability]);
 const bound=binding.current?.service===service&&binding.current.sessionId===sessionId;
 const roleMatches=!guest||!state.snapshot||state.snapshot.capability===guest.capability;
 const online=bound&&roleMatches&&confirmedOnline(state,liveNetworkAvailable(service),fresh);
 const locked=!online||busy||!!state.pending||!!state.recoveryBlocked||conflict||vitalEdits.length>0;
 const vitalsLocked=!online||conflict||!!state.recoveryBlocked||vitalEdits.length>=VITAL_QUEUE_LIMIT||(!drainingVitals.current&&(busy||!!state.pending));
 // Only the in-flight exact request is durably retained by the connection.
 // Warn before a normal desktop reload/navigation could discard unsent edits.
 useEffect(()=>{if(!vitalEdits.length)return;const warn=(e:BeforeUnloadEvent)=>{if(vitalQueue.current.length>0){e.preventDefault();e.returnValue="";}};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[vitalEdits.length]);
 async function refresh(){const c=connection.current,token=life.current;if(!c)return;setNotice(null);try{await c.refresh();if(life.current!==token)return;if(c.getState().status==="confirmed"){setConflict(false);setError(c.getState().pending?"An outstanding request still needs its exact receipt. Retry the same request.":null);}else setError("Unable to refresh the confirmed session.");}catch{if(life.current===token)setError("Unable to refresh the confirmed session.");}}
 async function command(action?:LiveAction,rendered?:LiveSnapshot):Promise<boolean>{
  const c=connection.current;
  if(active.current||(!rendered&&vitalQueue.current.length>0))return false;
  if(!c||!online||!foreground.current||!liveNetworkAvailable(service)){setError("Command not sent. Reconnect and refresh the confirmed session.");return false;}
  if(action&&(conflict||c.getState().pending)){setError(c.getState().pending?"Resolve the outstanding request before changing the session.":"Refresh and review the confirmed state before trying again.");return false;}
  if(action&&(c.getState().status!=="confirmed"||!sameCommandPreimage(rendered??state.snapshot,c.getState().snapshot,action))){setConflict(true);setError("A newer snapshot arrived. Refresh and review before changing a value.");return false;}
  active.current=true;const token=life.current;setBusy(true);setError(null);setNotice(null);
  try{
   const result=action?await c.send(action,rendered??state.snapshot??undefined):await c.retry();
   if(life.current!==token)return false;
   if(result.kind==="applied"||result.kind==="duplicate"){
    // send/retry already refresh through the exact receipt version.
    if(!confirmedReceipt(result,c.getState(),sessionId))await c.refresh();
    if(life.current!==token)return false;
    const confirmed=c.getState();
    if(confirmedReceipt(result,confirmed,sessionId)){setNotice("Change confirmed.");return true;}
    setError("Receipt received; waiting for a confirmed snapshot.");return false;
   }
   setError(resultMessage(result));
   if(result.kind==="conflict")setConflict(true);
   return false;
  }catch(e){if(life.current===token){const latest=c.getState();if(e instanceof LiveCommandNotSent){setConflict(true);setError(e.message+". Refresh and review the current state before trying again.");}else if(latest.pending)setError("Result unknown. Reconnect and verify before retrying the same request.");else if(latest.status==="denied")setError("This action is no longer authorized.");else{setConflict(true);setError("Command not confirmed; no pending request remains. Refresh and review the current state before trying again.");}}return false;}
  finally{if(life.current===token){active.current=false;setBusy(false);}}
 }
 async function drainVitals(c:LiveConnection,token:number){
  if(drainingVitals.current)return;drainingVitals.current=true;
  const cancel=(reason:string)=>{const count=vitalQueue.current.length,retained=!!c.getState().pending;publishVitals([]);setError(previous=>(previous?previous+" ":"")+reason+" "+count+" local preview"+(count===1?"":"s")+" cleared. "+(retained?"The exact in-flight request is still retained; resolve its receipt before editing. Unsent changes were discarded.":"Check the confirmed sheet before repeating any action."));};
  try{
   while(life.current===token&&connection.current===c&&vitalQueue.current.length){
    const edit=vitalQueue.current[0]!,before=c.getState();
    if(before.status!=="confirmed"||before.pending||!before.snapshot||!foreground.current||!liveNetworkAvailable(service)||!matchesVitalEdit(before.snapshot,edit)){
     cancel("Synchronization stopped because the confirmed value or connection changed.");return;
    }
    const ok=await command(edit.action,before.snapshot);
    if(life.current!==token||connection.current!==c)return;
    if(!ok){cancel("Synchronization stopped before confirmation.");return;}
    if(!matchesVitalEdit(c.getState().snapshot,edit,"after")){
     cancel("The authority returned a different value.");return;
    }
    publishVitals(vitalQueue.current.slice(1));
   }
  }finally{if(life.current===token&&connection.current===c){drainingVitals.current=false;}}
 }
 async function enqueueVital(action:LiveAction):Promise<boolean>{
  const c=connection.current;
  if(!c||!online||conflict||!foreground.current||!liveNetworkAvailable(service)||c.getState().recoveryBlocked||vitalQueue.current.length>=VITAL_QUEUE_LIMIT||!drainingVitals.current&&(active.current||c.getState().pending)){setError("Change not queued. Resolve synchronization or reconnect and review the current sheet.");return false;}
  const confirmed=c.getState();
  if(confirmed.status!=="confirmed")return false;
  const rendered=replayVitalEdits(state.snapshot,vitalEdits),actual=replayVitalEdits(confirmed.snapshot,vitalQueue.current);
  const edit=planVitalEdit(rendered.snapshot,action);
  if(!rendered.complete||!actual.complete||!edit||!matchesVitalEdit(actual.snapshot,edit)){
   setError("Change not queued: the value changed or the operation requires review. Check the current sheet.");return false;
  }
  publishVitals([...vitalQueue.current,edit]);
  if(!drainingVitals.current)void drainVitals(c,life.current);
  // Accepted locally, not a command receipt. Only the background drain may
  // report authoritative success or release the next queued write.
  return true;
 }
 // Player commands use the same presentation queue for deterministic edits;
 // unsupported legacy or non-sheet actions keep the confirmed-only path.
 function sendPlayerAction(action:LiveAction):Promise<boolean>{
  const current=state.snapshot;
  return current?.capability==="player"&&current.character&&canPreviewSheetAction(action,!!current.character.canonical)?enqueueVital(action):command(action);
 }
 const snapshot=bound&&roleMatches?visibleSnapshot(state):null;
 const playerDisplay=online?optimisticVitals(snapshot,vitalEdits):snapshot;
 const unresolved=!!state.pending||vitalEdits.length>0||(snapshot?.capability==="owner"&&toolsOperation==="unknown");
 async function loadCharacterDetail(slotId:string,request:DetailRequest):Promise<DetailPage>{
  const c=connection.current,token=life.current;
  const allowed=()=>{const s=c?.getState();if(!s||s.status!=="confirmed"||!foreground.current||!liveNetworkAvailable(service))return false;const v=s.snapshot;return v?.capability==="owner"?v.characters.some(x=>x.id===slotId&&x.canonical===true):v?.capability==="player"&&v.character?.id===slotId&&v.character.canonical===true;};
  if(!online||!allowed()||!service.readCharacterDetail)throw Error("Reference unavailable");
  const page=await service.readCharacterDetail(sessionId,slotId,request);
  if(life.current!==token||connection.current!==c||!allowed())throw Error("Reference authorization changed");return page;
 }
 const exitBusy=busy||vitalEdits.length>0||!!exitPending||(snapshot?.capability==="owner"&&toolsOperation==="busy");
 const dm=snapshot?.capability==="owner";
 useDMOwnerVisibility(sessionId,dm);useDMNavigationLock(dm&&(exitBusy||unresolved));
 function leave(){if(exitBusy)return;if(unresolved)setConfirmExit(true);else onExit();}
 if(projection||snapshot?.capability==="projection")return <RemoteProjection dto={snapshot?.capability==="projection"?snapshot.projection:null} confirmed={online} localNetwork={service.transport==="lan"&&!service.cloudRelay} recovery={!online&&state.status==="stale"?<button type="button" className="sc-projection-retry" onClick={()=>void refresh()}>Reconnect projection</button>:undefined} disclosure={online&&snapshot?.capability==="projection"&&!snapshot.projection.blackout?<RemoteGuestDisclosure service={service} sessionId={sessionId} retryImages={false}/>:null}/>;
 const role=snapshot?.capability==="owner"?"Director":snapshot?.capability==="reader"?"Reader":snapshot?.capability==="player"?"Player":"Live session";
 const status=online?connectionLabel(state,conflict):state.status==="denied"?"revoked":state.status==="connecting"?"connecting":"offline";
 const sessionAlerts=<>
   {error&&<Status tone="error"><p>{error}</p>{conflict&&<Button onClick={()=>void refresh()}>Refresh confirmed state</Button>}</Status>}
   {exitError&&<Status tone="error">{exitError}</Status>}{notice&&<p role="status" className="sc-visually-hidden">{notice}</p>}
   {busy&&<p role="status" className="sc-visually-hidden">Confirming change…</p>}
   {state.recoveryBlocked&&<Status tone="error">Device request recovery blocked. Keep this tab and ask the Master to verify the last change before retrying.</Status>}
   {state.pending&&!busy&&<Status><p>Unconfirmed request. No new changes until its receipt is resolved.</p><Button disabled={!online||busy} onClick={()=>void command()}>Retry same request</Button></Status>}
   {!online&&snapshot&&<Status><p>Last confirmed snapshot · read only. {localAuthority?"Refresh the local authority before changing session data.":"Reconnect before changing session data."}</p><Button disabled={!liveNetworkAvailable(service)||busy} onClick={()=>void refresh()}>Reconnect / refresh session</Button></Status>}
 </>;
 return <LiveShell dm={dm} theme={theme} role={role} state={dm&&service.transport==="lan"&&!service.cloudRelay&&status==="online"?"local-host":status} onExit={leave} exitDisabled={exitBusy}>
  <div className="sc-d-shell">
   {!dm&&sessionAlerts}
   {localAuthority&&snapshot?.capability==="owner"&&<LocalMapProjection key={sessionId} sessionId={sessionId} showQR={qrProjection} marks={publicMarks} handout={handout} projection={snapshot.projection} confirmed={online&&snapshot.status==="active"} target={projectionTarget}/> }
   {!snapshot?<PairingStatus state={state.status==="denied"?"revoked":liveNetworkAvailable(service)&&state.status==="connecting"?"connecting":"offline"} onRetry={()=>void refresh()} onExit={leave}/>
   :snapshot.capability==="owner"?<Director service={service} sessionAlerts={sessionAlerts} onProjectionTarget={localAuthority?setProjectionTarget:undefined} onPublicMarks={localAuthority?setPublicMarks:undefined} onProjectHandout={localAuthority?setHandout:undefined} qrProjection={qrProjection} onQrProjection={localAuthority?setQrProjection:undefined} internetAvailable={network} snapshot={snapshot} disabled={locked} send={command} inviteLink={inviteLink} {...(qrMatrix?{qrMatrix}:{})} refresh={refresh} loadCharacterDetail={loadCharacterDetail} onToolsOperationState={setToolsOperation}/>
   :snapshot.capability==="reader"?<RemoteReader key={snapshot.adventure.digest} service={service} snapshot={snapshot} online={online}/>
   :snapshot.capability==="player"?snapshot.character?<SharedCharacterSheet key={sessionId+"/"+snapshot.character.id} characterId={snapshot.character.id} sheet={playerDisplay?.capability==="player"&&playerDisplay.character?.id===snapshot.character.id?playerDisplay.character.sheet:snapshot.character.sheet} disabled={locked} vitalsDisabled={vitalsLocked} pendingVitals={vitalEdits.length} sendVitals={sendPlayerAction} send={sendPlayerAction} {...(snapshot.character.canonical===true&&service.transport==="lan"?{sendSheetAction:sendPlayerAction,loadDetail:(request:DetailRequest)=>loadCharacterDetail(snapshot.character!.id,request)}:{})}/>:guest?<ChooseTableCharacter guest={guest} disabled={locked} version={snapshot.version} refresh={refresh}/>:<Status>Waiting for character assignment.</Status>:null}
   {online&&(snapshot?.capability==="reader"||snapshot?.capability==="player")&&<RemoteGuestDisclosure key={sessionId+":"+snapshot.capability} service={service} sessionId={sessionId}/>}
   {confirmExit&&<ConfirmDialog title="Leave with an unconfirmed request?" confirmLabel="Leave session" confirmDisabled={exitBusy} onCancel={()=>setConfirmExit(false)} onConfirm={onExit}><p>An unconfirmed request may already have reached the Master. Reopen the session and resolve the retained request or inspect the confirmed state before making another change. Unsent previews are not saved.</p></ConfirmDialog>}
  </div>
 </LiveShell>;
}
