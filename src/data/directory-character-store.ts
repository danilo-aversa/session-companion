import {sameDiskPreimage,type DirectoryRepository,type DiskSnapshot} from "./directory-repository.ts";
import {type CharacterStore,type CharacterRecord,type CharacterKey,type CharacterScope,type CharacterAction,type CharacterSession,type CharacterSummary,CHARACTER_LIMITS,characterKey,characterScopeKey} from "../domain/character/contracts.ts";
import {importCharacterBytes,nativeBytes,originalBytes,parseCharacterJson,sameCharacterImport} from "../domain/character/importer.ts";
import {initialCharacterSession,reduceCharacterSession,validateCharacterSession} from "../domain/character/session.ts";
import {keyValue,scopeValue,exact,invalid,id} from "../domain/character/validate.ts";
import {makeCharacterBackup,parseCharacterBackup} from "./character-store.ts";
import {reject} from "../domain/adventure/contracts.ts";
import {parseStrictJson} from "../domain/adventure/json.ts";
import {characterSourceDigest,sameImmutableCharacter,preserveImmutableRevisions} from "../domain/character/source-identity.ts";
import {prepareSessionCopy,type SessionCopyRequest} from "../domain/character/session-transfer.ts";
import {readBounded} from "../domain/adventure/zip.ts";
import {prepareForcedPartyRemoval} from "./campaign-parties.ts";
const KEY="characters",enc=new TextEncoder();
const summary=(r:CharacterRecord):CharacterSummary=>({id:r.source.id,revision:r.source.revision,name:r.source.name,digest:r.digest,origin:r.origin,warnings:r.diagnostics.length});
type Data={clock:number;records:CharacterRecord[];sessions:CharacterSession[]};
async function decode(bytes:Uint8Array|null):Promise<Data>{if(!bytes)return {clock:0,records:[],sessions:[]};const o=exact(parseCharacterJson(bytes,CHARACTER_LIMITS.backup+1024),["clock","backup"],"directory characters");if(typeof o.clock!=="number"||!Number.isSafeInteger(o.clock)||o.clock<0)invalid("clock","Invalid directory clock");const clock=o.clock,parsed=await parseCharacterBackup(enc.encode(JSON.stringify(o.backup)));if(parsed.sessions.some(s=>s.version>clock))invalid("clock","Session version exceeds directory clock");return {clock,...parsed}}
export {decode as decodeDirectoryCharacters};
async function encode(data:Data){const backup=JSON.parse(new TextDecoder().decode(await makeCharacterBackup(data.records,data.sessions)));return enc.encode(JSON.stringify({clock:data.clock,backup}))}
function next(data:Data,min=0){const v=Math.max(data.clock+1,min);if(!Number.isSafeInteger(v)||v>=Number.MAX_SAFE_INTEGER-1)invalid("clock","Revision clock exhausted");data.clock=v;return v}
function required(data:Data,key:CharacterKey){const r=data.records.find(r=>characterKey(r.source)===characterKey(keyValue({id:key.id,revision:key.revision})));if(!r)reject("CHARACTER_NOT_FOUND","archive","Character revision not found");return r}
export async function openDirectoryCharacterStore(repo:DirectoryRepository):Promise<CharacterStore>{
 let closed=false;
 let cache:{disk:DiskSnapshot;data:Data}|null=null;
 const equalBytes=(a:Uint8Array|null,b:Uint8Array|null)=>a===b||!!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);
 const active=()=>{if(closed)throw Error("Character store closed")};
 async function read(){active();const disk=await repo.read(KEY);active();if(cache&&sameDiskPreimage(cache.disk,disk)&&equalBytes(cache.disk.bytes,disk.bytes))return {disk,data:cache.data};const data=await decode(disk.bytes);active();cache={disk,data};return {disk,data}}
 async function mutate<T>(fn:(data:Data)=>Promise<{value:T;changed:boolean}>){const {disk,data:prior}=await read();if(disk.recovered)throw Error("Explicit character recovery required");const data:Data={clock:prior.clock,records:[...prior.records],sessions:[...prior.sessions]};const out=await fn(data);if(out.changed){active();const committed=await repo.commit(KEY,disk,await encode(data));active();cache={disk:committed,data};}return structuredClone(out.value)}
 // Destructive archive edits must not race the exclusive live authority or discard its canonical references.
 async function withArchiveLock<T>(work:()=>Promise<T>):Promise<T>{
  if(!navigator.locks)throw Error("Exclusive character archive lock unavailable");
  return navigator.locks.request("session-companion-lan-host-v1",{ifAvailable:true,mode:"exclusive"},async lock=>{
   if(!lock)throw Error("The character archive is locked by another Master or a Host operation still finishing. Close other Master tabs and retry; no character data was changed.");
   active();return work();
  });
 }
 async function preservingBindings<T>(work:(refs:{scope:CharacterScope;digest:string}[])=>Promise<T>):Promise<T>{
  return withArchiveLock(async()=>{
   const disk=await repo.read("live-authority");if(disk.recovered)throw Error("Recover the live authority before modifying character records.");
   const rows=disk.bytes?parseStrictJson(disk.bytes,"live authority references"):[];
   if(!Array.isArray(rows)||rows.length>12)throw Error("Invalid live authority references");
   const refs:{scope:CharacterScope;digest:string}[]=[];
   for(const row of rows){if(!row||typeof row!=="object"||Array.isArray(row))throw Error("Invalid live authority row");const bindings=(row as Record<string,unknown>).bindings??[];if(!Array.isArray(bindings)||bindings.length>64)throw Error("Invalid canonical bindings");for(const binding of bindings){const state=(binding as {state?:{scope?:unknown;digest?:unknown}})?.state;if(!state||typeof state.digest!=="string"||! /^[a-f0-9]{64}$/.test(state.digest))throw Error("Invalid canonical binding");refs.push({scope:scopeValue(state.scope),digest:state.digest})}}
   return work(refs);
  });
 }
 async function state(raw:CharacterScope,action?:{version:number;action:CharacterAction},create=false){const scope=scopeValue(raw),fn=async(data:Data)=>{const r=required(data,scope),old=data.sessions.find(s=>characterScopeKey(s.scope)===characterScopeKey(scope)),base=old?validateCharacterSession(r,old,scope):initialCharacterSession(r,scope);if(!action&&(!create||old))return {value:base,changed:false};if(action&&(!old||base.version!==action.version))reject("CHARACTER_CONFLICT","session","Open current session before applying");const value=action?reduceCharacterSession(r,base,action.action,scope):base;value.version=next(data,base.version+1);if(old)data.sessions[data.sessions.indexOf(old)]=value;else data.sessions.push(value);return {value,changed:true}};
 return action||create?mutate(fn):(await fn((await read()).data)).value}
 await read();
 return {
 async list(){return (await read()).data.records.map(summary).sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id)||a.revision.localeCompare(b.revision))},
 async importCharacter(file,options){const record=await importCharacterBytes(await readBounded(file,CHARACTER_LIMITS.file),options);initialCharacterSession(record,{id:record.source.id,revision:record.source.revision,sessionId:"validation"});return mutate<{status:"imported"|"unchanged";record:CharacterRecord}>(async data=>{const old=data.records.find(r=>characterKey(r.source)===characterKey(record.source));if(old){if(!sameCharacterImport(old,record))reject("CHARACTER_CONFLICT","archive","Immutable revision differs");return {value:{status:"unchanged",record:old},changed:false}}data.records.push(record);return {value:{status:"imported",record},changed:true}})},
 async get(key){const k=characterKey(keyValue(key));return structuredClone((await read()).data.records.find(r=>characterKey(r.source)===k))},
 async exportCharacter(key){return nativeBytes(required((await read()).data,key).source)},
 async exportOriginal(key){return originalBytes(required((await read()).data,key))},
 async remove(key,digest){await preservingBindings(refs=>mutate(async data=>{const r=required(data,key);if(r.digest!==digest)reject("CHARACTER_CONFLICT","archive","Revision changed");if(refs.some(ref=>characterKey(ref.scope)===characterKey(r.source)))throw Error("This character revision is still referenced by a saved live session. Remove it from the live party if that session is active. Historical session references remain protected; no character data was deleted.");data.records=data.records.filter(x=>x!==r);data.sessions=data.sessions.filter(s=>characterKey(s.scope)!==characterKey(r.source));return {value:undefined,changed:true}}))},
 async forceRemove(key,digest){return withArchiveLock(async()=>{
  const {disk,data}=await read();if(disk.recovered)throw Error("Explicit character recovery required");
  const record=required(data,key);if(record.digest!==digest)reject("CHARACTER_CONFLICT","archive","Revision changed");
  const live=await repo.read("live-authority");if(live.recovered)throw Error("Recover the live authority before modifying character records.");
  const {prepareForcedLiveCharacterRemoval,verifyCanonicalRecoveryPair}=await import("./lan-authority.ts");
  await verifyCanonicalRecoveryPair(live.bytes,disk.bytes);
  const target=keyValue({id:key.id,revision:key.revision}),targetKey=characterKey(target);
  const sessions=data.sessions.filter(s=>characterKey(s.scope)!==targetKey),savedStates=data.sessions.length-sessions.length;
  const next={clock:data.clock,records:data.records.filter(r=>characterKey(r.source)!==targetKey),sessions};
  const archiveBytes=await encode(next);
  const plan=await prepareForcedLiveCharacterRemoval(repo,live,target,digest),parties=await prepareForcedPartyRemoval(repo,target);
  await verifyCanonicalRecoveryPair(plan.bytes??live.bytes,archiveBytes);
  // All validation completes before the first write. Each commit is guarded by
  // its reviewed preimage. Delete the archive last: any interrupted prefix
  // leaves the source available, not an unreadable live authority.
  const confirmed:{key:string;snapshot:DiskSnapshot}[]=[];
  let attempted=false;
  try{
   for(const tool of plan.tools){active();attempted=true;confirmed.push({key:tool.key,snapshot:await repo.commit(tool.key,tool.expected,tool.bytes)});}
   if(parties.bytes){active();attempted=true;confirmed.push({key:parties.key,snapshot:await repo.commit(parties.key,parties.expected,parties.bytes)});}
   let liveHead=live;
   if(plan.bytes){active();attempted=true;liveHead=await repo.commit("live-authority",live,plan.bytes);}
   for(const item of confirmed)if(!sameDiskPreimage(item.snapshot,await repo.read(item.key)))throw Error("Saved party or initiative changed; review again.");
   const current=await repo.read("live-authority");if(!sameDiskPreimage(liveHead,current)||!equalBytes(liveHead.bytes,current.bytes))throw Error("Live authority changed; review again.");
   active();attempted=true;const committed=await repo.commit(KEY,disk,archiveBytes);cache={disk:committed,data:next};
   return {liveSessions:plan.liveSessions,parties:parties.count,initiativeEntries:plan.initiativeEntries,savedStates};
  }catch(e){cache=null;if(!attempted)throw e;throw Error("Forced deletion was interrupted. Some party or initiative references may already have been removed. Reopen Characters and retry if the revision is still present. "+(e instanceof Error?e.message:"Commit not confirmed."));}
 });},
 async readParty(sessionId){const sid=id(sessionId,"party/sessionId"),data=(await read()).data;return data.sessions.filter(s=>s.scope.sessionId===sid).map(s=>({summary:summary(required(data,s.scope)),state:validateCharacterSession(required(data,s.scope),s,s.scope)})).sort((a,b)=>a.summary.name.localeCompare(b.summary.name)||a.summary.id.localeCompare(b.summary.id)||a.summary.revision.localeCompare(b.summary.revision))},
 async listSessions(key){const k=characterKey(keyValue(key));return (await read()).data.sessions.filter(s=>characterKey(s.scope)===k).map(s=>s.scope)},
 openSession:s=>state(s,undefined,true),getSession:s=>state(s),apply:(s,version,action)=>state(s,{version,action}),
 async exportBackup(){const {data}=await read();return makeCharacterBackup(data.records,data.sessions)},
 async saveSessionCopy(request:SessionCopyRequest){const copy=structuredClone(request),scope=scopeValue(copy.target);return mutate(async data=>{const record=required(data,scope);if(await characterSourceDigest(record)!==copy.sourceDigest)invalid("session","Normalized source revision changed");const old=data.sessions.find(s=>characterScopeKey(s.scope)===characterScopeKey(scope)),result=prepareSessionCopy(record,copy,old);if(!result.changed)return {value:result.state,changed:false};const value={...result.state,version:next(data,(old?.version??0)+1)};if(old)data.sessions[data.sessions.indexOf(old)]=value;else data.sessions.push(value);return {value,changed:true};});},
 async restoreBackup(file){const staged=await parseCharacterBackup(await readBounded(file,CHARACTER_LIMITS.backup));await preservingBindings(refs=>mutate(async data=>{preserveImmutableRevisions(data.records,staged.records);for(const ref of refs){const old=required(data,ref.scope),incoming=staged.records.find(r=>characterKey(r.source)===characterKey(ref.scope));if(old.digest!==ref.digest||!incoming||!sameImmutableCharacter(old,incoming))throw Error("Backup would remove or replace a character revision referenced by a saved live session.");}next(data,Math.max(0,...staged.sessions.map(s=>s.version))+1);data.records=staged.records;data.sessions=staged.sessions.map(s=>({...s,version:next(data)}));return {value:undefined,changed:true}}))},
 close(){closed=true;cache=null}
 }
}
export async function migrateCharactersToDirectory(legacy:CharacterStore,repo:DirectoryRepository,reviewedBytes?:Uint8Array){const current=await repo.read(KEY);if(current.generation!==0||current.recovered)throw Error("Migration destination not empty");const parsed=await parseCharacterBackup(reviewedBytes??await legacy.exportBackup()),clock=Math.max(0,...parsed.sessions.map(s=>s.version));const result=await repo.commit(KEY,current,await encode({clock,...parsed}));const verified=await decode(result.bytes);return {records:verified.records.length,sessions:verified.sessions.length,generation:result.generation}}
