import {checkLiveRevisionCompatibility,exactRevisionPackage,verifyRevisionState} from "./live-revision.ts";
import {timingStart,timingEnd} from "./live-timing.ts";
import type {CharacterKey,CharacterRecord,CharacterStore} from "../domain/character/contracts.ts";
import {openSessionTools} from "./session-tools.ts";
import {CHARACTER_LIMITS,characterKey} from "../domain/character/contracts.ts";
import {createCanonicalBinding,verifyCanonicalSnapshot,prepareCanonicalMutation,readCanonicalDetail,canonicalInitiativeTotal,type CanonicalLiveBinding,type CanonicalSeedMember} from "../domain/character/canonical-live.ts";
import {playerSheetV2} from "../domain/character/player.ts";
import {initialCharacterSession,validateCharacterSession} from "../domain/character/session.ts";
import {openCharacterStore} from "./character-store.ts";
import {equalStateValue} from "../domain/character/session-transfer.ts";
import {characterSourceDigest} from "../domain/character/source-identity.ts";
import type {AdventureIdentity,CommandResult,LiveCommandReply,LiveRevisionReview,GuestCapability,LiveCommand,LiveSeed,LiveSnapshot,OwnerSnapshot,PairRequest,SessionSummary,SnapshotResult} from "../domain/live/contracts.ts";
import {LIVE_LIMITS} from "../domain/live/contracts.ts";
import {validateAdventureIdentity,validateCommand,validateSeed,validateSharedSheet,validateSnapshot,validateSummary,uuid,version,hash} from "../domain/live/validate.ts";
import {text,exact,arr,object,num,scopeValue} from "../domain/character/validate.ts";
import {digestBytes} from "../domain/adventure/zip.ts";
import {makeLiveBackup,parseLiveBackup,verifyLivePackage} from "./live-service.ts";
import {sameDiskPreimage,type DirectoryRepository,type DiskSnapshot} from "./directory-repository.ts";
import {parseStrictJson} from "../domain/adventure/json.ts";
type Receipt={uid:string;id:string;digest:string;version:number};
import {checkPlayerWriteFence,advancePlayerWriteFence,playerWriteAllowed,type PlayerWriteFence} from "../domain/live/player-write-fence.ts";
type Row={id:string;snapshot:OwnerSnapshot;receipts:Receipt[];pending:Record<string,number>;resumes:Record<string,string>;tableGeneration:number;bindings:CanonicalLiveBinding[];playerWrites:PlayerWriteFence};
export type TableAdmissionClaim={memberId?:string;resumeSecret?:string;resumeHash:string;generation:number;newMemberId?:string;replacesMemberId?:string};
const OWNER="00000000-0000-4000-8000-000000000001";
const blank=(v:number)=>({schemaVersion:1 as const,version:v,blackout:true,bounds:null,gridMm:1000,shapes:[]});
const enc=new TextEncoder();
const active=(s:OwnerSnapshot)=>s.status==="active"&&Date.parse(s.expiresAt)>Date.now();
function projected(s:OwnerSnapshot,actor:string):LiveSnapshot|null{
 if(actor===OWNER)return s;
 if(!active(s))return null;
 const m=s.members.find(x=>x.id===actor&&x.status==="approved");if(!m)return null;
 const base={id:s.id,version:s.version,status:"active" as const};
 if(m.capability==="reader")return {...base,capability:"reader",title:s.title,expiresAt:s.expiresAt,adventure:s.adventure,packageReady:s.packageReady};
 if(m.capability==="projection")return {...base,capability:"projection",projection:s.projection};
 const c=s.characters.find(x=>x.assignedMemberId===actor);
 return {...base,capability:"player",character:c?{id:c.id,sheet:c.sheet,...(c.canonical?{canonical:true as const}:{})}:null};
}
function request<T>(db:IDBDatabase,store:string,fn:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 return new Promise((resolve,reject)=>{const tx=db.transaction(store,"readonly");let value:T;const req=fn(tx.objectStore(store));req.onsuccess=()=>{value=req.result};tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(tx.error??Error("LAN storage aborted"));tx.onerror=()=>reject(tx.error??Error("LAN storage failed"));});
}
function put(db:IDBDatabase,row:Row,bytes?:Uint8Array):Promise<void>{
 return new Promise((resolve,reject)=>{const tx=db.transaction(bytes?["sessions","packages"]:["sessions"],"readwrite");tx.objectStore("sessions").put(row);if(bytes)tx.objectStore("packages").put(bytes,row.id);tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error("LAN commit aborted"));tx.onerror=()=>reject(tx.error??Error("LAN commit failed"));});
}
function openDb():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const req=indexedDB.open("session-companion-lan",1);req.onupgradeneeded=()=>{req.result.createObjectStore("sessions",{keyPath:"id"});req.result.createObjectStore("packages")};req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error("LAN database blocked"));});}
function checked(raw:unknown):Row{const source=raw as Record<string,unknown>;const row=exact(source&&typeof source==="object"&&!Array.isArray(source)?{resumes:{},tableGeneration:1,bindings:[],...source}:raw,["id","snapshot","receipts","pending","resumes","tableGeneration","bindings"],"LAN record",["playerWrites"]);const s=validateSnapshot(row.snapshot);if(s.capability!=="owner"||s.id!==row.id||!Array.isArray(row.receipts)||row.receipts.length>20000||!row.pending||typeof row.pending!=="object"||Array.isArray(row.pending))throw Error("Invalid LAN authority");
 const receipts=row.receipts.map(value=>{const r=exact(value,["uid","id","digest","version"],"receipt"),v=version(r.version);if(v>s.version)throw Error("Receipt version");return {uid:uuid(r.uid),id:uuid(r.id),digest:hash(r.digest),version:v}});if(new Set(receipts.map(r=>r.uid+":"+r.id)).size!==receipts.length)throw Error("Duplicate receipt");
 const pending:Record<string,number>={};for(const [mid,expiry] of Object.entries(row.pending)){if(!s.members.some(m=>m.id===uuid(mid)&&m.status==="pending")||typeof expiry!=="number"||!Number.isSafeInteger(expiry))throw Error("Invalid pending invitation");pending[mid]=expiry}
 for(const c of s.characters)if(c.assignedMemberId!==null&&!s.members.some(m=>m.id===c.assignedMemberId&&m.capability==="player"&&m.status==="approved"))throw Error("Invalid assignment");const assigned=s.characters.flatMap(c=>c.assignedMemberId?[c.assignedMemberId]:[]);if(new Set(assigned).size!==assigned.length)throw Error("Duplicate assignment");const resumes:Record<string,string>={};if(!row.resumes||typeof row.resumes!=="object"||Array.isArray(row.resumes))throw Error("Invalid resume credentials");for(const [mid,value] of Object.entries(row.resumes)){if(!s.members.some(m=>m.id===uuid(mid)&&m.status==="approved"))throw Error("Invalid resume member");resumes[mid]=hash(value)}const bindings=arr(row.bindings,"LAN bindings",LIVE_LIMITS.characters).map(v=>{
 const b=exact(v,["schemaVersion","slotId","archiveVersion","state"],"binding"),slotId=uuid(b.slotId),state=object(b.state,"binding/state");
 if(b.schemaVersion!==1||!s.characters.some(c=>c.id===slotId&&c.canonical===true)||enc.encode(JSON.stringify(state)).length>CHARACTER_LIMITS.sessionBytes)throw Error("Invalid canonical binding");
 scopeValue(state.scope);hash(state.digest);const initial=num(b.archiveVersion,"binding/archiveVersion",0,Number.MAX_SAFE_INTEGER-1);
 num(state.version,"binding/state/version",initial,Number.MAX_SAFE_INTEGER-1);
 return v as CanonicalLiveBinding;
 });if(new Set(bindings.map(b=>b.slotId)).size!==bindings.length||s.characters.some(c=>!!c.canonical!==bindings.some(b=>b.slotId===c.id)))throw Error("Canonical binding/slot mismatch");
 return {id:s.id,snapshot:s,receipts,pending,resumes,tableGeneration:version(row.tableGeneration),bindings,playerWrites:checkPlayerWriteFence(row.playerWrites,s)};
}
/** Validate prospective recovered namespaces without another authority or another Web Lock. */
export async function verifyCanonicalRecoveryPair(liveBytes:Uint8Array|null,characterBytes:Uint8Array|null):Promise<void>{
 const raw=liveBytes?parseStrictJson(liveBytes,"live authority recovery"):[];if(!Array.isArray(raw)||raw.length>12)throw Error("Invalid live authority recovery");
 const rows=raw.map(checked);if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error("Duplicate live session");
 const {decodeDirectoryCharacters}=await import("./directory-character-store.ts"),archive=await decodeDirectoryCharacters(characterBytes);
 for(const row of rows)for(const binding of row.bindings){
  const key=characterKey(binding.state.scope),record=archive.records.find(r=>characterKey(r.source)===key&&r.digest===binding.state.digest),slot=row.snapshot.characters.find(c=>c.id===binding.slotId);
  if(!record||!slot)throw Error("Recovered namespaces do not contain the exact canonical character revision. Restore a compatible complete directory backup.");
  verifyCanonicalSnapshot(record,binding,slot.id,slot.sheet);
 }
}
/** Maintenance planning under the exclusive Master lock. No writes or guest access. */
export async function prepareForcedLiveCharacterRemoval(repository:DirectoryRepository,disk:DiskSnapshot,character:CharacterKey,digest:string){
 if(disk.recovered)throw Error("Recover the live authority before deleting characters.");
 const raw=disk.bytes?parseStrictJson(disk.bytes,"live authority character removal"):[];
 if(!Array.isArray(raw)||raw.length>12)throw Error("Invalid live authority index");
 const rows=raw.map(checked);
 if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error("Duplicate live session");
 const tools:{key:string;expected:DiskSnapshot;bytes:Uint8Array;count:number}[]=[];
 let liveSessions=0,initiativeEntries=0;
 for(const row of rows){
  const s=row.snapshot,bindings=row.bindings.filter(b=>characterKey(b.state.scope)===characterKey(character));
  if(bindings.some(b=>b.state.digest!==digest))throw Error("Saved character digest differs; recover the archive first");
  const slots=new Set(bindings.map(b=>b.slotId));
  const identity=s.stateAdventure??s.adventure,scope={id:identity.id,revision:identity.revision,sessionId:s.id};
  const toolKey="tools-"+await digestBytes(enc.encode(JSON.stringify(scope))),toolDisk=await repository.read(toolKey);
  if(toolDisk.recovered)throw Error("Recover the saved session tools before deleting characters");
  if(toolDisk.bytes){
   const packageDisk=await repository.read("package-"+identity.digest);
   if(packageDisk.recovered||!packageDisk.bytes)throw Error("Saved session package unavailable; recover it first");
   const p=await exactRevisionPackage(packageDisk.bytes,identity);
   const store=await openSessionTools({adventure:p.adventure,sourceDigest:p.digest,sessionId:s.id},undefined,repository);
   try{const plan=await store.prepareForcedCharacterRemoval(character,slots);if(plan){tools.push(plan);initiativeEntries+=plan.count;}}finally{store.close();}
  }
  if(!slots.size)continue;
  // Retain every other slot, member, assignment, map, receipt and adventure identity.
  s.characters=s.characters.filter(c=>!slots.has(c.id));row.bindings=row.bindings.filter(b=>!slots.has(b.slotId));
  s.version=version(s.version+1);row.playerWrites=advancePlayerWriteFence(row.playerWrites,s.version);
  checked(row);liveSessions++;
 }
 return {bytes:liveSessions?enc.encode(JSON.stringify(rows)):null,tools,liveSessions,initiativeEntries};
}
export async function openLanAuthority(repository?:DirectoryRepository){
 if(!navigator.locks)throw Error("Exclusive browser host lock unavailable");
 let release!:()=>void;const hold=new Promise<void>(r=>{release=r});let acquired!:()=>void,failed!:(e:unknown)=>void;
 const ready=new Promise<void>((r,j)=>{acquired=r;failed=j});
 const lock=navigator.locks.request("session-companion-lan-host-v1",{ifAvailable:true,mode:"exclusive"},async l=>{if(!l){failed(Error("Another host is active"));return;}acquired();await hold;});void lock.catch(failed);
 await ready;let db:IDBDatabase|undefined;
 const diskKey="live-authority",preimages=new WeakMap<Row,{snapshot:DiskSnapshot;rows:Row[]}>();
 // Cache only parsed/validated bytes. Every authorization and write still
 // performs the selected directory's verified read, including recovery checks.
 let decoded:{disk:DiskSnapshot;rows:Row[]}|null=null;
 function equalBytes(a:Uint8Array|null,b:Uint8Array|null){return a===b||!!a&&!!b&&a.length===b.length&&a.every((v,i)=>v===b[i]);}
 async function diskRows(){
  if(!repository)throw Error("Directory unavailable");
  const snapshot=await repository.read(diskKey);
  if(snapshot.recovered){decoded=null;throw Error("Explicit live authority recovery required");}
  if(decoded&&sameDiskPreimage(decoded.disk,snapshot)&&equalBytes(decoded.disk.bytes,snapshot.bytes))return {snapshot,rows:[...decoded.rows]};
  decoded=null;const raw=snapshot.bytes?parseStrictJson(snapshot.bytes,"live authority"):[];
  if(!Array.isArray(raw)||raw.length>12)throw Error("Invalid live authority index");
  const rows=raw.map(checked);if(new Set(rows.map(r=>r.id)).size!==rows.length)throw Error("Duplicate live session");
  decoded={disk:snapshot,rows};return {snapshot,rows:[...rows]};
 }
 async function all(){return repository?(await diskRows()).rows:await request<Row[]>(db!,"sessions",s=>s.getAll())}
 async function save(row:Row,bytes?:Uint8Array,playerSlot?:string){row.playerWrites=advancePlayerWriteFence(row.playerWrites,row.snapshot.version,playerSlot);if(!repository)return put(db!,row,bytes);if(bytes){const key="package-"+row.snapshot.adventure.digest,old=await repository.read(key);if(old.recovered)throw Error("Package recovery required");if(old.bytes){if(await digestBytes(old.bytes)!==row.snapshot.adventure.digest)throw Error("Disk package mismatch")}else await repository.commit(key,old,bytes)}const previous=preimages.get(row);if(!previous)throw Error("Live authority preimage unavailable");const {snapshot}=previous,rows=[...previous.rows];const i=rows.findIndex(r=>r.id===row.id),verified=structuredClone(checked(row));if(i<0){if(rows.length>=12)throw Error("LAN session capacity");rows.push(verified)}else{if(rows[i]!.snapshot.version+1!==row.snapshot.version)throw Error("Live authority changed on disk");rows[i]=verified}
 const payload=enc.encode(JSON.stringify(rows)),diskStarted=timingStart();
 const committed=await repository.commit(diskKey,snapshot,payload);timingEnd("host.disk",diskStarted);
 // The repository checked the exact prior bytes, staged generation and final
 // readback. Do not retain mutable row references in the parsed cache.
 decoded={disk:committed,rows};}
 try{if(!repository)db=await openDb();const rows=await all();for(const raw of rows){const row=repository?await read(raw.id):checked(raw);if(!row)throw Error("Live session disappeared on disk");const s=row.snapshot;if(s.members.some(m=>m.status==="approved"&&!row.resumes[m.id]||m.status==="pending")||!s.projection.blackout||!active(s)&&Object.keys(row.resumes).length){s.version=version(s.version+1);for(const m of s.members){if(m.status==="approved"&&(!active(s)||!row.resumes[m.id])){m.status="revoked";delete row.resumes[m.id]}if(m.status==="pending")m.status="expired"}for(const c of s.characters)if(c.assignedMemberId&&!s.members.some(m=>m.id===c.assignedMemberId&&m.status==="approved"))c.assignedMemberId=null;s.projection=blank(s.version);row.pending={};if(!active(s))row.tableGeneration=version(row.tableGeneration+1);await save(row)}}}catch(e){db?.close();release();throw e}
 let closed=false,tail:Promise<unknown>=Promise.resolve();const rates=new Map<string,{time:number;count:number}>();
 function serial<T>(fn:()=>Promise<T>):Promise<T>{if(closed)return Promise.reject(Error("LAN host closed"));const p=tail.then(fn);tail=p.catch(()=>undefined);return p}
 async function read(id:string,readOnly=false){if(repository){const {snapshot,rows}=await diskRows(),found=rows.find(r=>r.id===uuid(id)),row=found?(readOnly?found:structuredClone(found)):null;if(row&&!readOnly)preimages.set(row,{snapshot,rows});return row}const row=await request<Row|undefined>(db!,"sessions",s=>s.get(uuid(id)));return row?checked(row):null}
 async function need(id:string){const r=await read(id);if(!r)throw Error("Session not found");return r}
 // Keep the selected archive open, but confirm immutable identity on each operation.
 // Only canonical records are cached; never cache a guest authorization decision.
 let characterStore:CharacterStore|undefined;
 const recordCache=new Map<string,CharacterRecord>();
 async function archive(){if(!repository)throw Error("Canonical characters require a selected data directory");return characterStore??(characterStore=await openCharacterStore(repository));}
 async function canonicalRecord(scope:{id:string;revision:string},digest:string){
  const key=characterKey(scope),record=await (await archive()).get({id:scope.id,revision:scope.revision});
  if(!record||record.digest!==digest)throw Error("Canonical character archive revision unavailable");
  const cached=recordCache.get(key);
  if(cached?.digest===record.digest&&JSON.stringify(cached.source)===JSON.stringify(record.source)){recordCache.delete(key);recordCache.set(key,cached);return cached;}
  if(recordCache.size>=12)recordCache.delete(recordCache.keys().next().value!);
  recordCache.set(key,record);return record;
 }
 async function verifyBindings(row:Row){for(const binding of row.bindings){const slot=row.snapshot.characters.find(c=>c.id===binding.slotId);if(!slot)throw Error("Canonical slot missing");const record=await canonicalRecord(binding.state.scope,binding.state.digest);verifyCanonicalSnapshot(record,binding,slot.id,slot.sheet);}}
 const detailRates=new Map<string,{time:number;count:number}>();
 function detailBudget(actor:string){const now=Date.now();for(const [k,v] of detailRates)if(now-v.time>=60000)detailRates.delete(k);const old=detailRates.get(actor);if(old&&old.count>=180)throw Error("Reference read rate exceeded");if(old)old.count++;else{if(detailRates.size>=128)throw Error("Reference read capacity");detailRates.set(actor,{time:now,count:1});}}

 async function confirmMembers(members:readonly CanonicalSeedMember[]):Promise<CanonicalSeedMember[]>{
  const confirmed:CanonicalSeedMember[]=[];for(const m of members){const record=await canonicalRecord(m.state.scope,m.state.digest),store=await archive();if(record.digest!==m.record.digest||record.origin!==m.record.origin||record.original!==m.record.original||!equalStateValue(record.source,m.record.source))throw Error("Character revision changed");if(m.sourceSession&&!(await store.listSessions(m.state.scope)).some(s=>s.sessionId===m.state.scope.sessionId))throw Error("Character session removed");const state=m.sourceSession?await store.getSession(m.state.scope):initialCharacterSession(record,m.state.scope);if(JSON.stringify(state)!==JSON.stringify(validateCharacterSession(record,m.state,m.state.scope)))throw Error("Character session changed; review party");confirmed.push({record,state,sourceSession:m.sourceSession});}
  return confirmed;
 }
 function newRow(raw:LiveSeed,members?:readonly CanonicalSeedMember[]):Row{
 const seed=validateSeed(raw),id=crypto.randomUUID(),bindings:CanonicalLiveBinding[]=[];
 if(members&&members.length!==seed.characters.length)throw Error("Canonical party mismatch");
 const characters=seed.characters.map((sheet,i)=>{const slotId=crypto.randomUUID(),member=members?.[i];
  if(member){const created=createCanonicalBinding(member.record,member.state,slotId);bindings.push(created.binding);return {id:slotId,assignedMemberId:null,sheet:validateSharedSheet(created.sheet),canonical:true as const};}
  return {id:slotId,assignedMemberId:null,sheet:validateSharedSheet({...sheet,resources:sheet.resources.map(r=>({...r,id:crypto.randomUUID()}))})};
 });
 return checked({id,snapshot:{id,version:1,title:seed.title,status:"active",expiresAt:new Date(Date.now()+LIVE_LIMITS.sessionHours*3600000).toISOString(),capability:"owner",adventure:seed.adventure,packageReady:false,members:[],characters,projection:blank(0)},receipts:[],pending:{},resumes:{},tableGeneration:1,bindings});
 }
 async function create(seed:LiveSeed,bytes?:Uint8Array,members?:readonly CanonicalSeedMember[]){const row=newRow(seed,members);if(repository){const {snapshot,rows}=await diskRows();if(rows.length>=12)throw Error("LAN session capacity");preimages.set(row,{snapshot,rows})}else if((await all()).length>=12)throw Error("LAN session capacity");if(bytes){await verifyLivePackage(bytes,row.snapshot.adventure);row.snapshot.packageReady=true}await save(row,bytes);return structuredClone(row.snapshot)}
 async function storedRevision(identity:AdventureIdentity){
  if(!repository)throw Error("Selected Master directory required");
  const disk=await repository.read("package-"+identity.digest);
  if(disk.recovered||!disk.bytes)throw Error("Original live package unavailable; recover the selected directory first");
  return exactRevisionPackage(disk.bytes,identity);
 }
 async function reviewRevision(row:Row,expectedVersion:number,source:AdventureIdentity,target:AdventureIdentity,bytes:Uint8Array):Promise<LiveRevisionReview>{
  const s=row.snapshot,from=validateAdventureIdentity(source),to=validateAdventureIdentity(target);
  if(!repository||!active(s)||!s.packageReady)throw Error("Active local Master with a saved package required");
  if(s.version!==version(expectedVersion)||JSON.stringify(from)!==JSON.stringify(s.adventure))throw Error("Live session changed; review the update again");
  const stateAdventure=s.stateAdventure??s.adventure;
  if(to.id!==from.id||to.revision===from.revision||to.digest===from.digest)throw Error("Select another validated revision of this same adventure");
  const current=await storedRevision(from),next=await exactRevisionPackage(bytes,to),original=JSON.stringify(stateAdventure)===JSON.stringify(from)?current:await storedRevision(stateAdventure);
  checkLiveRevisionCompatibility(original,current,{allowSame:true});checkLiveRevisionCompatibility(original,next,{allowSame:true});
  await verifyBindings(row);
  await verifyRevisionState(repository,s,original);
  return {sessionId:s.id,expectedVersion:s.version,source:from,target:to,stateAdventure:structuredClone(stateAdventure)};
 }
 async function executeCommand(actor:string,raw:LiveCommand,confirmed?:(row:Row)=>void):Promise<CommandResult>{
 let command:LiveCommand;try{command=validateCommand(raw)}catch{return {kind:"invalid"}}
 const readStarted=timingStart(),row=await read(command.sessionId);timingEnd("host.read",readStarted);if(!row)return {kind:"denied"};const s=row.snapshot,view=projected(s,actor),a=command.action;if(!view)return {kind:"denied"};
 const owner=actor===OWNER;const target="characterId" in a?s.characters.find(c=>c.id===a.characterId):undefined;
 if(!owner&&(!active(s)||!["hp","resource","condition","play","inventory","rest"].includes(a.kind)||view.capability!=="player"))return {kind:"denied"};
 // An approved Player may recover only their own exact durable receipt even
 // after the Director reassigns that character. No sheet data is disclosed.
 const fingerprint=await digestBytes(enc.encode(JSON.stringify(command)));const old=row.receipts.find(r=>r.uid===actor&&r.id===command.requestId);if(old){if(old.digest!==fingerprint)return {kind:"invalid"};confirmed?.(row);return {kind:"duplicate",version:old.version};}
 if(!owner&&(!target||target.assignedMemberId!==actor))return {kind:"denied"};
 // A closed/expired session cannot accept a new write. The local owner may
 // still recover an exact already-durable receipt (including its end command).
 if(!active(s))return {kind:"denied"};
 const canonicalPlayer=!owner&&view.capability==="player"&&target?.canonical===true&&row.bindings.some(b=>b.slotId===target.id);
 if(command.writeScope!==undefined&&!canonicalPlayer)return {kind:"invalid"};
 const versionMatches=command.writeScope==="assigned-canonical"&&canonicalPlayer&&target
  ?playerWriteAllowed(row.playerWrites,target.id,command.expectedVersion,s.version)
  :command.expectedVersion===s.version;
 if(!versionMatches)return {kind:"conflict",version:s.version,snapshot:view};
 const now=Date.now(),rate=rates.get(actor);if(rate&&now-rate.time<60000&&rate.count>=120||row.receipts.length>=20000)return {kind:"rate-limited"};if(!rate||now-rate.time>=60000)rates.set(actor,{time:now,count:1});else rate.count++;
 const next=version(s.version+1);
 try{
 const binding=target&&row.bindings.find(b=>b.slotId===target.id);
 if(binding&&target&&(a.kind==="hp"||a.kind==="resource"||a.kind==="condition"||a.kind==="play"||a.kind==="inventory"||a.kind==="rest")){
  const canonicalStarted=timingStart(),record=await canonicalRecord(binding.state.scope,binding.state.digest),mutation=prepareCanonicalMutation(record,binding,target.sheet,a,command.requestId);timingEnd("host.canonical",canonicalStarted);
  if(enc.encode(JSON.stringify(mutation.binding.state)).length>CHARACTER_LIMITS.sessionBytes)return {kind:"invalid"};
  target.sheet=validateSharedSheet(mutation.sheet);row.bindings[row.bindings.indexOf(binding)]=mutation.binding;
 }else switch(a.kind){
 case "approve":case "deny":case "revoke":{const m=s.members.find(m=>m.id===a.memberId);if(!m||a.kind==="revoke"&&m.status!=="approved"||a.kind!=="revoke"&&m.status!=="pending"||a.kind==="approve"&&(row.pending[m.id]??0)<=now)return {kind:"invalid"};m.status=a.kind==="approve"?"approved":a.kind==="deny"?"denied":"revoked";delete row.pending[m.id];if(a.kind!=="approve")delete row.resumes[m.id];if(a.kind==="revoke")row.tableGeneration=version(row.tableGeneration+1);if(a.kind!=="approve")for(const c of s.characters)if(c.assignedMemberId===m.id)c.assignedMemberId=null;break}
 case "assign":{const m=s.members.find(m=>m.id===a.memberId&&m.capability==="player"&&m.status==="approved");if(!m||a.characterId!==null&&!target)return {kind:"invalid"};for(const c of s.characters)if(c.assignedMemberId===m.id)c.assignedMemberId=null;if(target)target.assignedMemberId=m.id;break}
 case "rotate-invites":row.tableGeneration=version(row.tableGeneration+1);for(const m of s.members)if(m.status==="pending")m.status="expired";row.pending={};break;
 case "end":s.status="ended";for(const m of s.members)if(m.status==="approved"||m.status==="pending")m.status="revoked";for(const c of s.characters)c.assignedMemberId=null;row.pending={};row.resumes={};row.tableGeneration=version(row.tableGeneration+1);s.projection=blank(next);break;
 case "package-ready":return {kind:"invalid"};
 case "publish":s.projection={...a.projection,version:next};break;
 case "blackout":s.projection=blank(next);break;
 case "play":case "inventory":case "rest":return {kind:"invalid"};
 case "hp":if(a.max!==undefined||!target||target.sheet.hp.max===null||a.current>target.sheet.hp.max)return {kind:"invalid"};target.sheet=validateSharedSheet({...target.sheet,hp:{...target.sheet.hp,current:a.current,temp:a.temp}});break;
 case "resource":{const res=target?.sheet.resources.find(r=>r.id===a.resourceId);if(!target||!res||a.current>res.max)return {kind:"invalid"};res.current=a.current;target.sheet=validateSharedSheet(target.sheet);break}
 case "condition":if(!target)return {kind:"invalid"};target.sheet=validateSharedSheet({...target.sheet,conditions:a.active?[...new Set([...target.sheet.conditions,a.name])]:target.sheet.conditions.filter(c=>c!==a.name)});break;
 }}catch{return {kind:"invalid"}}
 s.version=next;row.receipts.push({uid:actor,id:command.requestId,digest:fingerprint,version:next});await save(row,undefined,canonicalPlayer?target!.id:undefined);confirmed?.(row);return {kind:"applied",version:next}
 }
 return {uid:OWNER,
 reviewRevision:(sid:string,expected:number,source:AdventureIdentity,target:AdventureIdentity,bytes:Uint8Array)=>serial(async()=>reviewRevision(await need(sid),expected,source,target,bytes)),
 migrateRevision:(review:LiveRevisionReview,bytes:Uint8Array,beforeCommit:()=>void)=>serial(async()=>{
  const row=await need(review.sessionId),plan=await reviewRevision(row,review.expectedVersion,review.source,review.target,bytes),s=row.snapshot;
  if(JSON.stringify(plan.stateAdventure)!==JSON.stringify(validateAdventureIdentity(review.stateAdventure)))throw Error("Original state identity changed; review again");
  if(!active(s))throw Error("Live session expired");
  // Package is staged by save before the sole authoritative pointer commit.
  // Map/tool state stays in its original namespace, including receipts and undo.
  s.stateAdventure=plan.stateAdventure;s.adventure=plan.target;s.version=version(s.version+1);
  beforeCommit();await save(row,bytes);return structuredClone(s);
 }),
 downloadStatePackage:(sid:string,identity:AdventureIdentity)=>serial(async()=>{const row=await need(sid),s=row.snapshot;if(!s.packageReady||JSON.stringify(validateAdventureIdentity(identity))!==JSON.stringify(s.stateAdventure??s.adventure))throw Error("State package identity differs");return (await storedRevision(identity)).bytes;}),
 list:()=>serial(async()=> (await all()).map(raw=>{const {id,title,version,status,expiresAt}=checked(raw).snapshot;return validateSummary({id,title,version,status,expiresAt})})),
 create:(seed:LiveSeed)=>serial(()=>create(seed)),createWithPackage:(seed:LiveSeed,bytes:Uint8Array)=>serial(()=>create(seed,bytes)),
 createCanonicalWithPackage:(header:Omit<LiveSeed,"characters">,members:readonly CanonicalSeedMember[],bytes:Uint8Array)=>serial(async()=>{
  if(members.length>LIVE_LIMITS.characters||new Set(members.map(m=>characterKey(m.state.scope))).size!==members.length)throw Error("Invalid canonical party");
  const confirmed=await confirmMembers(members);
  return create({...header,characters:confirmed.map(m=>playerSheetV2(m.record,m.state))},bytes,confirmed);
 }),
 /** Local owner operation only. Existing bindings, assignments, projection
  * and receipts survive; saved archive states never replace a live slot. */
 addCanonicalMembers:(sid:string,expectedVersion:number,identity:AdventureIdentity,members:readonly CanonicalSeedMember[])=>serial(async()=>{
  const row=await need(sid),s=row.snapshot;
  if(!repository||!active(s)||!s.packageReady||s.version!==version(expectedVersion)||JSON.stringify(validateAdventureIdentity(identity))!==JSON.stringify(s.adventure))throw Error("Live session changed; refresh and review the party");
  if(members.length>LIVE_LIMITS.characters||new Set(members.map(m=>characterKey(m.state.scope))).size!==members.length)throw Error("Invalid canonical party");
  const existing=new Set(row.bindings.map(b=>characterKey(b.state.scope)));
  const additions=members.filter(m=>!existing.has(characterKey(m.state.scope)));
  if(s.characters.length+additions.length>LIVE_LIMITS.characters)throw Error("Live party capacity exceeded");
  if(!additions.length)return {added:0,snapshot:structuredClone(s)};
  const confirmed=await confirmMembers(additions);
  if(!active(s))throw Error("Live session expired");
  for(const m of confirmed){
   const slotId=crypto.randomUUID(),created=createCanonicalBinding(m.record,m.state,slotId);
   row.bindings.push(created.binding);s.characters.push({id:slotId,assignedMemberId:null,sheet:validateSharedSheet(created.sheet),canonical:true});
  }
  s.version=version(s.version+1);row.playerWrites=advancePlayerWriteFence(row.playerWrites,s.version);checked(row);await save(row);
  return {added:confirmed.length,snapshot:structuredClone(s)};
 }),
 /** Owner-only removal keeps an exact archival copy of the current character state before changing the roster. */
 removeCanonicalMember:(sid:string,expectedVersion:number,identity:AdventureIdentity,slotId:string)=>serial(async()=>{
  const row=await need(sid),s=row.snapshot;
  if(!repository||!active(s)||!s.packageReady||s.version!==version(expectedVersion)||JSON.stringify(validateAdventureIdentity(identity))!==JSON.stringify(s.adventure))throw Error("Live session changed; refresh and review the party");
  const target=s.characters.find(c=>c.id===uuid(slotId)),binding=row.bindings.find(b=>b.slotId===slotId);
  if(!target?.canonical||!binding)throw Error("Only a current canonical character can be removed safely");
  const record=await canonicalRecord(binding.state.scope,binding.state.digest),verified=verifyCanonicalSnapshot(record,binding,target.id,target.sheet);
  const next=structuredClone(s);next.characters=next.characters.filter(c=>c.id!==slotId);
  // Refuse to orphan initiative or other validated session-tool state. The user can remove the initiative entry first.
  await verifyRevisionState(repository,next,await storedRevision(s.stateAdventure??s.adventure));
  const store=await archive();if(!store.saveSessionCopy)throw Error("Character state archive unavailable");
  const scope={...verified.state.scope,sessionId:"removed-"+slotId+"-"+s.version};
  const saved=await store.saveSessionCopy({target:scope,expectedVersion:null,state:verified.state,sourceDigest:await characterSourceDigest(record)});
  if(!equalStateValue(saved,{...verified.state,scope,version:saved.version}))throw Error("Character state copy could not be verified");
  // A failure before the authoritative commit leaves the old live member and an extra recoverable copy, never lost state.
  if(!active(s))throw Error("Live session expired; character copy retained");
  s.characters=next.characters;row.bindings=row.bindings.filter(b=>b.slotId!==slotId);s.version=version(s.version+1);
  await save(row);return structuredClone(s);
 }),
 resume:(sid:string)=>serial(async()=>{const row=await need(sid),s=row.snapshot;if(s.status!=="active")throw Error("Session ended");await verifyBindings(row);if(s.stateAdventure){const original=await storedRevision(s.stateAdventure),current=await storedRevision(s.adventure);checkLiveRevisionCompatibility(original,current,{allowSame:true});}if(!active(s)){s.expiresAt=new Date(Date.now()+LIVE_LIMITS.sessionHours*3600000).toISOString();s.version=version(s.version+1);for(const m of s.members)if(m.status==="approved"||m.status==="pending")m.status="expired";for(const c of s.characters)c.assignedMemberId=null;row.pending={};row.resumes={};row.tableGeneration=version(row.tableGeneration+1);s.projection=blank(s.version);await save(row)}return structuredClone(s)}),
 fenceTableResumes:()=>serial(async()=>{for(const raw of await all()){const row=await need(raw.id);if(!Object.keys(row.resumes).length)continue;const s=row.snapshot;for(const m of s.members)if(row.resumes[m.id])m.status="revoked";for(const c of s.characters)if(c.assignedMemberId&&row.resumes[c.assignedMemberId])c.assignedMemberId=null;row.resumes={};row.tableGeneration=version(row.tableGeneration+1);s.version=version(s.version+1);s.projection=blank(s.version);await save(row)}}),
 tableGeneration:(sid:string)=>serial(async()=>{const row=await need(sid);if(!active(row.snapshot))throw Error("Table closed");return row.tableGeneration}),
 checkTableResume:(sid:string,mid:string,role:GuestCapability,secret:string)=>serial(async()=>{const row=await need(sid);if(!active(row.snapshot))return "denied" as const;const member=row.snapshot.members.find(m=>m.id===mid);if(!member)return "missing" as const;if(member.capability===role&&(member.status==="revoked"||member.status==="expired"))return "retired" as const;return member.capability===role&&member.status==="approved"&&row.resumes[mid]===await digestBytes(enc.encode(secret))?"approved" as const:"denied" as const}),
 admit:(sid:string,mid:string,name:string,capability:GuestCapability,expiresAt:number,claim:TableAdmissionClaim)=>serial(async():Promise<PairRequest>=>{
  const row=await need(sid),s=row.snapshot;uuid(mid);if(!active(s)||expiresAt<=Date.now()||row.tableGeneration!==claim.generation||!["reader","projection","player"].includes(capability))throw Error("Table closed");
  const existing=s.members.find(m=>m.id===mid);
  // A fresh device may replace only a terminal member in this exact session.
  // Check under the same authority lock as admission, not merely at offer time.
  if(claim.replacesMemberId!==undefined){
   const prior=s.members.find(m=>m.id===claim.replacesMemberId);
   if(!prior||prior.id===mid||prior.capability!==capability||(prior.status!=="revoked"&&prior.status!=="expired"))throw Error("Readmission denied");
  }
  if(claim.memberId!==undefined){if(claim.memberId!==mid||!existing||existing.status!=="approved"||existing.capability!==capability||!claim.resumeSecret||row.resumes[mid]!==await digestBytes(enc.encode(claim.resumeSecret)))throw Error("Rejoin denied");return {sessionId:sid,memberId:mid,status:"approved"}}
  if(claim.newMemberId!==undefined&&claim.newMemberId!==mid||existing||s.members.length>=48||s.members.filter(m=>m.status==="approved"||m.status==="pending").length>=LIVE_LIMITS.members)throw Error("Table full");
  s.members.push({id:mid,name:text(name,"name",80),capability,status:"approved"});row.resumes[mid]=hash(claim.resumeHash);s.version=version(s.version+1);await save(row);return {sessionId:sid,memberId:mid,status:"approved"}
 }),
 leave:(sid:string,actor:string)=>serial(async()=>{const row=await need(sid),s=row.snapshot,m=s.members.find(x=>x.id===actor);if(!m||actor===OWNER)throw Error("Leave denied");if(m.status==="revoked")return;if(m.status!=="approved")throw Error("Leave denied");m.status="revoked";delete row.resumes[actor];for(const c of s.characters)if(c.assignedMemberId===actor)c.assignedMemberId=null;s.version=version(s.version+1);await save(row)}),
 available:(sid:string,actor:string)=>serial(async()=>{const row=await need(sid),view=projected(row.snapshot,actor);if(view?.capability!=="player")throw Error("Character selection denied");return row.snapshot.characters.filter(c=>c.assignedMemberId===null||c.assignedMemberId===actor).map(c=>({id:c.id,name:c.sheet.name}))}),
 claimCharacter:(sid:string,actor:string,id:string)=>serial(async()=>{const row=await need(sid),s=row.snapshot,view=projected(s,actor);if(view?.capability!=="player")throw Error("Character selection denied");const slot=s.characters.find(c=>c.id===uuid(id));if(!slot||slot.assignedMemberId!==null&&slot.assignedMemberId!==actor)throw Error("Character already claimed");if(slot.assignedMemberId===actor)return;for(const c of s.characters)if(c.assignedMemberId===actor)c.assignedMemberId=null;slot.assignedMemberId=actor;s.version=version(s.version+1);await save(row)}),
 pending:(sid:string,mid:string,name:string,capability:GuestCapability,expiresAt:number)=>serial(async():Promise<PairRequest>=>{const row=await need(sid),s=row.snapshot;uuid(mid);if(!active(s)||expiresAt<=Date.now()||!["reader","projection","player"].includes(capability)||s.members.length>=48||s.members.filter(m=>m.status==="approved"||m.status==="pending").length>=LIVE_LIMITS.members||s.members.some(m=>m.id===mid))throw Error("Pairing unavailable");s.members.push({id:mid,name:text(name,"name",80),capability,status:"pending"});row.pending[mid]=expiresAt;s.version=version(s.version+1);await save(row);return {sessionId:sid,memberId:mid,status:"pending"}}),
 pairing:(sid:string,mid:string)=>serial(async():Promise<PairRequest|null>=>{const row=await read(sid),m=row?.snapshot.members.find(m=>m.id===mid);if(!m||!row)return null;return {sessionId:sid,memberId:mid,status:!active(row.snapshot)||m.status==="pending"&&(row.pending[mid]??0)<=Date.now()?"expired":m.status}}),
 snapshot:(actor:string,sid:string,since?:number)=>serial(async():Promise<SnapshotResult>=>{const row=await read(sid,true),s=row&&projected(row.snapshot,actor);if(!s)return {kind:"denied"};return since===s.version?{kind:"unchanged",version:s.version}:{kind:"snapshot",snapshot:structuredClone(s)}}),
 command:(actor:string,raw:LiveCommand)=>serial(()=>executeCommand(actor,raw)),
 commandWithView:(actor:string,raw:LiveCommand)=>serial(async():Promise<LiveCommandReply>=>{
  let view:SnapshotResult|null=null;
  const receipt=await executeCommand(actor,raw,row=>{
   // Re-project *after* durable commit, while still in the authority queue.
   // If serialization of the view fails, retain the definitive receipt.
   const viewStarted=timingStart();try{const current=projected(row.snapshot,actor);view=current?{kind:"snapshot",snapshot:structuredClone(current)}:{kind:"denied"};}catch{view=null}finally{timingEnd("host.view",viewStarted)}
  });
  return {receipt,view};
 }),
 upload:(sid:string,bytes:Uint8Array)=>serial(async()=>{const row=await need(sid),s=row.snapshot;if(!active(s))throw Error("Session ended");await verifyLivePackage(bytes,s.adventure);if(s.packageReady)return;s.packageReady=true;s.version=version(s.version+1);await save(row,bytes)}),
 initiativeTotal:(actor:string,sid:string,slotId:string,expectedLiveVersion:number,d20:number)=>serial(async()=>{const row=await need(sid),s=row.snapshot;if(actor!==OWNER||!active(s)||s.version!==version(expectedLiveVersion))throw Error("Live initiative review is stale or denied");const target=s.characters.find(c=>c.id===uuid(slotId)),binding=row.bindings.find(b=>b.slotId===slotId);if(!target?.canonical||!binding)throw Error("Canonical live slot unavailable");const record=await canonicalRecord(binding.state.scope,binding.state.digest);return canonicalInitiativeTotal(record,binding,slotId,target.sheet,d20);}),
 detail:(actor:string,sid:string,slotId:string,request:unknown)=>serial(async()=>{const row=await need(sid),s=row.snapshot,view=projected(s,actor);if(!active(s)||!view)throw Error("Reference denied");const target=s.characters.find(c=>c.id===uuid(slotId));if(!target?.canonical||actor!==OWNER&&(view.capability!=="player"||target.assignedMemberId!==actor))throw Error("Reference denied");const binding=row.bindings.find(b=>b.slotId===slotId);if(!binding)throw Error("Reference unavailable");detailBudget(actor);const record=await canonicalRecord(binding.state.scope,binding.state.digest);return readCanonicalDetail(record,binding,slotId,target.sheet,request,actor!==OWNER&&view.capability==="player"&&target.assignedMemberId===actor)}),
 download:(actor:string,sid:string,identity:AdventureIdentity)=>serial(async()=>{const row=await need(sid),s=projected(row.snapshot,actor);if(!s||!(s.capability==="reader"||s.capability==="owner")||!s.packageReady||JSON.stringify(validateAdventureIdentity(identity))!==JSON.stringify(s.adventure))throw Error("Package denied");const disk=repository?await repository.read("package-"+s.adventure.digest):null;if(disk?.recovered)throw Error("Package recovery required");const bytes=repository?disk?.bytes:await request<Uint8Array|undefined>(db!,"packages",os=>os.get(sid));if(!bytes||bytes.length!==s.adventure.bytes||await digestBytes(bytes)!==s.adventure.digest)throw Error("Package unavailable or altered");return bytes}),
 export:(sid:string)=>serial(async()=>{const row=await need(sid);if(row.bindings.length)throw Error("Canonical character sessions require a complete data-directory backup; portable session export would discard character state.");return makeLiveBackup(row.snapshot)}),
 restore:(bytes:Uint8Array,pkg:Uint8Array)=>serial(async()=>{const b=await parseLiveBackup(bytes);return create(b.seed,pkg)}),
 async shutdown(){if(closed)return;closed=true;await tail;characterStore?.close();decoded=null;recordCache.clear();detailRates.clear();db?.close();release();await lock}
 };
}
export type LanAuthority=Awaited<ReturnType<typeof openLanAuthority>>;
export type {SessionSummary};
