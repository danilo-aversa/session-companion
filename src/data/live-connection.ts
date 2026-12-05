import {LIVE_LIMITS,type LiveService,type LiveConnection,type LiveSnapshot,type ConnectionState,type LiveAction,type LiveCommand,type CommandResult} from "../domain/live/contracts.ts";
import {uuid,validateAction} from "../domain/live/validate.ts";
export function createLiveConnection(service:LiveService,sessionId:string):LiveConnection{
 uuid(sessionId);
 let state:ConnectionState={status:"connecting",snapshot:null,pending:null},closed=false,started=false,timer:ReturnType<typeof setTimeout>|undefined,lease:ReturnType<typeof setInterval>|undefined,refreshing:Promise<void>|null=null,busy=false,lastConfirmed=0,uid:string|null=null,pendingUid:string|null=null;
 const listeners=new Set<(state:ConnectionState)=>void>();
 function update(next:ConnectionState){if(closed)return;state=next;for(const fn of listeners)fn(state);}
 function stale(){if(closed||state.status==="denied")return;update({...state,status:"stale",snapshot:state.snapshot?.capability==="projection"?null:state.snapshot});}
 function denied(){pendingUid=null;update({status:"denied",snapshot:null,pending:null});}
 function accept(snapshot:LiveSnapshot){if(snapshot.id!==sessionId||state.snapshot&&snapshot.version<state.snapshot.version){stale();return;}lastConfirmed=Date.now();update({...state,status:"confirmed",snapshot});}
 async function refresh(full=false):Promise<void>{
 if(closed)return;if(refreshing)return refreshing;if(!uid){denied();return;}
 refreshing=(async()=>{try{
 const result=await service.snapshot(sessionId,full?undefined:state.snapshot?.version,uid??undefined);
 if(closed)return;if(result.kind==="denied"){denied();return;}
 if(result.kind==="unchanged"){if(!state.snapshot||result.version!==state.snapshot.version){stale();return;}lastConfirmed=Date.now();update({...state,status:"confirmed"});return;}
 accept(result.snapshot);
 }catch{stale();}})().finally(()=>{refreshing=null;});return refreshing;
 }
 const interval=()=>typeof document!=="undefined"&&document.visibilityState==="hidden"?LIVE_LIMITS.idlePollMs:LIVE_LIMITS.activePollMs;
 function schedule(){if(closed||!started)return;clearTimeout(timer);timer=setTimeout(()=>{void refresh().finally(schedule);},state.status==="denied"?LIVE_LIMITS.idlePollMs:state.status==="stale"?Math.min(5000,interval()*2):interval());}
 const offline=()=>stale(),online=()=>{void refresh(true).finally(schedule);};
 const visibility=()=>{if(Date.now()-lastConfirmed>=LIVE_LIMITS.leaseMs)stale();if(typeof document!=="undefined"&&document.visibilityState==="visible")online();else schedule();};
 async function issue(envelope:LiveCommand):Promise<CommandResult>{
 if(busy||closed||state.status!=="confirmed")throw Error("Confirmed live connection required");busy=true;update({...state,pending:envelope});
 try{const receipt=await service.command(envelope,pendingUid??undefined);if(closed)return receipt;if(receipt.kind==="denied"){denied();return receipt;}
 pendingUid=null;update({...state,pending:null});if(receipt.kind==="conflict"&&receipt.snapshot)accept(receipt.snapshot);await refresh(true);return receipt;
 }catch(e){stale();throw e;}finally{busy=false;}
 }
 return {
 getState:()=>state,subscribe(listener){listeners.add(listener);listener(state);return()=>listeners.delete(listener);},
 start(){if(closed||started)return;started=true;if(typeof window!=="undefined"){window.addEventListener("offline",offline);window.addEventListener("online",online);document.addEventListener("visibilitychange",visibility);}
 lease=setInterval(()=>{if(state.status==="confirmed"&&Date.now()-lastConfirmed>=LIVE_LIMITS.leaseMs)stale();},500);
 void service.identity().then(i=>{uid=i?.uid??null;if(!uid)denied();else return refresh(true);}).catch(stale).finally(schedule);
 },
 refresh:()=>refresh(true),
 async send(action:LiveAction){if(closed||busy||state.status!=="confirmed"||!state.snapshot||state.pending)throw Error("Confirmed session without pending command required");if(Date.now()-lastConfirmed>=LIVE_LIMITS.leaseMs){stale();throw Error("Authorization lease expired");}
 const expectedVersion=state.snapshot.version,expectedUid=uid;
 if(!expectedUid){denied();throw Error("Authentication required");}
 const envelope:LiveCommand={schemaVersion:1,sessionId,requestId:crypto.randomUUID(),expectedVersion,action:validateAction(action)};
 const identity=await service.identity();
 if(!identity||identity.uid!==expectedUid){denied();throw Error("Identity changed; command discarded");}
 if(closed||busy||state.status!=="confirmed"||state.pending||state.snapshot?.version!==expectedVersion||uid!==expectedUid||Date.now()-lastConfirmed>=LIVE_LIMITS.leaseMs)throw Error("Session changed; review current state");
 pendingUid=expectedUid;return issue(envelope);
 },
 async retry(){const pending=state.pending;if(!pending||busy||closed)throw Error("No pending command");const identity=await service.identity();if(!identity||identity.uid!==pendingUid){denied();throw Error("Identity changed; pending command discarded");}await refresh(true);if(state.status!=="confirmed"||state.pending!==pending||pendingUid!==identity.uid||uid!==identity.uid||Date.now()-lastConfirmed>=LIVE_LIMITS.leaseMs)throw Error("Reauthorization required");return issue(pending);},
 close(){if(closed)return;closed=true;clearTimeout(timer);clearInterval(lease);if(typeof window!=="undefined"){window.removeEventListener("offline",offline);window.removeEventListener("online",online);document.removeEventListener("visibilitychange",visibility);}state={status:"denied",snapshot:null,pending:null};for(const fn of listeners)fn(state);listeners.clear();}
 };
}
