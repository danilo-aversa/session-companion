import {timingStart,timingEnd} from "./live-timing.ts";
import {LIVE_LIMITS,type LiveService,type LiveConnection,type LiveSnapshot,type ConnectionState,type LiveAction,type LiveCommand,type CommandResult} from "../domain/live/contracts.ts";
import {uuid,validateAction} from "../domain/live/validate.ts";
import {readStoredLanPending,storeLanPending,clearStoredLanPending,hasStoredLanPending} from "./lan-pending.ts";
/** A local pre-dispatch failure: no command reached the server. */
export class LiveCommandNotSent extends Error{constructor(message:string){super(message);this.name="LiveCommandNotSent";}}
/** D uses a single server CAS. Before first dispatch only, a player action may use a
 * newer confirmed D version if the entire assigned-sheet preimage is identical.
 * Never rebase changed data, owner actions or an already dispatched request. */
export function sameCommandPreimage(rendered:LiveSnapshot|null,current:LiveSnapshot|null,action:LiveAction):boolean{
 if(!rendered||!current||rendered.id!==current.id||rendered.capability!==current.capability||rendered.status!==current.status)return false;
 if(rendered.version===current.version)return true;
 if(current.version<rendered.version||rendered.capability!=="player"||current.capability!=="player"||!rendered.character||!current.character||!["hp","resource","condition","play","inventory","rest"].includes(action.kind)||!("characterId" in action)||rendered.character.id!==action.characterId||current.character.id!==action.characterId)return false;
 return JSON.stringify(rendered.character)===JSON.stringify(current.character);
}
/** Network hints must not fence the selected-directory local owner. Remote roles still fail closed. */
export function liveNetworkAvailable(service:LiveService):boolean{return service.localAuthority===true||service.transport==="lan"&&!service.cloudRelay||typeof navigator==="undefined"||navigator.onLine!==false;}
// A WebRTC reconnect replaces the service and React connection, not the
// approved device identity. Retain at most one exact ambiguous envelope per
// LAN guest/session in memory and an encrypted disposable Player recovery slot.
const pendingLanCommands=new Map<string,LiveCommand>();
const pendingKey=(sessionId:string,uid:string)=>JSON.stringify([sessionId,uid]);
export function discardLanGuestPending(sessionId:string,uid:string){pendingLanCommands.delete(pendingKey(sessionId,uid));clearStoredLanPending(sessionId,uid);}
export function createLiveConnection(service:LiveService,sessionId:string):LiveConnection{
 uuid(sessionId);
 let state:ConnectionState={status:"connecting",snapshot:null,pending:null},closed=false,started=false,suspended=false,timer:ReturnType<typeof setTimeout>|undefined,lease:ReturnType<typeof setInterval>|undefined,refreshing:Promise<void>|null=null,busy=false,lastConfirmed=0,uid:string|null=null,pendingUid:string|null=null,generation=0,pendingScope:string|null=null,waking:{generation:number;promise:Promise<void>}|null=null;
 const canRead=()=>!closed&&!suspended&&(typeof document==="undefined"||document.visibilityState!=="hidden")&&liveNetworkAvailable(service);
 const eligible=()=>canRead()&&(uid!==null||state.status!=="denied");
 const listeners=new Set<(state:ConnectionState)=>void>();
 function update(next:ConnectionState){if(closed)return;state=next;for(const fn of listeners)fn(state);}
 function stale(){if(closed||state.status==="denied")return;update({...state,status:"stale",snapshot:state.snapshot?.capability==="projection"?null:state.snapshot});}
 function clearRetained(envelope:LiveCommand|null):boolean{
  if(!pendingScope||!uid||!envelope||pendingLanCommands.get(pendingScope)?.requestId!==envelope.requestId)return true;
  if(!clearStoredLanPending(sessionId,uid,envelope.requestId,service.cloudRelay===true))return false;
  pendingLanCommands.delete(pendingScope);return true;
 }
 function denied(){
  // Denial of authorization is not proof that an earlier dispatch did not
  // commit. Retain the exact encrypted guest envelope, never a denied view.
  const unresolved=!!(service.cloudRelay&&pendingScope&&uid&&(pendingLanCommands.has(pendingScope)||hasStoredLanPending(sessionId,uid)));
  if(!unresolved)clearRetained(state.pending);
  generation++;lastConfirmed=0;pendingUid=null;
  update({status:"denied",snapshot:null,pending:null,...(unresolved?{recoveryBlocked:true}:{})});
 }
 function accept(snapshot:LiveSnapshot){if(snapshot.id!==sessionId){stale();return;}if(state.snapshot&&snapshot.version<state.snapshot.version)return;lastConfirmed=Date.now();update({...state,status:"confirmed",snapshot,recoveryBlocked:false});}
 async function refresh(full=false,minimumVersion=0):Promise<void>{
 if(!eligible())return;
 // A receipt may reuse an authorized snapshot at or beyond its committed version.
 // Resume/identity checks (minimumVersion=0) still require their own full refresh.
 const receiptCovered=()=>minimumVersion>0&&state.status==="confirmed"&&state.snapshot!==null&&state.snapshot.version>=minimumVersion&&Date.now()-lastConfirmed<LIVE_LIMITS.leaseMs;
 while(refreshing){await refreshing;if(!eligible())return;if(!full||receiptCovered())return;}
 if(receiptCovered())return;
 const g=generation;
 const task=(async()=>{try{
 if(!uid){const identity=await service.identity();if(!canRead()||g!==generation)return;if(!identity){denied();return;}uid=identity.uid;
 if(service.transport==="lan"&&identity.anonymous)pendingScope=pendingKey(sessionId,uid);}
 const expectedUid=uid;
 const result=await service.snapshot(sessionId,full?undefined:state.snapshot?.version,expectedUid);
 if(closed||g!==generation)return;if(!canRead()){invalidate();return;}if(result.kind==="denied"){if(service.cloudRelay&&state.snapshot?.capability==="player")void import("./lan-signaling.ts").then(m=>m.retirePlayerResume(sessionId,expectedUid)).catch(()=>undefined);denied();return;}
 if(result.kind==="snapshot"&&result.snapshot.id!==sessionId){stale();return;}
 // Restore only after this exact identity is authorized by the current
 // authority. Never dispatch from restoration or an online/focus event.
 if(pendingScope&&!state.pending&&(result.kind==="snapshot"?result.snapshot.capability:state.snapshot?.capability)==="player"){
  try{
   const retained=pendingLanCommands.get(pendingScope)??await readStoredLanPending(sessionId,expectedUid,service.cloudRelay===true);
   if(closed||g!==generation||!canRead())return;
   if(retained&&!state.pending&&(pendingLanCommands.has(pendingScope)||hasStoredLanPending(sessionId,expectedUid))){if(!pendingLanCommands.has(pendingScope)&&pendingLanCommands.size>=128)throw Error("Too many unresolved device requests");pendingLanCommands.set(pendingScope,retained);pendingUid=expectedUid;update({...state,pending:retained});}
  }catch{
   if(!closed&&g===generation){const snapshot=result.kind==="snapshot"?result.snapshot:state.snapshot;update({...state,status:"stale",snapshot:snapshot?.capability==="projection"?null:snapshot,recoveryBlocked:true});}
   return;
  }
 }
 if(result.kind==="unchanged"){if(state.status==="confirmed"&&state.snapshot&&result.version<state.snapshot.version&&state.snapshot.version>=minimumVersion)return;if(!state.snapshot||result.version!==state.snapshot.version||result.version<minimumVersion){stale();return;}lastConfirmed=Date.now();update({...state,status:"confirmed",recoveryBlocked:false});return;}
 if(state.status==="confirmed"&&state.snapshot&&result.snapshot.version<state.snapshot.version&&state.snapshot.version>=minimumVersion)return;
 if(result.snapshot.version<minimumVersion){stale();return;}accept(result.snapshot);
 }catch{if(g===generation)stale();}})();
 refreshing=task;try{await task;}finally{if(refreshing===task)refreshing=null;}
 }
 const interval=()=>typeof document!=="undefined"&&document.visibilityState==="hidden"?LIVE_LIMITS.idlePollMs:service.cloudRelay?1500:LIVE_LIMITS.activePollMs;
 function schedule(){if(closed||!started)return;clearTimeout(timer);timer=setTimeout(()=>{if(busy){schedule();return;}void refresh().finally(schedule);},state.status==="denied"?LIVE_LIMITS.idlePollMs:state.status==="stale"?Math.min(5000,interval()*2):interval());}
 const invalidate=()=>{generation++;lastConfirmed=0;stale();};
 const offline=()=>{if(service.localAuthority!==true)invalidate();if(service.transport==="lan"||service.localAuthority===true)void refresh(true).finally(schedule);};
 const online=()=>{
  if(!eligible()||state.status==="confirmed"&&Date.now()-lastConfirmed<1000)return;
  const g=generation;if(waking?.generation===g)return;
  const job=refresh(true).finally(()=>{if(waking?.promise===job)waking=null;schedule()});
  waking={generation:g,promise:job};
 };
 const focus=()=>{if(service.cloudRelay)online()};
 const pagehide=()=>{suspended=true;invalidate();},pageshow=()=>{suspended=false;online();};
 const visibility=()=>{if(typeof document!=="undefined"&&document.visibilityState==="hidden"){invalidate();schedule();}else online();};
 const storage=(event:StorageEvent)=>{if(event.key!==null&&!event.key.startsWith("session-companion:live-auth:v1:"))return;
  // Do not display another user's cached data while checking a replaced credential.
  const g=++generation;lastConfirmed=0;update({...state,status:"connecting",snapshot:null});
  void service.identity().then(i=>{if(closed||g!==generation)return;if(!i&&pendingScope){stale();return;}if(i?.uid!==uid){denied();return;}return refresh(true);}).catch(()=>{if(g===generation){if(pendingScope)stale();else denied();}}).finally(schedule);
 };
 async function issue(envelope:LiveCommand):Promise<CommandResult>{
 if(busy||closed||state.status!=="confirmed")throw Error("Confirmed live connection required");const retrying=state.pending===envelope;
 if(pendingScope){const retained=pendingLanCommands.get(pendingScope);if(retained&&retained.requestId!==envelope.requestId){pendingUid=uid;update({...state,pending:retained});throw new LiveCommandNotSent("Resolve the retained device request first");}if(!retained&&pendingLanCommands.size>=128)throw new LiveCommandNotSent("Too many unresolved device requests");pendingLanCommands.set(pendingScope,structuredClone(envelope));}
 busy=true;update({...state,pending:envelope});
 try{const g=generation;
  if(pendingScope&&uid){
   try{const pendingStarted=timingStart();await storeLanPending(sessionId,uid,envelope,service.cloudRelay===true);timingEnd("guest.pending",pendingStarted);}
   catch(e){
    if(!retrying&&state.pending===envelope){if(pendingLanCommands.get(pendingScope)?.requestId===envelope.requestId)pendingLanCommands.delete(pendingScope);pendingUid=null;update({...state,pending:null,recoveryBlocked:true});throw new LiveCommandNotSent("Device recovery storage unavailable; command not sent");}
    throw e;
   }
   if(closed||g!==generation||!canRead()||state.status!=="confirmed"||Date.now()-lastConfirmed>=LIVE_LIMITS.leaseMs)throw Error("Authorization changed before dispatch; retry only the retained exact request");
  }
  if(envelope.writeScope&&(!service.commandWithView||service.supportsScopedPlayerWrites?.()!==true))throw Error("Scoped receipt recovery requires compatible Master");
  const dispatchStarted=timingStart(),reply=service.commandWithView?await service.commandWithView(envelope,pendingUid??undefined):{receipt:await service.command(envelope,pendingUid??undefined),view:null};timingEnd("guest.roundtrip",dispatchStarted);
 const confirmStarted=timingStart();
 const {receipt,view}=reply;
 // An explicit response resolves the original envelope, except an ambiguous
 // retry rate limit. A late response cannot clear a different request.
 const ambiguous=retrying&&(receipt.kind==="rate-limited"||service.cloudRelay===true&&receipt.kind==="denied");
 const resolved=ambiguous?false:clearRetained(envelope);
 if(closed)return receipt;if(retrying&&receipt.kind==="rate-limited"){stale();throw Error("Exact receipt still unresolved; retry the same request after the rate limit");}if(receipt.kind==="denied"){denied();return receipt;}if(!resolved){update({...state,status:"stale",recoveryBlocked:true});return receipt;}if(g!==generation){if(state.pending===envelope){pendingUid=null;update({...state,pending:null});await refresh(true,receipt.kind==="applied"||receipt.kind==="duplicate"?receipt.version:0);}return receipt;}
 pendingUid=null;update({...state,pending:null});
 if(!canRead()){invalidate();return receipt;}
 if(receipt.kind==="applied"||receipt.kind==="duplicate"){
  if(view?.kind==="denied"){denied();return receipt;}
  if(view?.kind==="snapshot"&&view.snapshot.version>=receipt.version){accept(view.snapshot);if(state.status==="confirmed"&&state.snapshot&&state.snapshot.version>=receipt.version){timingEnd("guest.confirm",confirmStarted);return receipt;}}
 }else if(receipt.kind==="conflict"&&receipt.snapshot)accept(receipt.snapshot);
 await refresh(true,receipt.kind==="applied"||receipt.kind==="duplicate"?receipt.version:0);timingEnd("guest.confirm",confirmStarted);return receipt;
 }catch(e){stale();throw e;}finally{busy=false;}
 }
 return {
 getState:()=>state,subscribe(listener){listeners.add(listener);listener(state);return()=>listeners.delete(listener);},
 start(){if(closed||started)return;started=true;if(typeof window!=="undefined"){window.addEventListener("offline",offline);window.addEventListener("online",online);window.addEventListener("focus",focus);window.addEventListener("pagehide",pagehide);window.addEventListener("pageshow",pageshow);window.addEventListener("storage",storage);document.addEventListener("visibilitychange",visibility);}
 lease=setInterval(()=>{if(state.status==="confirmed"&&Date.now()-lastConfirmed>=LIVE_LIMITS.leaseMs)invalidate();},500);
 void refresh(true).finally(schedule);
 },
 refresh:()=>refresh(true),
 async send(action:LiveAction,rendered?:LiveSnapshot){if(closed||busy||state.status!=="confirmed"||!state.snapshot||state.pending)throw new LiveCommandNotSent("Confirmed session without pending command required");if(Date.now()-lastConfirmed>=LIVE_LIMITS.leaseMs){invalidate();throw new LiveCommandNotSent("Authorization lease expired");}
 const before=rendered??state.snapshot,expectedUid=uid;if(!sameCommandPreimage(before,state.snapshot,action))throw new LiveCommandNotSent("Session changed; review current state");
 if(!expectedUid){denied();throw new LiveCommandNotSent("Authentication required");}
 let validated:LiveAction;try{validated=validateAction(action);}catch{throw new LiveCommandNotSent("Invalid action; command not sent");}
 const preflightStarted=timingStart();let identity;try{identity=await service.identity();}catch{invalidate();throw new LiveCommandNotSent("Authentication could not be confirmed; command not sent");}
 if(!identity||identity.uid!==expectedUid){if(!identity&&service.cloudRelay)invalidate();else denied();throw new LiveCommandNotSent(identity?"Identity changed; command not sent":"Identity could not be confirmed; command not sent");}
 // Reuse a very recent authorized cloud snapshot when its exact rendered
 // character preimage still matches. Otherwise obtain the latest full snapshot.
 // The authority still checks assignment, expected version, receipt and CAS;
 // explicit conflicts are not silently retried or rebased after dispatch.
 const scoped=service.cloudRelay===true&&service.supportsScopedPlayerWrites?.()===true&&before.capability==="player"&&before.character?.canonical===true&&"characterId" in validated&&validated.characterId===before.character.id&&["hp","resource","condition","play","inventory","rest"].includes(validated.kind);
 const freshCloud=service.cloudRelay===true&&!refreshing&&Date.now()-lastConfirmed<=1200&&sameCommandPreimage(before,state.snapshot,validated);
 if(before.capability==="player"&&before.character&&["hp","resource","condition","play","inventory","rest"].includes(validated.kind)&&!freshCloud&&!scoped)await refresh(true);
 if(closed||busy||state.status!=="confirmed"||state.pending||!state.snapshot||!sameCommandPreimage(before,state.snapshot,validated)||uid!==expectedUid||Date.now()-lastConfirmed>=LIVE_LIMITS.leaseMs)throw new LiveCommandNotSent("Session changed; review current state");
 const envelope:LiveCommand={schemaVersion:1,sessionId,requestId:crypto.randomUUID(),expectedVersion:scoped?before.version:state.snapshot.version,action:validated,...(scoped?{writeScope:"assigned-canonical" as const}:{})};
 timingEnd("guest.preflight",preflightStarted);pendingUid=expectedUid;return issue(envelope);
 },
 async retry(){const pending=state.pending;if(!pending||busy||closed)throw Error("No pending command");const identity=await service.identity();if(!identity&&pendingScope){stale();throw Error("Device connection closed; retained request needs the same device to reconnect");}if(!identity||identity.uid!==pendingUid){denied();throw Error("Identity changed; verify the retained request with the Master");}await refresh(true);if(state.status!=="confirmed"||state.pending!==pending||pendingUid!==identity.uid||uid!==identity.uid||Date.now()-lastConfirmed>=LIVE_LIMITS.leaseMs)throw Error("Reauthorization required");return issue(pending);},
 close(){if(closed)return;closed=true;clearTimeout(timer);clearInterval(lease);if(typeof window!=="undefined"){window.removeEventListener("offline",offline);window.removeEventListener("online",online);window.removeEventListener("focus",focus);window.removeEventListener("pagehide",pagehide);window.removeEventListener("pageshow",pageshow);window.removeEventListener("storage",storage);document.removeEventListener("visibilitychange",visibility);}state={status:"denied",snapshot:null,pending:null};for(const fn of listeners)fn(state);listeners.clear();}
 };
}
