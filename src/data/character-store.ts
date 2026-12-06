import {type CharacterStore,type CharacterRecord,type CharacterKey,type CharacterScope,type CharacterSession,type CharacterAction,type CharacterFile,type FoundryOptions,type CharacterSummary,type CharacterPartyMember,CHARACTER_LIMITS,characterKey,characterScopeKey} from "../domain/character/contracts.ts";
import {importCharacterBytes,parseCharacterJson,nativeBytes,originalBytes,sameCharacterImport} from "../domain/character/importer.ts";
import {initialCharacterSession,validateCharacterSession,reduceCharacterSession} from "../domain/character/session.ts";
import {keyValue,scopeValue,exact,arr,object,invalid,id} from "../domain/character/validate.ts";
import {reject} from "../domain/adventure/contracts.ts";
import {characterSourceDigest,sameImmutableCharacter,preserveImmutableRevisions} from "../domain/character/source-identity.ts";
import {prepareSessionCopy,type SessionCopyRequest} from "../domain/character/session-transfer.ts";
const ARCHIVE="archive",SESSIONS="sessions",META="meta",DB="session-companion-character";
type Entry={key:string;record:CharacterRecord};type SessionEntry={key:string;archiveKey:string;state:CharacterSession};
const summary=(r:CharacterRecord):CharacterSummary=>({id:r.source.id,revision:r.source.revision,name:r.source.name,digest:r.digest,origin:r.origin,warnings:r.diagnostics.length});
const encoder=new TextEncoder();
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
async function readFile(file:CharacterFile,max:number){if(!Number.isSafeInteger(file.size)||file.size<=0||file.size>max)invalid("file","File size outside limits");const b=new Uint8Array(await file.arrayBuffer());if(b.length!==file.size)invalid("file","File changed during read");return b;}
function bounds(records:CharacterRecord[],sessions:CharacterSession[]){if(records.length>CHARACTER_LIMITS.records||sessions.length>CHARACTER_LIMITS.sessions)invalid("backup","Archive/session count limit");if(records.reduce((n,r)=>n+encoder.encode(JSON.stringify(r)).length,0)>CHARACTER_LIMITS.archiveBytes)invalid("archive","Archive byte budget exceeded");for(const state of sessions)sessionSize(state);}
function sessionSize(state:CharacterSession){if(encoder.encode(JSON.stringify(state)).length>CHARACTER_LIMITS.sessionBytes)invalid("session","Session serialized byte budget exceeded");}
export async function makeCharacterBackup(records:CharacterRecord[],sessions:CharacterSession[]):Promise<Uint8Array>{
 bounds(records,sessions);const bytes=encoder.encode(JSON.stringify({format:"session-companion-character-backup",schemaVersion:1,records,sessions}));if(bytes.length>CHARACTER_LIMITS.backup)invalid("backup","Backup size limit");return bytes;
}
export async function parseCharacterBackup(bytes:Uint8Array):Promise<{records:CharacterRecord[];sessions:CharacterSession[]}>{
 const raw=exact(parseCharacterJson(bytes,CHARACTER_LIMITS.backup),["format","schemaVersion","records","sessions"],"backup");if(raw.format!=="session-companion-character-backup"||raw.schemaVersion!==1)invalid("backup","Unsupported backup version");
 const records:CharacterRecord[]=[],byKey=new Map<string,CharacterRecord>();
 for(const [i,v] of arr(raw.records,"backup/records",CHARACTER_LIMITS.records).entries()){
  const p="backup/records/"+i,o=exact(v,["source","digest","original","origin","diagnostics"],p),source=object(o.source,p+"/source");if(o.origin!=="native"&&o.origin!=="foundry")invalid(p,"Unsupported source origin");
  // Original may contain arbitrary non-executed Foundry HTML. Validate bytes, never render it.
  if(typeof o.original!=="string"||o.original.length>CHARACTER_LIMITS.file)invalid(p+"/original","Original size limit");
  const opts:FoundryOptions|undefined=o.origin==="foundry"?{...keyValue({id:source.id,revision:source.revision}),rules:"2024"}:undefined;
  const original=encoder.encode(o.original);const historicalMode=source.schemaVersion===2?(Object.hasOwn(source,"gameplay")?(object(source.gameplay,p+"/source/gameplay").version===3?"complete-gameplay-v3":object(source.gameplay,p+"/source/gameplay").version===2?"complete-gameplay-v2":"complete-gameplay"):Object.hasOwn(source,"reviewedModifiers")?"complete-effects":Object.hasOwn(source,"movementProfile")?"complete-movement":Object.hasOwn(source,"slotProfile")?"complete-slots":Object.hasOwn(source,"checks")?"complete-checks":Object.hasOwn(source,"combat")?"complete":Object.hasOwn(source,"play")?"play":"extended"):"current";
  const matches=(candidate:CharacterRecord)=>candidate.origin===o.origin&&candidate.digest===o.digest&&equal(candidate.source,o.source)&&equal(candidate.diagnostics,o.diagnostics);
  // Reconstruct from the exact original using known normalization modes only.
  // Earlier gameplay archives must remain byte/field-identical, never silently upgraded.
  let r:CharacterRecord|undefined;
  const modes=[...(historicalMode==="complete-gameplay-v3"?["complete-gameplay-v4" as const]:[]),historicalMode,...(o.origin==="foundry"?["legacy" as const]:[])] as const;
  for(const mode of modes){try{const candidate=await importCharacterBytes(original,opts,mode);if(matches(candidate)){r=candidate;break;}}catch{/* try only the other known historical normalizations */}}
  if(!r)invalid(p,"Original, normalized source or diagnostics differ");sessionSize(initialCharacterSession(r,{id:r.source.id,revision:r.source.revision,sessionId:"preflight"}));const k=characterKey(r.source);if(byKey.has(k))invalid(p,"Duplicate archive revision");byKey.set(k,r);records.push(r);
 }
 const sessions:CharacterSession[]=[],seen=new Set<string>();for(const v of arr(raw.sessions,"backup/sessions",CHARACTER_LIMITS.sessions)){const o=object(v,"backup/session"),scope=scopeValue(o.scope),k=characterScopeKey(scope),r=byKey.get(characterKey(scope));if(!r||seen.has(k))invalid("backup/session","Orphan or duplicate session");seen.add(k);sessions.push(validateCharacterSession(r,v,scope));}
 bounds(records,sessions);return {records,sessions};
}
export async function openCharacterStore(repository?:import('./directory-repository.ts').DirectoryRepository):Promise<CharacterStore>{
 if(repository){const {openDirectoryCharacterStore}=await import('./directory-character-store.ts');return openDirectoryCharacterStore(repository)}
 const opening=indexedDB.open(DB,1);opening.onupgradeneeded=()=>{opening.result.createObjectStore(ARCHIVE,{keyPath:"key"});const s=opening.result.createObjectStore(SESSIONS,{keyPath:"key"});s.createIndex("archiveKey","archiveKey");opening.result.createObjectStore(META);};
 const db=await new Promise<IDBDatabase>((ok,fail)=>{let blocked=false;opening.onerror=()=>fail(opening.error);opening.onblocked=()=>{blocked=true;fail(Error("Character database blocked"));};opening.onsuccess=()=>{if(blocked)opening.result.close();else ok(opening.result);};});db.onversionchange=()=>db.close();
 // Schedule dependent IDB requests synchronously inside request success handlers.
 function tx<T>(mode:IDBTransactionMode,run:(a:IDBObjectStore,s:IDBObjectStore,done:(v:T)=>void,guard:(f:()=>void)=>()=>void,meta:IDBObjectStore)=>void):Promise<T>{
  return new Promise((resolve,fail)=>{const t=db.transaction([ARCHIVE,SESSIONS,META],mode),a=t.objectStore(ARCHIVE),s=t.objectStore(SESSIONS);let result:T,completed=false,error:unknown;
   const done=(v:T)=>{result=v;completed=true;};const guard=(f:()=>void)=>()=>{try{f();}catch(e){error=e;try{t.abort();}catch{/* Already aborted */}}};
   t.oncomplete=()=>completed?resolve(result):fail(Error("Missing transaction result"));t.onabort=()=>fail(error??t.error??Error("Character transaction aborted"));guard(()=>run(a,s,done,guard,t.objectStore(META)))();
  });
 }
 function get(key:CharacterKey):Promise<CharacterRecord|undefined>{const k=characterKey(keyValue(key));return tx("readonly",(a,_s,done,guard)=>{const q=a.get(k);q.onsuccess=guard(()=>done((q.result as Entry|undefined)?.record));});}
 function requireRecord(r:CharacterRecord|undefined){if(!r)reject("CHARACTER_NOT_FOUND","archive","Character revision not found");return r;}
 function allocate(meta:IDBObjectStore,min:number,guard:(f:()=>void)=>()=>void,done:(v:number)=>void){const q=meta.get("clock");q.onsuccess=guard(()=>{const old=q.result??0;if(!Number.isSafeInteger(old)||old<0)invalid("session","Invalid persisted clock");const next=Math.max(old+1,min);if(!Number.isSafeInteger(next)||next>=Number.MAX_SAFE_INTEGER-1)invalid("session","Revision clock exhausted");meta.put(next,"clock");done(next);});}
 function state(scope:CharacterScope,action?:{version:number;action:CharacterAction},create=false):Promise<CharacterSession>{
  const sc=scopeValue(scope),k=characterScopeKey(sc),ak=characterKey(sc);
  return tx(action||create?"readwrite":"readonly",(a,s,done,guard,meta)=>{const q=a.get(ak);q.onsuccess=guard(()=>{const r=requireRecord((q.result as Entry|undefined)?.record),p=s.get(k);p.onsuccess=guard(()=>{const old=(p.result as SessionEntry|undefined)?.state,base=old?(action?old:validateCharacterSession(r,old,sc)):initialCharacterSession(r,sc);
   if(!action&&(!create||old)){done(base);return;}if(action&&!old)reject("CHARACTER_CONFLICT","session","Open a persisted session before editing");
   if(action&&base.version!==action.version)reject("CHARACTER_CONFLICT","session","Session changed; reload before applying");
   const next=action?reduceCharacterSession(r,base,action.action,sc):base;
   const save=()=>allocate(meta,base.version+1,guard,version=>{next.version=version;sessionSize(next);s.put({key:k,archiveKey:ak,state:next});done(next);});
   if(old)save();else{const count=s.count();count.onsuccess=guard(()=>{if(count.result>=CHARACTER_LIMITS.sessions)invalid("session","Session count limit");save();});}
  });});});
 }

 return {
 list:()=>tx("readonly",(a,_s,done,guard)=>{const q=a.getAll();q.onsuccess=guard(()=>done((q.result as Entry[]).map(e=>summary(e.record)).sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id)||a.revision.localeCompare(b.revision))));}),
 async importCharacter(file,options){const r=await importCharacterBytes(await readFile(file,CHARACTER_LIMITS.file),options);sessionSize(initialCharacterSession(r,{id:r.source.id,revision:r.source.revision,sessionId:"validation"}));const k=characterKey(r.source);
  return tx("readwrite",(a,_s,done,guard)=>{const q=a.getAll();q.onsuccess=guard(()=>{const entries=q.result as Entry[],old=entries.find(x=>x.key===k);if(old){if(!sameCharacterImport(old.record,r))reject("CHARACTER_CONFLICT","archive","Same revision has different source; choose a new revision");done({status:"unchanged",record:old.record});return;}bounds([...entries.map(x=>x.record),r],[]);a.add({key:k,record:r});done({status:"imported",record:r});});});},
 get,async exportCharacter(k){return nativeBytes(requireRecord(await get(k)).source);},async exportOriginal(k){return originalBytes(requireRecord(await get(k)));},
 remove(key,expectedDigest){const k=characterKey(keyValue(key));return tx("readwrite",(a,s,done,guard)=>{const q=a.get(k);q.onsuccess=guard(()=>{const r=requireRecord((q.result as Entry|undefined)?.record);if(r.digest!==expectedDigest)reject("CHARACTER_CONFLICT","archive","Revision changed; reload before deleting");const keys=s.index("archiveKey").getAllKeys(k);keys.onsuccess=guard(()=>{for(const key of keys.result)s.delete(key);a.delete(k);done(undefined);});});});},
 readParty(sessionId){const sid=id(sessionId,"party/sessionId");return tx<CharacterPartyMember[]>("readonly",(a,s,done,guard)=>{
  const q=s.getAll(),p=a.getAll();let sessions:SessionEntry[]|undefined,records:Entry[]|undefined;
  const finish=()=>{if(!sessions||!records)return;const byKey=new Map(records.map(e=>[e.key,e.record]));const members:CharacterPartyMember[]=[];
   for(const entry of sessions){if(entry.state.scope.sessionId!==sid)continue;const r=requireRecord(byKey.get(entry.archiveKey));members.push({summary:summary(r),state:validateCharacterSession(r,entry.state,entry.state.scope)});}
   done(members.sort((x,y)=>x.summary.name.localeCompare(y.summary.name)||x.summary.id.localeCompare(y.summary.id)||x.summary.revision.localeCompare(y.summary.revision)));
  };q.onsuccess=guard(()=>{sessions=q.result as SessionEntry[];finish();});p.onsuccess=guard(()=>{records=p.result as Entry[];finish();});
 });},
 listSessions(key){const k=characterKey(keyValue(key));return tx("readonly",(_a,s,done,guard)=>{const q=s.index("archiveKey").getAll(k);q.onsuccess=guard(()=>done((q.result as SessionEntry[]).map(e=>e.state.scope)));});},
 openSession:scope=>state(scope,undefined,true),getSession:scope=>state(scope),apply:(scope,expectedVersion,action)=>state(scope,{version:expectedVersion,action}),
 async saveSessionCopy(request:SessionCopyRequest){const copy=structuredClone(request),scope=scopeValue(copy.target),k=characterScopeKey(scope),ak=characterKey(scope),reviewed=requireRecord(await get({id:scope.id,revision:scope.revision}));
  if(await characterSourceDigest(reviewed)!==copy.sourceDigest)invalid("session","Normalized source revision changed");
  return tx("readwrite",(a,s,done,guard,meta)=>{const q=a.get(ak);q.onsuccess=guard(()=>{const r=requireRecord((q.result as Entry|undefined)?.record);if(!sameImmutableCharacter(reviewed,r))invalid("session","Normalized source revision changed during copy");const p=s.get(k);p.onsuccess=guard(()=>{const old=(p.result as SessionEntry|undefined)?.state,result=prepareSessionCopy(r,copy,old);if(!result.changed){done(result.state);return;}
   const save=()=>allocate(meta,(old?.version??0)+1,guard,v=>{const state={...result.state,version:v};sessionSize(state);s.put({key:k,archiveKey:ak,state});done(state);});if(old)save();else{const count=s.count();count.onsuccess=guard(()=>{if(count.result>=CHARACTER_LIMITS.sessions)invalid("session","Session count limit");save();});}
  });});});},
 async exportBackup(){const snapshot=await tx<{records:CharacterRecord[];sessions:CharacterSession[]}>("readonly",(a,s,done,guard)=>{const q=a.getAll(),p=s.getAll();let records:CharacterRecord[]|undefined,sessions:CharacterSession[]|undefined;const finish=()=>{if(records&&sessions)done({records,sessions});};q.onsuccess=guard(()=>{records=(q.result as Entry[]).map(x=>x.record);finish();});p.onsuccess=guard(()=>{sessions=(p.result as SessionEntry[]).map(x=>x.state);finish();});});return makeCharacterBackup(snapshot.records,snapshot.sessions);},
 async restoreBackup(file){const staged=await parseCharacterBackup(await readFile(file,CHARACTER_LIMITS.backup));return tx("readwrite",(a,s,done,guard,meta)=>{const current=a.getAll();current.onsuccess=guard(()=>{preserveImmutableRevisions((current.result as Entry[]).map(e=>e.record),staged.records);const min=staged.sessions.reduce((n,v)=>Math.max(n,v.version),0)+1;allocate(meta,min,guard,version=>{s.clear();a.clear();for(const r of staged.records)a.add({key:characterKey(r.source),record:r});for(const state of staged.sessions){state.version=version++;sessionSize(state);s.add({key:characterScopeKey(state.scope),archiveKey:characterKey(state.scope),state});}if(!Number.isSafeInteger(version)||version>=Number.MAX_SAFE_INTEGER-1)invalid("backup","Revision clock exhausted");meta.put(version,"clock");done(undefined);});});});},
 close(){db.close();}
 };
}
