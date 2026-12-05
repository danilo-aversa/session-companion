import {digestBytes} from "../domain/adventure/zip.ts";
import {parseStrictJson} from "../domain/adventure/json.ts";
import {exact} from "../domain/character/validate.ts";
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
async function readRoot(root:FileSystemDirectoryHandle){const bytes=await file(root,"repository.json",4096);if(!bytes)throw Error("Repository marker missing");const o=exact(parseStrictJson(bytes,"repository"),["schemaVersion","scope"],"repository");if(o.schemaVersion!==1||o.scope!==scope())throw Error("Repository belongs to a different application origin or channel")}
async function openRoot(handle:FileSystemDirectoryHandle,initialize:boolean){let root:FileSystemDirectoryHandle;try{root=await handle.getDirectoryHandle(ROOT)}catch(e){if(!missing(e)||!initialize)throw e;root=await handle.getDirectoryHandle(ROOT,{create:true});await write(root,"repository.json",encoder.encode(JSON.stringify({schemaVersion:1,scope:scope()})))}await readRoot(root);return root}
export async function openDirectoryRepository(handle:FileSystemDirectoryHandle,initialize=false):Promise<DirectoryRepository>{
 if(!navigator.locks)throw Error("Exclusive directory writes unavailable");const root=await navigator.locks.request("session-companion-directory-v1",{mode:"exclusive"},()=>openRoot(handle,initialize));let closed=false;
 function active(){if(closed)throw Error("Directory repository closed")}
 async function readInternal(key:string){active();await readRoot(root);let dir:FileSystemDirectoryHandle;try{dir=await root.getDirectoryHandle(validKey(key))}catch(e){if(missing(e))return {dir:null,marker:null,slot:null,other:null,bytes:null,recovered:false};throw e}
 const valid:{marker:Marker;slot:"a"|"b";bytes:Uint8Array}[]=[];let damaged=0;
 for(const slot of ["a","b"] as const){let raw:Uint8Array|null;try{raw=await file(dir,"commit-"+slot+".json",4096);if(!raw)continue;const m=marker(raw),b=await file(dir,"generation-"+m.token+".bin",MAX);if(!b||b.length!==m.bytes||await digestBytes(b)!==m.digest)throw Error("Invalid generation");valid.push({marker:m,slot,bytes:b})}catch(e){if(e instanceof DOMException&&e.name!=="NotFoundError")throw e;damaged++}}
 valid.sort((a,b)=>b.marker.generation-a.marker.generation);if(!valid.length&&damaged)throw Error("No verified generation available");if(valid.length===2&&valid[0]!.marker.generation===valid[1]!.marker.generation)throw Error("Conflicting disk generations");const best=valid[0];return {dir,marker:best?.marker??null,slot:best?.slot??null,other:valid[1]?.marker??null,bytes:best?.bytes??null,recovered:damaged>0};
 }
 const snapshot=(x:Awaited<ReturnType<typeof readInternal>>):DiskSnapshot=>({generation:x.marker?.generation??0,token:x.marker?.token??null,bytes:x.bytes,lastSave:x.marker?.at??null,recovered:x.recovered});
 const lock=<T>(fn:()=>Promise<T>)=>navigator.locks.request("session-companion-directory-v1",{mode:"exclusive"},fn);
 async function commitInternal(key:string,expected:DiskPreimage,bytes:Uint8Array,repair:boolean):Promise<DiskSnapshot>{
 active();if(!(bytes instanceof Uint8Array)||bytes.length>MAX)throw Error("Disk payload limit");const detached=Uint8Array.from(bytes),preimage={generation:expected.generation,token:expected.token,recovered:expected.recovered};
 return lock(async()=>{active();const current=await readInternal(key);if(!sameDiskPreimage(snapshot(current),preimage))throw Error("Directory preimage conflict");if(current.recovered&&!repair)throw Error("Explicit recovery required before writing");if(repair&&!current.recovered)throw Error("No damaged commit to recover");
 const dir=current.dir??await root.getDirectoryHandle(validKey(key),{create:true}),next:Marker={schemaVersion:1,generation:preimage.generation+1,token:crypto.randomUUID(),digest:await digestBytes(detached),bytes:detached.length,at:new Date().toISOString()};
 if(!Number.isSafeInteger(next.generation))throw Error("Generation exhausted");
 await write(dir,"generation-"+next.token+".bin",detached);
 // Recheck the disk head after staging immutable bytes; this detects observable external writes.
 const before=await readInternal(key);active();if(!sameDiskPreimage(snapshot(before),preimage))throw Error("Directory changed while saving");
 const slot=current.slot==="a"?"b":"a";await write(dir,"commit-"+slot+".json",encoder.encode(JSON.stringify(next)));
 const confirmed=await readInternal(key);if(confirmed.marker?.token!==next.token||confirmed.recovered)throw Error("Disk commit readback failed");
 // Only the displaced known older generation is eligible for cleanup. Keep previous valid generation.
 if(current.other&&current.other.token!==current.marker?.token)try{await dir.removeEntry("generation-"+current.other.token+".bin")}catch{/* Never invalidate a confirmed save because cleanup failed */}
 lastSave=next.at;notify();return snapshot(confirmed)
 });
 }
 return {name:handle.name,async read(key){return lock(async()=>{const value=snapshot(await readInternal(key));active();return value})},commit:(key,expected,bytes)=>commitInternal(key,expected,bytes,false),async recover(key,expected){const preimage={generation:expected.generation,token:expected.token,recovered:expected.recovered};const current=await lock(async()=>snapshot(await readInternal(key)));if(!current.bytes||!current.recovered||!sameDiskPreimage(current,preimage))throw Error("Recovery precondition failed");return commitInternal(key,preimage,current.bytes,true)},close(){closed=true}};
}
let selected:PermissionHandle|null=null,lastSave:string|null=null,selectionEpoch=0,selectionIntent=0;const opened=new Set<DirectoryRepository>();
function invalidateOpened(){for(const repo of opened)repo.close();opened.clear()}
function track(repo:DirectoryRepository){opened.add(repo);const close=repo.close;repo.close=()=>{opened.delete(repo);close()};return repo}const listeners=new Set<()=>void>();const notify=()=>{for(const listener of listeners)try{listener()}catch{/* observers do not own commits */}};
export const directorySelectionEpoch=()=>selectionEpoch;
export const subscribeDirectory=(fn:()=>void)=>{listeners.add(fn);return ()=>listeners.delete(fn)};
async function handleCache(value?:PermissionHandle|null):Promise<PermissionHandle|null>{const db=await new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open("session-companion-directory-handle",1);r.onupgradeneeded=()=>r.result.createObjectStore("handle");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error("Handle cache blocked"))});try{return await new Promise((resolve,reject)=>{const tx=db.transaction("handle",value===undefined?"readonly":"readwrite"),store=tx.objectStore("handle");let result:PermissionHandle|null=value??null;if(value===undefined){const r=store.get("selected");r.onsuccess=()=>{result=r.result??null}}else if(value===null)store.delete("selected");else store.put(value,"selected");tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(tx.error??Error("Handle cache failed"))})}finally{db.close()}}
export function supportsDirectory(){return isSecureContext&&typeof (window as Picker).showDirectoryPicker==="function"&&!!navigator.locks}
export async function directoryStatus():Promise<DirectoryStatus>{
 if(!supportsDirectory())return {state:"unsupported",name:null,lastSave};
 try{const epoch=selectionEpoch;const handle=selected??await handleCache();if(epoch!==selectionEpoch)return {state:"error",name:selected?.name??null,lastSave,message:"Directory selection changed; refresh"};selected??=handle;const current=selected;if(!current)return {state:"unselected",name:null,lastSave};const state=await current.queryPermission(permission)==="granted"?"ready":"permission";if(epoch!==selectionEpoch)return {state:"error",name:selected?.name??null,lastSave,message:"Directory selection changed; refresh"};return {state,name:current.name,lastSave}}catch{return {state:"error",name:selected?.name??null,lastSave,message:"Directory handle unavailable"}}
}
async function replaceSelection(handle:PermissionHandle|null,intent:number){
 await navigator.locks.request("session-companion-directory-v1",{mode:"exclusive"},async()=>{if(intent!==selectionIntent)throw Error("Directory selection superseded");await handleCache(handle);invalidateOpened();selected=handle;selectionEpoch++;lastSave=null;notify()});
}
export async function chooseDirectory():Promise<DirectoryRepository>{
 const picker=(window as Picker).showDirectoryPicker;if(!supportsDirectory()||!picker)throw Error("Directory picker unavailable");const intent=++selectionIntent;const handle=await picker.call(window,{mode:"readwrite",id:"session-companion-data"});if(intent!==selectionIntent)throw Error("Directory selection superseded");const repo=await openDirectoryRepository(handle,true);try{await replaceSelection(handle,intent);if(intent!==selectionIntent||selected!==handle)throw Error("Directory selection superseded");return track(repo)}catch(e){repo.close();throw e}
}
async function openSelected(handle:PermissionHandle,epoch:number){const repo=await openDirectoryRepository(handle);if(epoch!==selectionEpoch||selected!==handle){repo.close();throw Error("Directory selection changed")}return track(repo)}
export async function reopenDirectory():Promise<DirectoryRepository>{const epoch=selectionEpoch,status=await directoryStatus();if(status.state!=="ready"||!selected||epoch!==selectionEpoch)throw Error("Authorize a data directory first");return openSelected(selected,epoch)}
export async function requestDirectoryAccess():Promise<DirectoryRepository>{const handle=selected,epoch=selectionEpoch;if(!handle||await handle.requestPermission(permission)!=="granted")throw Error("Directory permission denied");const repo=await openSelected(handle,epoch);notify();return repo}
export async function disconnectDirectory(){await replaceSelection(null,++selectionIntent)}
