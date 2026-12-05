import {type DirectoryRepository,type DiskSnapshot,sameDiskPreimage,chooseMigrationDestination,publishFreshDirectorySnapshot} from "./directory-repository.ts";
import {openNativeLibrary} from "./native-library.ts";
import {openCharacterStore} from "./character-store.ts";
import {openDraftStore} from "./draft-store.ts";
import {migratePersistedMapRowToDirectory} from "./map-state.ts";
import {scopeKey} from "../domain/map/contracts.ts";
import {migrateSessionToolsToDirectory} from "./session-tools.ts";
import {migrateNativeLibraryToDirectory} from "./directory-native-library.ts";
import {migrateCharactersToDirectory} from "./directory-character-store.ts";
import {migrateDraftsToDirectory} from "./directory-draft-store.ts";
import {digestBytes} from "../domain/adventure/zip.ts";
import {validateScope} from "../domain/map/state.ts";
import {keyValue,exact} from "../domain/character/validate.ts";
import {validId} from "../domain/adventure/contracts.ts";
import {THEME_KEY} from "../app/preferences.ts";

const empty=():DiskSnapshot=>({generation:0,token:null,bytes:null,recovered:false,lastSave:null});
function staging(){
 const rows=new Map<string,DiskSnapshot>();let total=0;
 const read=(key:string):DiskSnapshot=>rows.has(key)?structuredClone(rows.get(key)!):empty();
 const repo:DirectoryRepository={name:"migration staging",async read(key){return read(key)},async commit(key,expected,bytes){
  const before=read(key);if(!sameDiskPreimage(before,expected)||before.generation!==0)throw Error("Duplicate migration namespace");
  total+=bytes.length;if(total>512*1024*1024||rows.size>=2048)throw Error("Migration limit exceeded");
  const next={generation:1,token:crypto.randomUUID(),bytes:Uint8Array.from(bytes),recovered:false,lastSave:new Date().toISOString()};rows.set(key,next);return structuredClone(next);
 },async recover(){throw Error("Staging cannot recover")},close(){}};
 return {repo,entries:()=>new Map([...rows].map(([key,value])=>[key,value.bytes!]))};
}
function readLegacyRows(name:string,max:number):Promise<unknown[]>{
 return new Promise((resolve,reject)=>{
  const opening=indexedDB.open(name);let absent=false,blocked=false;
  opening.onupgradeneeded=()=>{absent=true;opening.transaction?.abort()};
  opening.onblocked=()=>{blocked=true;reject(Error("Legacy archive unavailable"))};
  opening.onerror=()=>absent?resolve([]):reject(opening.error);
  opening.onsuccess=()=>{const db=opening.result;if(blocked){db.close();return}
   try{const tx=db.transaction("sessions","readonly"),store=tx.objectStore("sessions"),count=store.count();let rows:unknown[]=[];
   count.onsuccess=()=>{if(count.result>max){tx.abort();return}const all=store.getAll();all.onsuccess=()=>{rows=all.result}};
   tx.oncomplete=()=>{db.close();resolve(rows)};tx.onabort=()=>{db.close();reject(tx.error??Error("Legacy session inventory exceeds limit or could not be read"))}
   }catch(e){db.close();reject(e)}
  }
 })
}
async function fingerprint(bytes:Uint8Array){return digestBytes(bytes)}
/** Explicit copy of verified legacy native/character/Studio/map/F/settings. Old
 * hosted and LAN diagnostic sessions are deliberately not silently promoted. */
export async function migrateLegacyBrowserDataToFolder(destination:FileSystemDirectoryHandle){
 const staged=staging(),native=await openNativeLibrary();
 try{const characters=await openCharacterStore();try{const drafts=await openDraftStore();try{

  const mapRows=await readLegacyRows("session-companion-map-state",1024),toolRows=await readLegacyRows("session-companion-tools",32);
  const theme=localStorage.getItem(THEME_KEY);
  // Stage the exact reviewed archive bytes, never a second independent read.
  // This prevents a transient change-and-revert between fingerprint and staging
  // from publishing bytes that were not in the reviewed snapshots.
  async function capture<T>(read:()=>Promise<Uint8Array>,stage:(bytes:Uint8Array)=>Promise<T>){const bytes=await read(),digest=await fingerprint(bytes);return {digest,result:await stage(bytes)}}
  const n=await capture(()=>native.exportBackup(),bytes=>migrateNativeLibraryToDirectory(native,staged.repo,bytes));
  const c=await capture(()=>characters.exportBackup(),bytes=>migrateCharactersToDirectory(characters,staged.repo,bytes));
  const d=await capture(()=>drafts.exportBackup(),bytes=>migrateDraftsToDirectory(drafts,staged.repo,bytes));
  const before=[n.digest,c.digest,d.digest],nativeResult=n.result,characterResult=c.result,draftResult=d.result;
  const stagedNative=await openNativeLibrary(staged.repo);
  try{const list=await stagedNative.list();
  async function source(id:string,revision:string){const entry=list.find(row=>row.id===id&&row.revision===revision),adventure=entry&&await stagedNative.get({id,revision});if(!entry||!adventure)throw Error("Legacy session refers to a missing native adventure; preserve the browser archive and resolve the reference first");return {entry,adventure}}
  for(const raw of mapRows){
   const row=exact(raw,["key","fingerprint","state"],"legacy map"),state=row.state as {scope?:unknown},scope=validateScope(state.scope);
   if(row.key!==scopeKey(scope))throw Error("Legacy map key differs from its stored scope");
   const {adventure}=await source(scope.id,scope.revision),map=adventure.maps?.find(m=>m.id===scope.mapId);
   if(!map)throw Error("Legacy map source no longer exists");await migratePersistedMapRowToDirectory(raw,staged.repo,scope,map)
  }
  for(const raw of toolRows){
   const row=exact(raw,["key","state","undo","receipts"],"legacy tools"),state=row.state as {scope?:{id?:unknown;revision?:unknown;sessionId?:unknown};sourceDigest?:unknown};
   if(!state.scope||!validId(state.scope.sessionId))throw Error("Invalid legacy tool scope");
   const key=keyValue({id:state.scope.id,revision:state.scope.revision}),{entry,adventure}=await source(key.id,key.revision);
   if(entry.digest!==state.sourceDigest)throw Error("Legacy tools source digest differs");
   await migrateSessionToolsToDirectory({adventure,sourceDigest:entry.digest,sessionId:state.scope.sessionId},staged.repo,raw);
  }
  }finally{stagedNative.close()}
  if(theme!==null&&theme!=="light"&&theme!=="dark")throw Error("Invalid legacy theme; review browser settings before migrating");
  if(theme==="light"||theme==="dark"){const current=await staged.repo.read("settings");await staged.repo.commit("settings",current,new TextEncoder().encode(theme))}
  const after=await Promise.all([native.exportBackup(),characters.exportBackup(),drafts.exportBackup()].map(async p=>fingerprint(await p)));
  if(before.some((v,i)=>v!==after[i])||JSON.stringify(mapRows)!==JSON.stringify(await readLegacyRows("session-companion-map-state",1024))||JSON.stringify(toolRows)!==JSON.stringify(await readLegacyRows("session-companion-tools",32))||theme!==localStorage.getItem(THEME_KEY))throw Error("Browser archives changed during migration. Close other editing tabs and retry.");
  const result=await publishFreshDirectorySnapshot(destination,staged.entries());
  return {...result,adventures:nativeResult.revisions,characters:characterResult.records,drafts:draftResult.drafts,mapSessions:mapRows.length,toolSessions:toolRows.length};
 }finally{drafts.close()}}finally{characters.close()}}finally{native.close()}
}
export async function migrateLegacyBrowserData(){const destination=await chooseMigrationDestination();return migrateLegacyBrowserDataToFolder(destination)}
