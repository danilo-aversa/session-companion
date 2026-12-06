import {sameDiskPreimage,type DirectoryRepository,type DiskSnapshot} from "./directory-repository.ts";
import {type CharacterStore,type CharacterRecord,type CharacterKey,type CharacterScope,type CharacterAction,type CharacterSession,type CharacterSummary,CHARACTER_LIMITS,characterKey,characterScopeKey} from "../domain/character/contracts.ts";
import {importCharacterBytes,nativeBytes,originalBytes,parseCharacterJson,sameCharacterImport} from "../domain/character/importer.ts";
import {initialCharacterSession,reduceCharacterSession,validateCharacterSession} from "../domain/character/session.ts";
import {keyValue,scopeValue,exact,invalid,id} from "../domain/character/validate.ts";
import {makeCharacterBackup,parseCharacterBackup} from "./character-store.ts";
import {reject} from "../domain/adventure/contracts.ts";
import {prepareSessionCopy,type SessionCopyRequest} from "../domain/character/session-transfer.ts";
import {readBounded} from "../domain/adventure/zip.ts";
const KEY="characters",enc=new TextEncoder();
const summary=(r:CharacterRecord):CharacterSummary=>({id:r.source.id,revision:r.source.revision,name:r.source.name,digest:r.digest,origin:r.origin,warnings:r.diagnostics.length});
type Data={clock:number;records:CharacterRecord[];sessions:CharacterSession[]};
async function decode(bytes:Uint8Array|null):Promise<Data>{if(!bytes)return {clock:0,records:[],sessions:[]};const o=exact(parseCharacterJson(bytes,CHARACTER_LIMITS.backup+1024),["clock","backup"],"directory characters");if(typeof o.clock!=="number"||!Number.isSafeInteger(o.clock)||o.clock<0)invalid("clock","Invalid directory clock");const clock=o.clock,parsed=await parseCharacterBackup(enc.encode(JSON.stringify(o.backup)));if(parsed.sessions.some(s=>s.version>clock))invalid("clock","Session version exceeds directory clock");return {clock,...parsed}}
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
 async function state(raw:CharacterScope,action?:{version:number;action:CharacterAction},create=false){const scope=scopeValue(raw),fn=async(data:Data)=>{const r=required(data,scope),old=data.sessions.find(s=>characterScopeKey(s.scope)===characterScopeKey(scope)),base=old?validateCharacterSession(r,old,scope):initialCharacterSession(r,scope);if(!action&&(!create||old))return {value:base,changed:false};if(action&&(!old||base.version!==action.version))reject("CHARACTER_CONFLICT","session","Open current session before applying");const value=action?reduceCharacterSession(r,base,action.action,scope):base;value.version=next(data,base.version+1);if(old)data.sessions[data.sessions.indexOf(old)]=value;else data.sessions.push(value);return {value,changed:true}};
 return action||create?mutate(fn):(await fn((await read()).data)).value}
 await read();
 return {
 async list(){return (await read()).data.records.map(summary).sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id)||a.revision.localeCompare(b.revision))},
 async importCharacter(file,options){const record=await importCharacterBytes(await readBounded(file,CHARACTER_LIMITS.file),options);initialCharacterSession(record,{id:record.source.id,revision:record.source.revision,sessionId:"validation"});return mutate<{status:"imported"|"unchanged";record:CharacterRecord}>(async data=>{const old=data.records.find(r=>characterKey(r.source)===characterKey(record.source));if(old){if(!sameCharacterImport(old,record))reject("CHARACTER_CONFLICT","archive","Immutable revision differs");return {value:{status:"unchanged",record:old},changed:false}}data.records.push(record);return {value:{status:"imported",record},changed:true}})},
 async get(key){const k=characterKey(keyValue(key));return structuredClone((await read()).data.records.find(r=>characterKey(r.source)===k))},
 async exportCharacter(key){return nativeBytes(required((await read()).data,key).source)},
 async exportOriginal(key){return originalBytes(required((await read()).data,key))},
 async remove(key,digest){await mutate(async data=>{const r=required(data,key);if(r.digest!==digest)reject("CHARACTER_CONFLICT","archive","Revision changed");data.records=data.records.filter(x=>x!==r);data.sessions=data.sessions.filter(s=>characterKey(s.scope)!==characterKey(r.source));return {value:undefined,changed:true}})},
 async readParty(sessionId){const sid=id(sessionId,"party/sessionId"),data=(await read()).data;return data.sessions.filter(s=>s.scope.sessionId===sid).map(s=>({summary:summary(required(data,s.scope)),state:validateCharacterSession(required(data,s.scope),s,s.scope)})).sort((a,b)=>a.summary.name.localeCompare(b.summary.name)||a.summary.id.localeCompare(b.summary.id)||a.summary.revision.localeCompare(b.summary.revision))},
 async listSessions(key){const k=characterKey(keyValue(key));return (await read()).data.sessions.filter(s=>characterKey(s.scope)===k).map(s=>s.scope)},
 openSession:s=>state(s,undefined,true),getSession:s=>state(s),apply:(s,version,action)=>state(s,{version,action}),
 async saveSessionCopy(request:SessionCopyRequest){const copy=structuredClone(request),scope=scopeValue(copy.target);return mutate(async data=>{const record=required(data,scope),old=data.sessions.find(s=>characterScopeKey(s.scope)===characterScopeKey(scope)),result=prepareSessionCopy(record,copy,old);if(!result.changed)return {value:result.state,changed:false};const value={...result.state,version:next(data,(old?.version??0)+1)};if(old)data.sessions[data.sessions.indexOf(old)]=value;else data.sessions.push(value);return {value,changed:true};});},
 async exportBackup(){const {data}=await read();return makeCharacterBackup(data.records,data.sessions)},
 async restoreBackup(file){const staged=await parseCharacterBackup(await readBounded(file,CHARACTER_LIMITS.backup));await mutate(async data=>{next(data,Math.max(0,...staged.sessions.map(s=>s.version))+1);data.records=staged.records;data.sessions=staged.sessions.map(s=>({...s,version:next(data)}));return {value:undefined,changed:true}})},
 close(){closed=true;cache=null}
 }
}
export async function migrateCharactersToDirectory(legacy:CharacterStore,repo:DirectoryRepository,reviewedBytes?:Uint8Array){const current=await repo.read(KEY);if(current.generation!==0||current.recovered)throw Error("Migration destination not empty");const parsed=await parseCharacterBackup(reviewedBytes??await legacy.exportBackup()),clock=Math.max(0,...parsed.sessions.map(s=>s.version));const result=await repo.commit(KEY,current,await encode({clock,...parsed}));const verified=await decode(result.bytes);return {records:verified.records.length,sessions:verified.sessions.length,generation:result.generation}}
