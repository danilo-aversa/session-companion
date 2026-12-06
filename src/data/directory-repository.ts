import {digestBytes} from "../domain/adventure/zip.ts";
import {validId} from "../domain/adventure/contracts.ts";
import {parseStrictJson} from "../domain/adventure/json.ts";
import {exact} from "../domain/character/validate.ts";
import {HOST_APP,PUBLIC_APP,isNativeHostOrigin,probeNativeHost} from "./native-host.ts";
type PermissionHandle=FileSystemDirectoryHandle&{queryPermission(options:{mode:"readwrite"}):Promise<PermissionState>;requestPermission(options:{mode:"readwrite"}):Promise<PermissionState>};
type Picker=Window&{showDirectoryPicker?:(options:{mode:"readwrite";id:string})=>Promise<PermissionHandle>};
const ROOT="SessionCompanion-v1",MAX=128*1024*1024,encoder=new TextEncoder();
const permission={mode:"readwrite" as const};
const scope=()=>new URL(import.meta.env.BASE_URL,location.origin).href;
const missing=(e:unknown)=>e instanceof DOMException&&e.name==="NotFoundError";
const validKey=(key:string)=>{if(!/^[a-z][a-z0-9-]{0,79}$/.test(key))throw Error("Invalid repository namespace");return key};
type Marker={schemaVersion:1;generation:number;token:string;digest:string;bytes:number;at:string};
export type DiskPreimage={readonly generation:number;readonly token:string|null;readonly recovered:boolean};
export type DiskSnapshot=DiskPreimage&{bytes:Uint8Array|null;lastSave:string|null};
export const sameDiskPreimage=(a:DiskPreimage,b:DiskPreimage)=>a.generation===b.generation&&a.token===b.token&&a.recovered===b.recovered;
export interface DirectoryCopyResult{folder:string;namespaces:number;bytes:number;completedAt:string}
export type DirectoryRecoveryEntry={key:string;state:"recoverable";preimage:DiskPreimage;lastSave:string|null}|{key:string;state:"unavailable"};
export interface DirectoryRecoveryReview{folder:string;epoch:number;entries:DirectoryRecoveryEntry[]}
const recoveryScans=new WeakMap<DirectoryRepository,()=>Promise<DirectoryRecoveryEntry[]>>();
const copies=new WeakMap<DirectoryRepository,(destination:FileSystemDirectoryHandle)=>Promise<DirectoryCopyResult>>();
const canonicalNamespace=(key:string)=>["adventures","characters","drafts","settings","live-authority","live-selection","campaign-parties"].includes(key)||/^(map|tools|package)-[a-f0-9]{64}$/.test(key);
export interface DirectoryRepository{
 readonly name:string;
 read(key:string):Promise<DiskSnapshot>;
 commit(key:string,expected:DiskPreimage,bytes:Uint8Array):Promise<DiskSnapshot>;
 recover(key:string,expected:DiskPreimage):Promise<DiskSnapshot>;
 close():void;
}
export interface DirectoryStatus{state:"unsupported"|"unselected"|"permission"|"ready"|"error";name:string|null;lastSave:string|null;message?:string}
async function file(dir:FileSystemDirectoryHandle,name:string,max:number):Promise<Uint8Array|null>{try{const f=await (await dir.getFileHandle(name)).getFile();if(f.size>max)throw Error("Disk file exceeds limit");return new Uint8Array(await f.arrayBuffer())}catch(e){if(missing(e))return null;throw e}}
async function write(dir:FileSystemDirectoryHandle,name:string,bytes:Uint8Array){const handle=await dir.getFileHandle(name,{create:true}),writer=await handle.createWritable();try{await writer.write(Uint8Array.from(bytes).buffer);await writer.close()}catch(e){try{await writer.abort()}catch{/* stream may already be closed */}throw e}const actual=await file(dir,name,bytes.length);if(!actual||actual.length!==bytes.length||await digestBytes(actual)!==await digestBytes(bytes))throw Error("Disk readback differs")}
function marker(bytes:Uint8Array):Marker{const o=exact(parseStrictJson(bytes,"disk marker"),["schemaVersion","generation","token","digest","bytes","at"],"marker");if(o.schemaVersion!==1||typeof o.generation!=="number"||!Number.isSafeInteger(o.generation)||o.generation<1||typeof o.token!=="string"||! /^[0-9a-f-]{36}$/.test(o.token)||typeof o.digest!=="string"||!/^[a-f0-9]{64}$/.test(o.digest)||typeof o.bytes!=="number"||!Number.isSafeInteger(o.bytes)||o.bytes<0||o.bytes>MAX||typeof o.at!=="string"||!Number.isFinite(Date.parse(o.at)))throw Error("Invalid disk marker");return {schemaVersion:1,generation:o.generation,token:o.token,digest:o.digest,bytes:o.bytes,at:o.at}}
export type HostHandoffPlay={id:string;revision:string;digest:string};
export type HostHandoffRequest={expectedIdentity:string;candidate:string;play:HostHandoffPlay|null};
export type HostHandoffClaim={nonce:string;candidate:string;play:HostHandoffPlay|null};
type HostHandoffTicket={nonceHash:string;candidate:string;play:HostHandoffPlay|null;expiresAt:number};
type RootMarker={schemaVersion:1;scope:string}|{schemaVersion:2;scope:string;handoff:HostHandoffTicket};
const validCandidate=(x:unknown):x is string=>typeof x==="string"&&/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(x);
const validHash=(x:unknown):x is string=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x);
function checkedHandoffPlay(value:unknown):HostHandoffPlay|null{if(value===null)return null;const p=exact(value,["id","revision","digest"],"Host Play selection");if(!validId(p.id)||!validId(p.revision)||!validHash(p.digest))throw Error("Invalid Host Play selection");return {id:p.id,revision:p.revision,digest:p.digest}}
function sameHandoffPlay(a:HostHandoffPlay|null,b:HostHandoffPlay|null){return a===null||b===null?a===b:a.id===b.id&&a.revision===b.revision&&a.digest===b.digest}
async function readRoot(root:FileSystemDirectoryHandle,expectedScope=scope()):Promise<RootMarker>{
 const bytes=await file(root,"repository.json",4096);if(!bytes)throw Error("Repository marker missing");
 const raw=parseStrictJson(bytes,"repository");
 if(raw&&typeof raw==="object"&&"schemaVersion" in raw&&raw.schemaVersion===2){
  const o=exact(raw,["schemaVersion","scope","handoff"],"repository"),t=exact(o.handoff,["nonceHash","candidate","play","expiresAt"],"Host handoff");
  if(o.scope!==HOST_APP||expectedScope!==HOST_APP||!validHash(t.nonceHash)||!validCandidate(t.candidate)||typeof t.expiresAt!=="number"||!Number.isSafeInteger(t.expiresAt)||t.expiresAt<=0)throw Error("Repository belongs to a different application origin or invalid Host handoff");
  return {schemaVersion:2,scope:HOST_APP,handoff:{nonceHash:t.nonceHash,candidate:t.candidate,play:checkedHandoffPlay(t.play),expiresAt:t.expiresAt}};
 }
 const o=exact(raw,["schemaVersion","scope"],"repository");if(o.schemaVersion!==1||o.scope!==expectedScope)throw Error("Repository belongs to a different application origin or channel");return {schemaVersion:1,scope:expectedScope};
}
async function openRoot(handle:FileSystemDirectoryHandle,initialize:boolean){let root:FileSystemDirectoryHandle;try{root=await handle.getDirectoryHandle(ROOT)}catch(e){if(!missing(e)||!initialize)throw e;root=await handle.getDirectoryHandle(ROOT,{create:true});await write(root,"repository.json",encoder.encode(JSON.stringify({schemaVersion:1,scope:scope()})))}await readRoot(root);return root}
export async function openDirectoryRepository(handle:FileSystemDirectoryHandle,initialize=false,selectionGuard?:()=>Promise<void>):Promise<DirectoryRepository>{
 if(!navigator.locks)throw Error("Exclusive directory writes unavailable");const root=await navigator.locks.request("session-companion-directory-v1",{mode:"exclusive"},async()=>{await selectionGuard?.();return openRoot(handle,initialize)});let closed=false;
 function active(){if(closed)throw Error("Directory repository closed")}
 async function readInternal(key:string){active();await readRoot(root);let dir:FileSystemDirectoryHandle;try{dir=await root.getDirectoryHandle(validKey(key))}catch(e){if(missing(e))return {dir:null,marker:null,slot:null,other:null,bytes:null,recovered:false};throw e}
 const valid:{marker:Marker;slot:"a"|"b";bytes:Uint8Array}[]=[];let damaged=0;
 for(const slot of ["a","b"] as const){let raw:Uint8Array|null;try{raw=await file(dir,"commit-"+slot+".json",4096);if(!raw)continue;const m=marker(raw),b=await file(dir,"generation-"+m.token+".bin",MAX);if(!b||b.length!==m.bytes||await digestBytes(b)!==m.digest)throw Error("Invalid generation");valid.push({marker:m,slot,bytes:b})}catch(e){if(e instanceof DOMException&&e.name!=="NotFoundError")throw e;damaged++}}
 valid.sort((a,b)=>b.marker.generation-a.marker.generation);if(!valid.length&&damaged)throw Error("No verified generation available");if(valid.length===2&&valid[0]!.marker.generation===valid[1]!.marker.generation)throw Error("Conflicting disk generations");const best=valid[0];return {dir,marker:best?.marker??null,slot:best?.slot??null,other:valid[1]?.marker??null,bytes:best?.bytes??null,recovered:damaged>0};
 }
 const snapshot=(x:Awaited<ReturnType<typeof readInternal>>):DiskSnapshot=>({generation:x.marker?.generation??0,token:x.marker?.token??null,bytes:x.bytes,lastSave:x.marker?.at??null,recovered:x.recovered});
 const lock=async <T>(fn:()=>Promise<T>):Promise<T>=>await navigator.locks.request("session-companion-directory-v1",{mode:"exclusive"},async()=>{active();await selectionGuard?.();return await fn()});
 async function commitInternal(key:string,expected:DiskPreimage,bytes:Uint8Array,repair:boolean):Promise<DiskSnapshot>{
 active();if(!(bytes instanceof Uint8Array)||bytes.length>MAX)throw Error("Disk payload limit");const detached=Uint8Array.from(bytes),preimage={generation:expected.generation,token:expected.token,recovered:expected.recovered};
 const full=key==="live-authority"&&!repair&&"bytes" in expected?expected as DiskSnapshot:null;
 const expectedBytes=full?(full.bytes===null?null:Uint8Array.from(full.bytes)):undefined;
 const sameContent=(actual:Uint8Array|null)=>expectedBytes===undefined||expectedBytes===actual||!!expectedBytes&&!!actual&&expectedBytes.length===actual.length&&expectedBytes.every((v,i)=>v===actual[i]);
 return lock(async()=>{active();const current=await readInternal(key);if(!sameDiskPreimage(snapshot(current),preimage)||!sameContent(current.bytes))throw Error("Directory preimage conflict");if(current.recovered&&!repair)throw Error("Explicit recovery required before writing");if(repair&&!current.recovered)throw Error("No damaged commit to recover");
 const related=repair?(key==="characters"?"live-authority":key==="live-authority"?"characters":null):null;
 const relatedPreimage=related?snapshot(await readInternal(related)):null;
 if(relatedPreimage){if(relatedPreimage.recovered)throw Error("Related directory generation also needs recovery. Restore a compatible complete directory backup.");const {verifyCanonicalRecoveryPair}=await import("./lan-authority.ts");await verifyCanonicalRecoveryPair(key==="live-authority"?detached:relatedPreimage.bytes,key==="characters"?detached:relatedPreimage.bytes);}

 const dir=current.dir??await root.getDirectoryHandle(validKey(key),{create:true}),next:Marker={schemaVersion:1,generation:preimage.generation+1,token:crypto.randomUUID(),digest:await digestBytes(detached),bytes:detached.length,at:new Date().toISOString()};
 if(!Number.isSafeInteger(next.generation))throw Error("Generation exhausted");
 await write(dir,"generation-"+next.token+".bin",detached);
 // Recheck the disk head after staging immutable bytes; this detects observable external writes.
 const before=await readInternal(key);active();if(!sameDiskPreimage(snapshot(before),preimage)||!sameContent(before.bytes))throw Error("Directory changed while saving");
 if(related&&relatedPreimage&&!sameDiskPreimage(snapshot(await readInternal(related)),relatedPreimage))throw Error("Related directory generation changed during recovery");
 const slot=current.slot==="a"?"b":"a";await write(dir,"commit-"+slot+".json",encoder.encode(JSON.stringify(next)));
 const confirmed=await readInternal(key);if(confirmed.marker?.token!==next.token||confirmed.recovered||key==="live-authority"&&(confirmed.marker.digest!==next.digest||confirmed.marker.generation!==next.generation))throw Error("Disk commit readback failed");
 // Only the displaced known older generation is eligible for cleanup. Keep previous valid generation.
 if(current.other&&current.other.token!==current.marker?.token)try{await dir.removeEntry("generation-"+current.other.token+".bin")}catch{/* Never invalidate a confirmed save because cleanup failed */}
 lastSave=next.at;notify();return snapshot(confirmed)
 });
 }
 const repository:DirectoryRepository={name:handle.name,async read(key){return lock(async()=>{const value=snapshot(await readInternal(key));active();return value})},commit:(key,expected,bytes)=>commitInternal(key,expected,bytes,false),async recover(key,expected){const preimage={generation:expected.generation,token:expected.token,recovered:expected.recovered};const current=await lock(async()=>snapshot(await readInternal(key)));if(!current.bytes||!current.recovered||!sameDiskPreimage(current,preimage))throw Error("Recovery precondition failed");return commitInternal(key,preimage,current.bytes,true)},close(){closed=true}};
 recoveryScans.set(repository,()=>lock(async()=>{
  const keys:string[]=[];const entries=root as FileSystemDirectoryHandle&{entries():AsyncIterableIterator<[string,FileSystemHandle]>};
  for await(const [key,handle] of entries.entries()){if(handle.kind==="directory"&&canonicalNamespace(key)){keys.push(key);if(keys.length>2048)throw Error("Recovery inventory limit")}}
  const result:DirectoryRecoveryEntry[]=[];let total=0;
  for(const key of keys.sort()){
   active();let value:DiskSnapshot;try{value=snapshot(await readInternal(key))}catch{result.push({key,state:"unavailable"});continue}
   total+=value.bytes?.length??0;if(total>512*1024*1024)throw Error("Recovery inventory exceeds 512 MiB");
   if(value.recovered&&value.bytes)result.push({key,state:"recoverable",preimage:{generation:value.generation,token:value.token,recovered:true},lastSave:value.lastSave});
  }
  active();return result;
 }));
 copies.set(repository,async destination=>lock(async()=>{
  active();await readRoot(root);
  if(await root.resolve(destination)!==null||await destination.isSameEntry(handle))throw Error("Choose a separate backup folder, outside the application data directory");
  try{await destination.getDirectoryHandle(ROOT);throw Error("Backup destination already contains application data; choose a fresh folder")}catch(e){if(!missing(e))throw e}
  // Enumerate only app-owned namespaces; never traverse arbitrary child names.
  const entries=root as FileSystemDirectoryHandle&{entries():AsyncIterableIterator<[string,FileSystemHandle]>};
  const keys:string[]=[];
  for await(const [name,entry] of entries.entries()){
   if(name==="repository.json"&&entry.kind==="file")continue;
   if(entry.kind!=="directory"||!canonicalNamespace(name))throw Error("Unrecognized entry in application data; no backup created");
   keys.push(name);if(keys.length>2048)throw Error("Backup namespace limit");
  }
  keys.sort();
  // Preflight all current generations, then stream one namespace at a time under the same-origin writer lock.
  const reviewed=new Map<string,DiskPreimage>();let bytes=0;
  for(const key of keys){const current=snapshot(await readInternal(key));if(current.recovered)throw Error("Recover "+key+" before copying the directory");if(current.bytes){bytes+=current.bytes.length;if(bytes>512*1024*1024)throw Error("Directory backup exceeds 512 MiB");reviewed.set(key,{generation:current.generation,token:current.token,recovered:current.recovered})}}
  const target=await destination.getDirectoryHandle(ROOT,{create:true});
  // No repository marker exists in the destination until every generation has been written and verified.
  try{
   for(const [key,expected] of reviewed){
    active();const current=await readInternal(key);
    if(!current.marker||!current.bytes||!sameDiskPreimage(snapshot(current),expected))throw Error("Source changed during backup");
    const dir=await target.getDirectoryHandle(key,{create:true}),m=current.marker;
    await write(dir,"generation-"+m.token+".bin",current.bytes);
    await write(dir,"commit-"+current.slot+".json",encoder.encode(JSON.stringify(m)));
   }
   for(const [key,expected] of reviewed){const current=snapshot(await readInternal(key));if(!sameDiskPreimage(current,expected))throw Error("Source changed during backup")}
   active();await write(target,"repository.json",encoder.encode(JSON.stringify({schemaVersion:1,scope:scope()})));await readRoot(target);
   return {folder:destination.name,namespaces:reviewed.size,bytes,completedAt:new Date().toISOString()};
  }catch(e){throw Error("Backup not confirmed; the destination may contain incomplete files. Do not select it as Master storage. Choose a fresh folder to retry.",{cause:e})}
 }));
 return repository;
}
export async function copyDirectoryRepository(repository:DirectoryRepository,destination:FileSystemDirectoryHandle){const copy=copies.get(repository);if(!copy)throw Error("Directory copy unavailable");return copy(destination)}
/** Must be called from an explicit user gesture. Source selection is never changed. */
export async function backupSelectedDirectory():Promise<DirectoryCopyResult>{
 const picker=(window as Picker).showDirectoryPicker;if(!picker||!supportsDirectory())throw Error("Directory picker unavailable");
 const epoch=directorySelectionEpoch(),destination=await picker.call(window,{mode:"readwrite",id:"session-companion-backup"});
 if(epoch!==directorySelectionEpoch())throw Error("Source directory changed; retry backup");
 const repository=await reopenDirectory();
 try{if(epoch!==directorySelectionEpoch())throw Error("Source directory changed; retry backup");return await copyDirectoryRepository(repository,destination)}finally{repository.close()}
}
let selected:PermissionHandle|null=null,selectedRevision="",selectionLoaded=false,lastSave:string|null=null,selectionEpoch=0,selectionIntent=0;
const opened=new Set<DirectoryRepository>();
function invalidateOpened(){for(const repo of opened)repo.close();opened.clear()}
function track(repo:DirectoryRepository){opened.add(repo);const close=repo.close;repo.close=()=>{opened.delete(repo);close()};return repo}
const listeners=new Set<()=>void>();const notify=()=>{for(const listener of listeners)try{listener()}catch{/* observers do not own commits */}};
export const directorySelectionEpoch=()=>selectionEpoch;
/** Persisted selection identity (not an OS path); changes on explicit folder selection/switch. */
export const directorySelectionIdentity=()=>selectedRevision;
export const subscribeDirectory=(fn:()=>void)=>{listeners.add(fn);return ()=>listeners.delete(fn)};
type Selection={handle:PermissionHandle|null;revision:string};
const selectionChannel=typeof window!=="undefined"&&typeof BroadcastChannel!=="undefined"?new BroadcastChannel("session-companion-directory-selection-v1"):null;
function forgetSelection(){invalidateOpened();selected=null;selectedRevision="";selectionLoaded=false;selectionEpoch++;selectionIntent++;lastSave=null;notify()}
selectionChannel?.addEventListener("message",e=>{if(typeof e.data==="string"&&/^[a-f0-9-]{36}$/.test(e.data)&&e.data!==selectedRevision)forgetSelection()});
async function handleCache(value?:PermissionHandle|null):Promise<Selection>{
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open("session-companion-directory-handle",1);r.onupgradeneeded=()=>r.result.createObjectStore("handle");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error("Handle cache blocked"))});
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction("handle",value===undefined?"readonly":"readwrite"),store=tx.objectStore("handle");
  const result:Selection={handle:value??null,revision:""};
  if(value===undefined){
   const h=store.get("selected"),r=store.get("selection-revision");
   h.onsuccess=()=>{result.handle=h.result??null};
   r.onsuccess=()=>{result.revision=typeof r.result==="string"?r.result:""};
  }else{
   result.revision=crypto.randomUUID();if(value===null)store.delete("selected");else store.put(value,"selected");store.put(result.revision,"selection-revision");
  }
  tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(tx.error??Error("Handle cache failed"));
 })}finally{db.close()}
}
export function supportsDirectory(){return isSecureContext&&typeof (window as Picker).showDirectoryPicker==="function"&&!!navigator.locks}
export async function directoryStatus():Promise<DirectoryStatus>{
 if(!supportsDirectory())return {state:"unsupported",name:null,lastSave};
 try{
  const epoch=selectionEpoch;let cached=await handleCache();if(cached.handle&&!cached.revision){cached=await navigator.locks.request("session-companion-directory-v1",{mode:"exclusive"},async()=>{const current=await handleCache();return current.handle&&!current.revision?await handleCache(current.handle):current})}
  if(epoch!==selectionEpoch)return {state:"error",name:selected?.name??null,lastSave,message:"Directory selection changed; refresh"};
  if(selectionLoaded&&cached.revision!==selectedRevision){invalidateOpened();selectionEpoch++;selectionIntent++;lastSave=null;selected=cached.handle;selectedRevision=cached.revision;notify()}
  else{selected=cached.handle;selectedRevision=cached.revision}
  selectionLoaded=true;const observed=selectionEpoch,current=selected;
  if(!current)return {state:"unselected",name:null,lastSave};
  const state=await current.queryPermission(permission)==="granted"?"ready":"permission";
  if(observed!==selectionEpoch)return {state:"error",name:selected?.name??null,lastSave,message:"Directory selection changed; refresh"};
  return {state,name:current.name,lastSave};
 }catch{return {state:"error",name:selected?.name??null,lastSave,message:"Directory handle unavailable"}}
}
async function replaceSelection(handle:PermissionHandle|null,intent:number){
 await navigator.locks.request("session-companion-directory-v1",{mode:"exclusive"},async()=>{
  if(intent!==selectionIntent)throw Error("Directory selection superseded");
  const saved=await handleCache(handle);invalidateOpened();selected=handle;selectedRevision=saved.revision;selectionLoaded=true;selectionEpoch++;lastSave=null;selectionChannel?.postMessage(saved.revision);notify()
 });
}
export async function chooseDirectory(options:{existingOnly?:boolean;recoverFromStoppedHost?:true}={}):Promise<DirectoryRepository>{
 const picker=(window as Picker).showDirectoryPicker;
 if(!supportsDirectory()||!picker)throw Error("Directory picker unavailable");
 const intent=++selectionIntent,handle=await picker.call(window,{mode:"readwrite",id:"session-companion-data"});
 if(intent!==selectionIntent)throw Error("Directory selection superseded");
 if(options.recoverFromStoppedHost)await recoverStoppedHostDirectory(handle,intent);
 let probe:DirectoryRepository;try{probe=await openDirectoryRepository(handle,!options.existingOnly)}catch(e){if(options.existingOnly&&missing(e))throw Error("This folder does not contain an existing Session Companion repository. Select the transferred folder.");throw e}probe.close();
 await replaceSelection(handle,intent);
 if(intent!==selectionIntent||!selected||!await handle.isSameEntry(selected))throw Error("Directory selection superseded");
 return openSelected(handle,selectionEpoch,selectedRevision)
}
/** Explicit reverse origin handoff. User must close ALL old loopback Master
 * tabs and stop the native process first: Web Locks do not cross origins.
 * Verify committed generations before changing only the ownership marker.
 * No pending Host Play intent is replayed and no namespace is initialized. */
async function recoverStoppedHostDirectory(handle:PermissionHandle,intent:number){
 if(scope()!==PUBLIC_APP||isNativeHostOrigin())throw Error("Open the public application to recover the existing Host folder");
 await navigator.locks.request("session-companion-lan-host-v1",{mode:"exclusive",ifAvailable:true},async hostLock=>{
  if(!hostLock)throw Error("Close other public Master tabs before recovering the folder");
  await navigator.locks.request("session-companion-directory-v1",{mode:"exclusive"},async()=>{
   if(intent!==selectionIntent||await handle.queryPermission(permission)!=="granted")throw Error("Folder selection changed");
   const root=await handle.getDirectoryHandle(ROOT),original=await file(root,"repository.json",4096);
   if(!original)throw Error("Select the original existing Host data folder");
   await readRoot(root,HOST_APP);
   const reviewed=new Map<string,string>();let total=0;
   const entries=root as FileSystemDirectoryHandle&{entries():AsyncIterableIterator<[string,FileSystemHandle]>};
   for await(const [name,entry] of entries.entries()){
    if(name==="repository.json"&&entry.kind==="file")continue;
    if(entry.kind!=="directory"||!canonicalNamespace(name))throw Error("Unknown repository entry; no ownership change made");
    if(reviewed.size>4096)throw Error("Repository recovery inventory limit");
    const dir=await root.getDirectoryHandle(name),generations=new Set<number>();
    for(const slot of ["a","b"] as const){
     const key=name+"/"+slot,raw=await file(dir,"commit-"+slot+".json",4096);
     if(!raw){reviewed.set(key,"");continue;}
     const m=marker(raw),bytes=await file(dir,"generation-"+m.token+".bin",MAX);
     if(!bytes||bytes.length!==m.bytes||await digestBytes(bytes)!==m.digest||generations.has(m.generation))throw Error("Existing data generation needs recovery: "+name);
     generations.add(m.generation);total+=bytes.length;
     if(total>1024*1024*1024)throw Error("Existing data exceeds recovery review limit");
     reviewed.set(key,await digestBytes(raw));
    }
   }
   for(const [key,digest] of reviewed){
    const [name,slot]=key.split("/") as [string,string],dir=await root.getDirectoryHandle(name),raw=await file(dir,"commit-"+slot+".json",4096);
    if((raw?await digestBytes(raw):"")!==digest)throw Error("The old folder changed during review. Close all Host tabs and retry.");
   }
   const before=await file(root,"repository.json",4096);
   if(!before||await digestBytes(before)!==await digestBytes(original)||intent!==selectionIntent||await handle.queryPermission(permission)!=="granted")throw Error("Folder ownership changed during review");
   await write(root,"repository.json",encoder.encode(JSON.stringify({schemaVersion:1,scope:PUBLIC_APP} satisfies RootMarker)));
   await readRoot(root);
  });
 });
}
async function openSelected(handle:PermissionHandle,epoch:number,revision:string){
 // Check the persisted selection under the same-origin directory writer lock.
 // Broadcast is an immediate UX hint, not the authority for fencing writes.
 const guard=async()=>{const cached=await handleCache();if(!cached.handle||cached.revision!==revision||!await handle.isSameEntry(cached.handle))throw Error("Data directory selection changed in another tab; reopen the selected directory");if(await handle.queryPermission(permission)!=="granted")throw Error("Data directory permission revoked; authorize the folder again")};
 const repo=await openDirectoryRepository(handle,false,guard);
 if(epoch!==selectionEpoch||revision!==selectedRevision){repo.close();throw Error("Directory selection changed")}
 return track(repo)
}
export async function reopenDirectory():Promise<DirectoryRepository>{
 const status=await directoryStatus();
 if(status.state!=="ready"||!selected)throw Error("Authorize a data directory first");
 return openSelected(selected,selectionEpoch,selectedRevision)
}
export async function requestDirectoryAccess():Promise<DirectoryRepository>{
 const handle=selected,epoch=selectionEpoch,intent=++selectionIntent;
 if(!handle||await handle.requestPermission(permission)!=="granted")throw Error("Directory permission denied");
 if(epoch!==selectionEpoch||intent!==selectionIntent)throw Error("Directory selection changed");
 // Explicit reauthorization rotates the selection identity, so a permission
 // loss cannot silently restore old peer credentials from disk.
 await replaceSelection(handle,intent);
 return openSelected(handle,selectionEpoch,selectedRevision)
}
export async function disconnectDirectory(){await replaceSelection(null,++selectionIntent)}

/** Publish an already validated migration snapshot to a new folder. No root marker
 * is published until every namespace has been durably written and read back. */
export async function publishFreshDirectorySnapshot(destination:FileSystemDirectoryHandle,entries:ReadonlyMap<string,Uint8Array>):Promise<DirectoryCopyResult>{
 if(!navigator.locks)throw Error("Exclusive directory writes unavailable");
 const rows=[...entries].sort(([a],[b])=>a.localeCompare(b));let bytes=0;
 if(rows.length>2048)throw Error("Migration namespace limit");
 for(const [key,value] of rows){if(!canonicalNamespace(key)||!(value instanceof Uint8Array)||value.length>MAX)throw Error("Invalid migration namespace");bytes+=value.length;if(bytes>512*1024*1024)throw Error("Migration exceeds 512 MiB")}
 return navigator.locks.request("session-companion-directory-v1",{mode:"exclusive"},async()=>{
  try{await destination.getDirectoryHandle(ROOT);throw Error("Destination already contains application data; choose a fresh folder")}catch(e){if(!missing(e))throw e}
  const target=await destination.getDirectoryHandle(ROOT,{create:true});
  try{
   for(const [key,value] of rows){const data=Uint8Array.from(value),m:Marker={schemaVersion:1,generation:1,token:crypto.randomUUID(),digest:await digestBytes(data),bytes:data.length,at:new Date().toISOString()},dir=await target.getDirectoryHandle(key,{create:true});await write(dir,"generation-"+m.token+".bin",data);await write(dir,"commit-a.json",encoder.encode(JSON.stringify(m)))}
   await write(target,"repository.json",encoder.encode(JSON.stringify({schemaVersion:1,scope:scope()})));await readRoot(target);
   return {folder:destination.name,namespaces:rows.length,bytes,completedAt:new Date().toISOString()};
  }catch(e){throw Error("Migration not confirmed; the destination may contain incomplete files. Choose a fresh folder to retry.",{cause:e})}
 });
}
export async function chooseMigrationDestination():Promise<FileSystemDirectoryHandle>{
 const picker=(window as Picker).showDirectoryPicker;if(!picker||!supportsDirectory())throw Error("Directory picker unavailable");
 return picker.call(window,{mode:"readwrite",id:"session-companion-migration"});
}

/** Explicit review of damaged namespaces; a scan does not change any disk data. */
export async function inspectSelectedDirectoryRecovery():Promise<DirectoryRecoveryReview>{
 const repo=await reopenDirectory(),epoch=directorySelectionEpoch();
 try{const scan=recoveryScans.get(repo);if(!scan)throw Error("Recovery scan unavailable");const entries=await scan();if(epoch!==directorySelectionEpoch())throw Error("Data directory changed; inspect it again");return {folder:repo.name,epoch,entries}}finally{repo.close()}
}
/** Restore the exact reviewed valid generation. Require the host lock so recovery
 * cannot reintroduce a revoked peer into a still-running authority. Restart fences old peers. */
export async function recoverSelectedDirectoryEntry(review:DirectoryRecoveryReview,entry:DirectoryRecoveryEntry){
 if(entry.state!=="recoverable"||!canonicalNamespace(entry.key)||!review.entries.some(e=>e.state==="recoverable"&&e.key===entry.key&&sameDiskPreimage(e.preimage,entry.preimage)))throw Error("Review a recoverable generation first");
 if(!navigator.locks)throw Error("Exclusive recovery unavailable");
 return navigator.locks.request("session-companion-lan-host-v1",{mode:"exclusive",ifAvailable:true},async lock=>{
  if(!lock)throw Error("Stop the browser host in every tab before recovering data");
  if(review.epoch!==directorySelectionEpoch())throw Error("Directory selection changed; inspect it again");
  let repo=await reopenDirectory();try{if(review.epoch!==directorySelectionEpoch()||repo.name!==review.folder)throw Error("Directory selection changed; inspect it again");
   if(entry.key==="live-authority"||entry.key==="live-selection"){const disk=await repo.read(entry.key);if(!sameDiskPreimage(disk,entry.preimage)||!selected)throw Error("Recovery precondition changed");const handle=selected;repo.close();await replaceSelection(handle,++selectionIntent);repo=await reopenDirectory()}
   return await repo.recover(entry.key,entry.preimage)}finally{repo.close()}
 });
}

/** Explicit ownership transfer from the existing public origin to the fixed installed
 * loopback origin. No copy, no relaxed root validation, no parallel active writer.
 * The caller stops the live browser authority and obtains confirmation first.
 * Old-origin tabs are fenced by their own writer lock and the exact changed root.
 * The new origin must explicitly regrant the same directory through its picker.
 */
export async function handoffSelectedDirectoryToNativeHost(options:HostHandoffRequest):Promise<{folder:string;target:string;nonce:string}>{
 if(!options.expectedIdentity||!validCandidate(options.candidate))throw Error("Invalid reviewed Host transfer");const play=checkedHandoffPlay(options.play);
 if(scope()!==PUBLIC_APP||isNativeHostOrigin())throw Error("Open the current public Master application to transfer its data folder");
 const ready=await probeNativeHost();if(ready.state!=="ready"||ready.host.candidate!==options.candidate)throw Error("Start the compatible installed local Host first");
 const status=await directoryStatus(),handle=selected,epoch=selectionEpoch,revision=selectedRevision;
 if(status.state!=="ready"||!handle||revision!==options.expectedIdentity)throw Error("Authorize and review the current data directory first");
 return navigator.locks.request("session-companion-lan-host-v1",{mode:"exclusive",ifAvailable:true},async hostLock=>{
  if(!hostLock)throw Error("Stop the browser host in every tab before transferring the directory");
  return navigator.locks.request("session-companion-directory-v1",{mode:"exclusive"},async()=>{
   const current=await handleCache();if(epoch!==selectionEpoch||revision!==current.revision||!current.handle||!await handle.isSameEntry(current.handle)||await handle.queryPermission(permission)!=="granted")throw Error("Directory selection changed; review again");
   const root=await handle.getDirectoryHandle(ROOT);await readRoot(root);
   const fresh=await probeNativeHost();if(fresh.state!=="ready"||fresh.host.candidate!==options.candidate)throw Error("Compatible Host is no longer ready");
   if(epoch!==selectionEpoch||revision!==selectedRevision)throw Error("Directory selection changed; review again");
   const nonce=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,"0")).join("");
   const handoff:HostHandoffTicket={nonceHash:await digestBytes(encoder.encode(nonce)),candidate:options.candidate,play,expiresAt:Date.now()+10*60*1000};
   // FileSystemWritableFileStream close atomically replaces this one marker. The
   // canonical namespace data, generation tokens, receipts and exact archive bytes
   // are unchanged. Old-origin reads now fail closed; never auto-initialize a copy.
   const bytes=encoder.encode(JSON.stringify({schemaVersion:2,scope:HOST_APP,handoff} satisfies RootMarker));
   await write(root,"repository.json",bytes);
   const actual=await file(root,"repository.json",4096);if(!actual||await digestBytes(actual)!==await digestBytes(bytes))throw Error("Directory transfer not confirmed");
   // Invalidate all old-origin handles. Even if cache cleanup fails, the new root
   // scope prevents old-origin reads/writes. Do not silently roll back a confirmed transfer.
   try{const saved=await handleCache(null);invalidateOpened();selected=null;selectedRevision=saved.revision;selectionLoaded=true;selectionEpoch++;selectionIntent++;lastSave=null;selectionChannel?.postMessage(saved.revision);notify()}
   catch{forgetSelection()}
   return {folder:handle.name,target:HOST_APP,nonce}
  })
 })
}

/** A transferred directory itself authenticates the handoff. Consume exactly
 * once under its writer lock; ordinary backups emit a v1 marker (no proof).
 * A failed or expired proof never starts a session or initializes a folder. */
export async function consumeNativeHostHandoff(claim:HostHandoffClaim):Promise<{identity:string;play:HostHandoffPlay|null}>{
 if(!isNativeHostOrigin()||scope()!==HOST_APP||!validHash(claim.nonce)||!validCandidate(claim.candidate))throw Error("Invalid local Host handoff");
 const play=checkedHandoffPlay(claim.play),status=await directoryStatus(),handle=selected,epoch=selectionEpoch,revision=selectedRevision;
 if(status.state!=="ready"||!handle||!revision)throw Error("Select the transferred data folder first");
 const nonceHash=await digestBytes(encoder.encode(claim.nonce));
 return navigator.locks.request("session-companion-directory-v1",{mode:"exclusive"},async()=>{
  const current=await handleCache();if(epoch!==selectionEpoch||revision!==current.revision||!current.handle||!await handle.isSameEntry(current.handle)||await handle.queryPermission(permission)!=="granted")throw Error("Directory selection changed; select the transferred folder again");
  const root=await handle.getDirectoryHandle(ROOT),marker=await readRoot(root);
  if(marker.schemaVersion!==2||marker.handoff.expiresAt<=Date.now()||marker.handoff.nonceHash!==nonceHash||marker.handoff.candidate!==claim.candidate||!sameHandoffPlay(marker.handoff.play,play))throw Error("Transfer proof does not match this folder, has expired or was already used. Select the transferred folder or continue manually.");
  await write(root,"repository.json",encoder.encode(JSON.stringify({schemaVersion:1,scope:HOST_APP} satisfies RootMarker)));
  const confirmed=await readRoot(root);if(confirmed.schemaVersion!==1)throw Error("Transfer proof consumption not confirmed");
  return {identity:revision,play};
 });
}

/** Review/abandon an interrupted local transfer. The directory is already
 * fenced to HOST_APP; never restore public ownership or authorize Play. */
export type NativeTransferReview={identity:string;folder:string;markerDigest:string;expired:boolean};
export async function reviewNativeHostTransfer():Promise<NativeTransferReview|null>{
 if(!isNativeHostOrigin()||scope()!==HOST_APP)return null;
 const status=await directoryStatus(),handle=selected,epoch=selectionEpoch,revision=selectedRevision;
 if(status.state!=="ready"||!handle||!revision)throw Error("Grant access to the existing data folder.");
 return navigator.locks.request("session-companion-directory-v1",{mode:"exclusive"},async()=>{
  const current=await handleCache();if(epoch!==selectionEpoch||revision!==current.revision||!current.handle||!await handle.isSameEntry(current.handle)||await handle.queryPermission(permission)!=="granted")throw Error("Data folder changed; select it again.");
  const root=await handle.getDirectoryHandle(ROOT),marker=await readRoot(root);
  if(marker.schemaVersion===1)return null;
  const bytes=await file(root,"repository.json",4096);if(!bytes)throw Error("Transfer marker missing.");
  return {identity:revision,folder:handle.name,markerDigest:await digestBytes(bytes),expired:marker.handoff.expiresAt<=Date.now()};
 });
}
export async function abandonNativeHostTransfer(review:NativeTransferReview):Promise<void>{
 if(!isNativeHostOrigin()||scope()!==HOST_APP||!validHash(review.markerDigest))throw Error("Review the local transferred folder first.");
 const status=await directoryStatus(),handle=selected,epoch=selectionEpoch,revision=selectedRevision;
 if(status.state!=="ready"||!handle||revision!==review.identity||handle.name!==review.folder)throw Error("Data folder changed; review it again.");
 return navigator.locks.request("session-companion-directory-v1",{mode:"exclusive"},async()=>{
  const current=await handleCache();if(epoch!==selectionEpoch||revision!==current.revision||!current.handle||!await handle.isSameEntry(current.handle)||await handle.queryPermission(permission)!=="granted")throw Error("Data folder changed; review it again.");
  const root=await handle.getDirectoryHandle(ROOT),marker=await readRoot(root),bytes=await file(root,"repository.json",4096);
  if(marker.schemaVersion!==2||!bytes||await digestBytes(bytes)!==review.markerDigest)throw Error("Transfer changed or was already completed. Refresh the folder.");
  await write(root,"repository.json",encoder.encode(JSON.stringify({schemaVersion:1,scope:HOST_APP} satisfies RootMarker)));
  const confirmed=await readRoot(root);if(confirmed.schemaVersion!==1)throw Error("Local transfer recovery not confirmed.");
 });
}
