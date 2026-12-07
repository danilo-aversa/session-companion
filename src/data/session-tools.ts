import type {PackageFile} from "../domain/adventure/contracts.ts";
import type {DirectoryRepository,DiskSnapshot} from "./directory-repository.ts";
import type {CharacterKey} from "../domain/character/contracts.ts";
import {parseStrictJson} from "../domain/adventure/json.ts";
import {digestBytes,readBounded} from "../domain/adventure/zip.ts";
import {TOOL_LIMITS,type ToolContext,type ToolSession,type SessionToolsStore,type ToolCommand,type ToolReceipt} from "../domain/session-tools/contracts.ts";
import {normalizedContext,initialToolSession,validateCommand,transition,validateState,definition,type Undo} from "../domain/session-tools/engine.ts";
import {fail,obj,integer,id,typedValue} from "../domain/session-tools/validate.ts";
const STORE="sessions",encode=(v:unknown)=>new TextEncoder().encode(JSON.stringify(v));
interface Receipt {id:string;digest:string;version:number}
interface Row {key:string;state:ToolSession;undo:Undo|null;receipts:Receipt[]}
function tx<T>(db:IDBDatabase,mode:IDBTransactionMode,run:(s:IDBObjectStore,done:(v:T)=>void,abort:(e:unknown)=>void)=>void):Promise<T>{
 return new Promise((resolve,reject)=>{const t=db.transaction(STORE,mode);let value:T,ready=false,error:unknown;const abort=(e:unknown)=>{error=e;try{t.abort();}catch{/* already aborted */}};t.onabort=()=>reject(error??t.error??Error("Session tools transaction aborted"));t.oncomplete=()=>ready?resolve(value):reject(Error("No transaction result"));try{run(t.objectStore(STORE),v=>{value=v;ready=true;},abort);}catch(e){abort(e);}});
}
function request<T>(r:IDBRequest<T>,next:(v:T)=>void,abort:(e:unknown)=>void){r.onsuccess=()=>{try{next(r.result);}catch(e){abort(e);}};}
export async function makeToolBackup(state:ToolSession):Promise<Uint8Array>{const body={format:"session-companion-tools",schemaVersion:1,state};const digest=await digestBytes(encode(body));return encode({...body,digest});}
export async function parseToolBackup(bytes:Uint8Array,c:ToolContext):Promise<ToolSession>{
 if(bytes.length>TOOL_LIMITS.backupBytes)fail("backup","Backup exceeds limit");const o=obj(parseStrictJson(bytes,"backup"),["format","schemaVersion","state","digest"],"backup");if(o.format!=="session-companion-tools"||o.schemaVersion!==1||typeof o.digest!=="string"||await digestBytes(encode({format:o.format,schemaVersion:1,state:o.state}))!==o.digest)fail("backup","Backup identity/digest mismatch");return validateState(o.state,c);
}
/** Opt-in timing sink, used by focused browser tests. No content/identity is emitted. */
export interface LocalToolTiming {validate:number;digest:number;read:number;row:number;transition:number;write:number;commit:number;total:number}
export async function openSessionTools(input:ToolContext,observe?: (timing:LocalToolTiming)=>void,repository?:DirectoryRepository,guardState?:(state:ToolSession)=>void,resolveReview?:(action:Extract<ToolCommand["action"],{kind:"initiative-set"}>)=>Promise<Extract<ToolCommand["action"],{kind:"initiative-set"}>>):Promise<SessionToolsStore & {exists():Promise<boolean>;initialize():Promise<ToolSession>;restoreFresh(bytes:Uint8Array):Promise<ToolSession>;exportMigrationRow():Promise<Uint8Array|null>;prepareForcedCharacterRemoval(character:CharacterKey,slots:ReadonlySet<string>):Promise<{key:string;expected:DiskSnapshot;bytes:Uint8Array;count:number}|null>}>{
 const context=normalizedContext(input),initial=initialToolSession(context),key=JSON.stringify(initial.scope);let closed=false;
 const diskKey=repository?"tools-"+await digestBytes(encode(initial.scope)):"";
 const openDb=()=>{const o=indexedDB.open("session-companion-tools",1);o.onupgradeneeded=()=>o.result.createObjectStore(STORE,{keyPath:"key"});return new Promise<IDBDatabase>((resolve,reject)=>{let blocked=false;o.onblocked=()=>{blocked=true;reject(Error("Session tools upgrade blocked"));};o.onerror=()=>reject(o.error);o.onsuccess=()=>{if(blocked)o.result.close();else resolve(o.result);};});};const db=repository?null:await openDb();const close=()=>{closed=true;db?.close();};if(db)db.onversionchange=close;
 const active=()=>{if(closed)fail("session","Session tools store closed");};
 const row=(v:unknown):Row=>{if(v===undefined)return {key,state:structuredClone(initial),undo:null,receipts:[]};const r=obj(v,["key","state","undo","receipts"],"session/row") as unknown as Row;if(r.key!==key||!Array.isArray(r.receipts)||r.receipts.length>TOOL_LIMITS.receipts)fail("session","Invalid stored row");const state=validateState(r.state,context);guardState?.(state);const receipts=r.receipts.map(x=>{const o=obj(x,["id","digest","version"],"receipt");if(typeof o.digest!=="string"||!/^[a-f0-9]{64}$/.test(o.digest))fail("receipt","Invalid digest");return {id:id(o.id,"receipt"),digest:o.digest,version:integer(o.version,"receipt",1,state.version)};});if(new Set(receipts.map(x=>x.id)).size!==receipts.length)fail("receipt","Duplicate request ID");let undo:Undo|null=null;if(r.undo!==null){const o=obj(r.undo,["version","values"],"undo"),variables=definition(context.adventure).variables,values=obj(o.values,variables.map(v=>v.id),"undo");if(o.version!==state.version||state.history.at(-1)?.kind!=="trigger"||state.history.at(-1)?.version!==state.version||state.history.at(-1)?.requests.length!==0)fail("undo","Invalid preimage");undo={version:state.version,values:Object.fromEntries(variables.map(v=>[v.id,typedValue(values[v.id],v,"undo")]))};}return {key,state,receipts,undo};};
 async function diskRow(){if(!repository)throw Error("Disk repository unavailable");const snapshot=await repository.read(diskKey);if(snapshot.recovered)throw Error("Explicit tool recovery required");return {snapshot,value:snapshot.bytes?parseStrictJson(snapshot.bytes,"tools"):undefined}}
 async function read():Promise<ToolSession>{active();if(repository)return row((await diskRow()).value).state;return tx(db!,"readonly",(s,done,abort)=>request(s.get(key),v=>done(row(v).state),abort));}
 async function mutate<T>(operation:(r:Row,exists:boolean)=>{row?:Row;result:T},timing?:LocalToolTiming):Promise<T>{
  active();const start=timing?performance.now():0;let last=start;
  const mark=(phase:"read"|"row"|"transition"|"write"|"commit")=>{if(timing){const now=performance.now();timing[phase]+=now-last;last=now;}};
  if(repository){const {snapshot,value}=await diskRow();mark("read");const current=row(value);mark("row");const out=operation(current,value!==undefined);mark("transition");if(out.row){active();await repository.commit(diskKey,snapshot,encode(out.row));mark("write");mark("commit")}return out.result}
  const result=await tx<T>(db!,"readwrite",(s,done,abort)=>request(s.get(key),v=>{
   mark("read");const current=row(v);mark("row");const out=operation(current,v!==undefined);mark("transition");
   if(!out.row){done(out.result);return;}
   const write=()=>request(s.put(out.row!),()=>{mark("write");done(out.result);},abort);
   if(v===undefined)request(s.count(),n=>{if(n>=TOOL_LIMITS.sessions)fail("session","Session quota reached; export existing sessions before clearing application data");write();},abort);else write();
  },abort));mark("commit");return result;
 }
 async function apply(raw:ToolCommand):Promise<ToolReceipt>{
  active();const start=observe?performance.now():0,timing:LocalToolTiming|undefined=observe?{validate:0,digest:0,read:0,row:0,transition:0,write:0,commit:0,total:0}:undefined;
  const command=validateCommand(raw,context.adventure),payload=encode(command);if(payload.length>TOOL_LIMITS.stateBytes)fail("command","Command exceeds limit");
  if(timing)timing.validate=performance.now()-start;
  const digest=await digestBytes(payload);
  if(timing)timing.digest=performance.now()-start-timing.validate;
  // Fingerprint the original reviewed request. A later changed live version
  // cannot invalidate a previously committed receipt or recalculate its total.
  let resolved=command,reviewError:unknown,reviewFailed=false;
  if(command.action.kind==="initiative-set"&&command.action.review){try{if(!resolveReview)fail("initiative","Live authority required");const action=await resolveReview(command.action);if(action.review)fail("initiative","Unresolved reviewed roll");resolved={...command,action};}catch(e){reviewFailed=true;reviewError=e;}}
  const receipt=await mutate<ToolReceipt>(r=>{
   const prior=r.receipts.find(x=>x.id===command.requestId);if(prior){if(prior.digest!==digest)fail("requestId","Request ID reused with different payload");return {result:{kind:"duplicate",version:prior.version,state:r.state}};}
   if(r.state.version!==command.expectedVersion)return {result:{kind:"conflict",version:r.state.version,state:r.state}};
   if(reviewFailed)throw reviewError;
   const result=transition(context,r.state,resolved,r.undo);if(result.kind==="condition-failed")return {result};
   guardState?.(result.state);const next={key,state:result.state,undo:result.undo,receipts:[...r.receipts,{id:command.requestId,digest,version:result.state.version}].slice(-TOOL_LIMITS.receipts)};
   return {row:next,result:{kind:"applied",version:next.state.version,state:next.state}};
  },timing);
  if(timing){timing.total=performance.now()-start;try{observe?.(timing);}catch{/* Diagnostics cannot turn a committed receipt into an error. */}}
  return receipt;
 }
 function lifecycle(expectedVersion:number,archived:boolean){return mutate<ToolSession>(r=>{if(r.state.version!==expectedVersion)fail("session","Stale version");if(r.state.archived===archived)return {result:r.state};const state={...r.state,archived,version:integer(r.state.version+1,"version",1,Number.MAX_SAFE_INTEGER-1)};return {row:{...r,state,undo:null},result:state};});}
 return {get:read,apply,async prepareForcedCharacterRemoval(character,slots){
  active();if(!repository)throw Error("Selected Master directory required");
  const {snapshot,value}=await diskRow();if(value===undefined)return null;
  const prior=row(value),state=structuredClone(prior.state);let count=0;
  for(const tool of state.tools)if(tool.kind==="initiative"){
   const current=tool.entries[tool.turn]?.id,entries=tool.entries.filter(entry=>!(entry.liveSlotId&&slots.has(entry.liveSlotId))&&!(entry.character?.id===character.id&&entry.character.revision===character.revision));
   const removed=tool.entries.length-entries.length;if(!removed)continue;
   count+=removed;tool.entries=entries;const index=entries.findIndex(entry=>entry.id===current);tool.turn=index<0?0:index;
  }
  if(!count)return null;
  // A maintenance edit is versioned, invalidates undo, and retains existing receipts, clocks and journals.
  state.version=integer(state.version+1,"version",1,Number.MAX_SAFE_INTEGER-1);
  state.history=[...state.history,{version:state.version,at:Date.now(),kind:"initiative-set" as const,label:"Remove deleted character revision",override:false,requests:[]}].slice(-TOOL_LIMITS.history);
  const next=validateState(state,context),payload=encode(row({key,state:next,undo:null,receipts:prior.receipts}));
  return {key:diskKey,expected:snapshot,bytes:payload,count};
 },async exportMigrationRow(){active();if(repository){const {snapshot,value}=await diskRow();if(value===undefined)return null;row(value);return snapshot.bytes;}return tx<Uint8Array|null>(db!,"readonly",(s,done,abort)=>request(s.get(key),v=>done(v===undefined?null:encode(row(v))),abort));},async exists(){active();if(repository)return (await diskRow()).value!==undefined;return tx<boolean>(db!,"readonly",(s,done,abort)=>request(s.get(key),v=>done(v!==undefined),abort));},initialize(){return mutate<ToolSession>((r,exists)=>({...(exists?{}:{row:r}),result:r.state}));},async restoreFresh(bytes){active();if(bytes.length>TOOL_LIMITS.backupBytes)fail("backup","Backup exceeds limit");const raw=obj(parseStrictJson(bytes,"backup"),["format","schemaVersion","state","digest"],"backup");const st=raw.state as ToolSession;const old=await parseToolBackup(bytes,{...context,sessionId:st.scope.sessionId});const state=validateState({...old,scope:initial.scope},context);guardState?.(state);return mutate<ToolSession>((r,exists)=>{if(exists)fail("backup","Fresh target required");return {row:{...r,state,undo:null,receipts:[]},result:state};});},archive:v=>lifecycle(v,true),reopen:v=>lifecycle(v,false),async exportBackup(){return makeToolBackup(await read());},async restoreBackup(file:PackageFile,expectedVersion:number){active();const restored=await parseToolBackup(await readBounded(file,TOOL_LIMITS.backupBytes),context);guardState?.(restored);return mutate<ToolSession>(r=>{if(r.state.version!==expectedVersion)fail("backup","Stale version");const state={...restored,version:integer(Math.max(r.state.version,restored.version)+1,"version",1,Number.MAX_SAFE_INTEGER-1)};return {row:{key,state,undo:null,receipts:r.receipts},result:state};});},close};
}

/** Explicit per-scope legacy migration including validated receipts/undo. No legacy deletion. */
function canonicalMigrationValue(value:unknown):string {return JSON.stringify(value,(_key,v:unknown)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);}
export async function migrateSessionToolsToDirectory(context:ToolContext,repository:DirectoryRepository,reviewedRow?:unknown){const legacy=await openSessionTools(context);try{const bytes=await legacy.exportMigrationRow();if(!bytes)throw Error("No persisted legacy session");if(reviewedRow!==undefined&&canonicalMigrationValue(reviewedRow)!==canonicalMigrationValue(parseStrictJson(bytes,"legacy tools migration")))throw Error("Legacy tool key or stored payload differs from reviewed row");const c=normalizedContext(context),key="tools-"+await digestBytes(encode(initialToolSession(c).scope)),before=await repository.read(key);if(before.generation!==0||before.recovered)throw Error("Migration destination not empty");const saved=await repository.commit(key,before,bytes),reopened=await openSessionTools(c,undefined,repository);try{if(!await reopened.exists())throw Error("Migrated row missing");await reopened.get();return {generation:saved.generation,version:(await reopened.get()).version}}finally{reopened.close()}}finally{legacy.close()}}
