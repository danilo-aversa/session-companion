import {LIVE_LIMITS,type LiveService} from "../domain/live/contracts.ts";
import type {ContextRef,Disclosure,RemoteToolSource,RemoteToolEvent,RemoteToolsStore,ToolContext,ToolSession,ToolReceipt,ToolCommand} from "../domain/session-tools/contracts.ts";
import {definition,normalizedContext,validateState,validateCommand,evaluateInteraction} from "../domain/session-tools/engine.ts";
import {obj,arr,id,text,integer,unique,fail,publicHandout} from "../domain/session-tools/validate.ts";
import {digestBytes} from "../domain/adventure/zip.ts";
import {parseStrictJson} from "../domain/adventure/json.ts";
const enc=new TextEncoder(),MAX=1024*1024;
/** The server explicitly rejected this command without applying any state change. */
export class RemoteToolRejection extends Error{readonly kind:"invalid"|"denied"|"rate-limited";constructor(kind:"invalid"|"denied"|"rate-limited"){super(kind==="invalid"?"Command rejected: invalid action or bounds.":kind==="denied"?"Command rejected: owner authority no longer available.":"Command rejected: rate or session capacity limit reached.");this.name="RemoteToolRejection";this.kind=kind;}}
/** Locally rejected before any dispatch. Never label this as unknown. */
export class RemoteToolNotSent extends Error{constructor(message:string){super(message);this.name="RemoteToolNotSent";}}
/** Dispatch occurred but the authoritative outcome was not established. */
export class RemoteToolUnknown extends Error{constructor(){super("Command result unknown. Resolve the same request before making new changes.");this.name="RemoteToolUnknown";}}
export function remoteToolSource(raw:ToolContext):RemoteToolSource{
 const c=normalizedContext(raw),a=c.adventure,contexts:ContextRef[]=[];
 for(const chapter of a.chapters)for(const section of chapter.sections)contexts.push({kind:"section",position:{chapterId:chapter.id,sectionId:section.id}});
 for(const e of a.entities)contexts.push({kind:"entity",ref:{id:e.id,type:e.type}});
 for(const m of a.maps??[])for(const f of m.floors){for(const reg of f.regions)contexts.push({kind:"region",ref:{mapId:m.id,floorId:f.id,regionId:reg.id}});for(const el of f.elements)contexts.push({kind:"element",mapId:m.id,floorId:f.id,elementId:el.id});}
 const handouts=a.entities.filter(e=>e.type==="handout"&&e.visibility==="public").map(e=>{const h=publicHandout(a,e.id,"remote/handout");return {id:h.id,title:h.title,text:h.description};});
 const {variables,actions,utilities}=definition(a);
 const source:RemoteToolSource={schemaVersion:1,sourceDigest:c.sourceDigest,definition:{schemaVersion:1,variables,actions,utilities},handouts,contexts};
 if(handouts.length>32||contexts.length>4096||enc.encode(JSON.stringify(source)).length>250000)fail("remote","Source exceeds live quota");
 return source;
}
function resultKind(v:unknown){if(!v||typeof v!=="object"||!("kind" in v))return fail("remote","Invalid RPC response");return v.kind;}
function ownerState(v:unknown,c:ToolContext):ToolSession{if(resultKind(v)!=="owner")fail("remote",String(resultKind(v)));return validateState(obj(v,["kind","state"],"remote").state,c);}
export function validateRemoteDisclosure(raw:unknown,allowAssets=false):Disclosure{
 const o=obj(raw,["handouts","clocks"],"disclosure");
 return {handouts:unique(arr(o.handouts,"handouts",32).map(v=>{const h=obj(v,["id","title","text","assetIds"],"handout");const assetIds=unique(arr(h.assetIds,"assetIds",allowAssets?32:0).map(v=>id(v,"assetId")),v=>v,"assetIds");return {id:id(h.id,"id"),title:text(h.title,"title"),text:text(h.text,"text",16384,false),assetIds};}),x=>x.id,"handouts"),clocks:unique(arr(o.clocks,"clocks",32).map(v=>{const c=obj(v,["id","label","value","segments"],"clock"),segments=integer(c.segments,"segments",1,100);return {id:id(c.id,"id"),label:text(c.label,"label"),value:integer(c.value,"value",0,segments),segments};}),x=>x.id,"clocks")};
}
export async function readRemoteDisclosure(service:LiveService,sessionId:string,expectedUid:string):Promise<Disclosure>{
 if(!service.tools)fail("remote","Live tools unavailable");
 const v=await service.tools.snapshot(sessionId,expectedUid);
 if(resultKind(v)!=="guest")fail("remote","Guest disclosure denied");
 return validateRemoteDisclosure(obj(v,["kind","disclosure"],"remote").disclosure,service.tools.native===true);
}
function eventsFrom(v:unknown,c:ToolContext):RemoteToolEvent[]{return arr(v,"events",512).map((x,i)=>{const e=obj(x,["action","at"],"event");return {action:validateCommand({schemaVersion:1,requestId:"restore-"+i,expectedVersion:i,action:e.action},c.adventure).action,at:integer(e.at,"at",0,Number.MAX_SAFE_INTEGER-86400000)};});}
async function ownerAccess(service:LiveService,c:ToolContext){const identity=await service.identity();if(!identity||identity.anonymous||!service.tools)fail("remote","Owner authority unavailable");const snap=await service.snapshot(c.sessionId,undefined,identity.uid);if(snap.kind!=="snapshot"||snap.snapshot.capability!=="owner"||snap.snapshot.status!=="active"||!snap.snapshot.packageReady )fail("remote","Exact approved live package required");const approved=service.localAuthority===true?(snap.snapshot.stateAdventure??snap.snapshot.adventure):snap.snapshot.adventure;if(approved.digest!==c.sourceDigest||approved.id!==c.adventure.manifest.id||approved.revision!==c.adventure.manifest.revision)fail("remote","Exact approved live state package required");return {uid:identity.uid,tools:service.tools};}
export async function openRemoteSessionTools(service:LiveService,raw:ToolContext):Promise<RemoteToolsStore>{
 const c=normalizedContext(raw),{uid,tools}=await ownerAccess(service,c);let closed=false,inFlight=false,pending:ToolCommand|null=null;
 const active=()=>{if(closed)fail("remote","Store closed");};
 const initial=await tools.snapshot(c.sessionId,uid);
 if(resultKind(initial)==="uninitialized"){
  // Local Master already owns the exact verified package. Do not construct
  // a legacy cloud-source envelope or impose its unrelated source quotas.
  const result=service.localAuthority===true&&tools.native&&tools.initNative
   ?await tools.initNative(c.sessionId,c.sourceDigest,uid)
   :await tools.init(c.sessionId,remoteToolSource(c),uid);
  ownerState(result,c);
 }else ownerState(initial,c);
 async function apply(raw:ToolCommand):Promise<ToolReceipt>{
  active();let cmd:ToolCommand;
  try{cmd=validateCommand(raw,c.adventure);if(!tools.native&&cmd.action.kind==="initiative-set"&&cmd.action.review)fail("remote","Canonical live initiative is only available on the local Host");if(!tools.native&&cmd.action.kind==="handout-publish"&&cmd.action.assetIds?.length)fail("remote","Only text handouts supported online");}catch{throw new RemoteToolNotSent("Invalid local command; nothing was sent.");}
  if(inFlight)throw new RemoteToolNotSent("A shared command is already in flight.");
  const retrying=pending!==null;
  if(pending&&JSON.stringify(pending)!==JSON.stringify(cmd))throw new RemoteToolNotSent("An exact pending request must be resolved first.");
  // Retain a detached normalized envelope before dispatch, including on malformed or lost reply.
  pending=structuredClone(cmd);inFlight=true;
  try{
   const v=await tools.command(c.sessionId,cmd,uid);active();
   const receipt=(():ToolReceipt=>{const k=resultKind(v);if(k==="invalid"||k==="denied"||k==="rate-limited"){obj(v,["kind"],"remote");throw new RemoteToolRejection(k);}if(k==="applied"||k==="duplicate"||k==="conflict"){const o=obj(v,["kind","version","state"],"remote"),state=validateState(o.state,c),version=integer(o.version,"version",0,state.version);if(k!=="duplicate"&&version!==state.version||k!=="conflict"&&version!==cmd.expectedVersion+1)fail("remote","Receipt version mismatch");return {kind:k,version,state} as ToolReceipt;}if(k==="condition-failed"){const o=obj(v,["kind","reasons","state"],"remote");const state=validateState(o.state,c);if(state.version!==cmd.expectedVersion)fail("remote","Condition receipt version mismatch");const serverReasons=arr(o.reasons,"reasons",128,1).map(x=>text(x,"reason",16384)),actionId=cmd.action.kind==="trigger"?cmd.action.actionId:null,action=definition(c.adventure).actions.find(a=>a.id===actionId);const detail=action?evaluateInteraction(action,state.values):null;return {kind:k,reasons:detail&&!detail.allowed&&detail.reasons.length?detail.reasons:serverReasons,state};}return fail("remote",String(k));})();
   pending=null;return receipt;
  }catch(e){
   if(e instanceof RemoteToolRejection){
    if(retrying&&e.kind==="rate-limited")throw new RemoteToolUnknown();
    pending=null;throw e;
   }
   if(closed)pending=null;
   throw new RemoteToolUnknown();
  }finally{inFlight=false;}
 }
 return {async get(){active();const v=await tools.snapshot(c.sessionId,uid);active();return ownerState(v,c);},apply,pendingCommand(){return pending?structuredClone(pending):null;},async retry(){if(!pending)throw new RemoteToolNotSent("No unresolved shared request.");return apply(pending);},async exportBackup(){active();if(tools.native&&tools.nativeBackup){const bytes=await tools.nativeBackup(c.sessionId,uid);active();return bytes;}const v=await tools.backup(c.sessionId,uid);active();if(resultKind(v)!=="backup")fail("remote",String(resultKind(v)));const o=obj(v,["kind","sourceDigest","events"],"backup");if(o.sourceDigest!==c.sourceDigest)fail("backup","Wrong source");const body={format:"session-companion-live-tools",schemaVersion:1,sourceDigest:c.sourceDigest,events:eventsFrom(o.events,c)};const digest=await digestBytes(enc.encode(JSON.stringify(body)));active();return enc.encode(JSON.stringify({...body,digest}));},close(){closed=true;pending=null;}};
}
/** Restore is never automatically repeated. An ambiguous response may be resolved
 * by an exact authoritative replay readback of the newly initialized target. */
export class RemoteRestoreUnknown extends Error{constructor(){super("Shared restore result unknown. Reconnect and inspect the target session before retrying; no restore was replayed.");this.name="RemoteRestoreUnknown";}}
export async function restoreRemoteSessionTools(service:LiveService,raw:ToolContext,bytes:Uint8Array):Promise<ToolSession>{
 const c=normalizedContext(raw);if(service.tools?.native&&service.tools.restoreNative){const {uid,tools}=await ownerAccess(service,c);return ownerState(await tools.restoreNative!(c.sessionId,bytes,uid),c);}if(!bytes.length||bytes.length>MAX)fail("backup","Invalid size");
 const o=obj(parseStrictJson(bytes,"live-tools-backup"),["format","schemaVersion","sourceDigest","events","digest"],"backup");
 if(o.format!=="session-companion-live-tools"||o.schemaVersion!==1||o.sourceDigest!==c.sourceDigest)fail("backup","Wrong format or source");
 const events=eventsFrom(o.events,c),body={format:o.format,schemaVersion:1,sourceDigest:c.sourceDigest,events};
 if(await digestBytes(enc.encode(JSON.stringify(body)))!==o.digest)fail("backup","Digest mismatch");
 const {uid,tools}=await ownerAccess(service,c),source=remoteToolSource(c);
 const before=await tools.snapshot(c.sessionId,uid);if(resultKind(before)!=="uninitialized")fail("restore","Fresh uninitialized target required");
 let response:unknown;
 try{response=await tools.restore(c.sessionId,source,events,uid);}
 catch{
  // Lost response: read, do not mutate. A different replay or changed version
  // is not a confirmation. All reads remain bound to the original owner UID.
  try{
   const backup=await tools.backup(c.sessionId,uid);if(resultKind(backup)!=="backup")throw Error("No replay");
   const q=obj(backup,["kind","sourceDigest","events"],"restore/readback");
   if(q.sourceDigest!==c.sourceDigest||JSON.stringify(eventsFrom(q.events,c))!==JSON.stringify(events))throw Error("Different replay");
   const state=ownerState(await tools.snapshot(c.sessionId,uid),c);if(state.version!==events.length)throw Error("Replay changed");return state;
  }catch{throw new RemoteRestoreUnknown();}
 }
 return ownerState(response,c);
}

export type RemoteDisclosureState={status:"connecting"|"confirmed"|"unavailable"|"closed";disclosure:Disclosure|null};
export interface RemoteDisclosureConnection {getState():RemoteDisclosureState;subscribe(listener:(state:RemoteDisclosureState)=>void):()=>void;start():void;refresh():Promise<void>;close():void}
/** Read-only, UID-bound lease: never retain a guest disclosure after offline/deny/error/close. */
export function createRemoteDisclosureConnection(service:LiveService,sessionId:string,expectedUid:string):RemoteDisclosureConnection{
 let state:RemoteDisclosureState={status:"connecting",disclosure:null},started=false,closed=false,suspended=false,generation=0,lastConfirmed=0,timer:ReturnType<typeof setTimeout>|undefined,lease:ReturnType<typeof setInterval>|undefined,pending:Promise<void>|null=null,waking:{generation:number;promise:Promise<void>}|null=null;
 const listeners=new Set<(state:RemoteDisclosureState)=>void>();
 function update(next:RemoteDisclosureState){state=next;for(const listener of listeners)listener(next);}
 function clear(){if(closed)return;generation++;lastConfirmed=0;update({status:"unavailable",disclosure:null});}
 const available=()=>!closed&&started&&!suspended&&(typeof document==="undefined"||document.visibilityState!=="hidden")&&(typeof navigator==="undefined"||navigator.onLine!==false);
 async function refresh(force=false){if(!available())return;while(pending){await pending;if(!available()||!force)return;}const g=generation;
  pending=(async()=>{try{const disclosure=await readRemoteDisclosure(service,sessionId,expectedUid);if(available()&&g===generation){lastConfirmed=Date.now();update({status:"confirmed",disclosure});}}catch{if(!closed&&g===generation)clear();}})().finally(()=>{pending=null;});return pending;
 }
 function schedule(){if(closed||!started)return;clearTimeout(timer);const interval=typeof document!=="undefined"&&document.visibilityState==="hidden"?LIVE_LIMITS.idlePollMs:service.cloudRelay?2500:LIVE_LIMITS.activePollMs;timer=setTimeout(()=>{void refresh().finally(schedule);},interval);}
 function online(){
  if(!available()||state.status==="confirmed"&&Date.now()-lastConfirmed<1000)return;
  const g=generation;if(waking?.generation===g)return;
  const job=refresh(true).finally(()=>{if(waking?.promise===job)waking=null;schedule()});
  waking={generation:g,promise:job};
 }
 function focus(){if(service.cloudRelay)online()}
 function pagehide(){suspended=true;clear();}
 function pageshow(){suspended=false;online();}
 function storage(event:StorageEvent){if(event.key===null||event.key.startsWith("session-companion:live-auth:v1:")){clear();online();}}
 function visibility(){if(typeof document!=="undefined"&&document.visibilityState==="hidden"){clear();schedule();return;}if(lastConfirmed&&Date.now()-lastConfirmed>=LIVE_LIMITS.leaseMs)clear();online();}
 return {getState:()=>state,subscribe(fn){listeners.add(fn);fn(state);return()=>listeners.delete(fn);},start(){if(closed||started)return;started=true;if(typeof window!=="undefined"){window.addEventListener("offline",clear);window.addEventListener("online",online);window.addEventListener("focus",focus);window.addEventListener("pagehide",pagehide);window.addEventListener("pageshow",pageshow);window.addEventListener("storage",storage);document.addEventListener("visibilitychange",visibility);}lease=setInterval(()=>{if(lastConfirmed&&Date.now()-lastConfirmed>=LIVE_LIMITS.leaseMs)clear();},250);online();},refresh,close(){if(closed)return;closed=true;generation++;clearTimeout(timer);clearInterval(lease);if(typeof window!=="undefined"){window.removeEventListener("offline",clear);window.removeEventListener("online",online);window.removeEventListener("focus",focus);window.removeEventListener("pagehide",pagehide);window.removeEventListener("pageshow",pageshow);window.removeEventListener("storage",storage);document.removeEventListener("visibilitychange",visibility);}update({status:"closed",disclosure:null});listeners.clear();}};
}
