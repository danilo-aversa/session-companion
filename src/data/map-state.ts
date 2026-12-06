import {scopeKey,type MapScope,type MapDocument,type MapSessionState,type MapAction,type MapStateStore} from "../domain/map/contracts.ts";
import {validateScope,initialMapState,validateMapState,reduceMapState} from "../domain/map/state.ts";
import {validateMap} from "../domain/map/geometry.ts";
import {digestBytes} from "../domain/adventure/zip.ts";
import {reject} from "../domain/adventure/contracts.ts";
import type {DirectoryRepository} from "./directory-repository.ts";
import {parseStrictJson} from "../domain/adventure/json.ts";
import {exact} from "../domain/character/validate.ts";
const STORE="sessions";
// Only the canonical, recursively frozen output of validateMap is cached.
const fingerprints=new WeakMap<MapDocument,Promise<string>>();
function mapFingerprint(map:MapDocument):Promise<string>{let pending=fingerprints.get(map);if(!pending){pending=digestBytes(new TextEncoder().encode(JSON.stringify(map)));fingerprints.set(map,pending);void pending.catch(()=>{if(fingerprints.get(map)===pending)fingerprints.delete(map);});}return pending;}
export async function openMapStateStore(repository?:DirectoryRepository):Promise<MapStateStore>{
 if(repository)return openDirectoryMapStateStore(repository);
 const opening=indexedDB.open("session-companion-map-state",1);opening.onupgradeneeded=()=>opening.result.createObjectStore(STORE,{keyPath:"key"});
 const db=await new Promise<IDBDatabase>((resolve,fail)=>{let blocked=false;opening.onerror=()=>fail(opening.error);opening.onblocked=()=>{blocked=true;fail(Error("Map state storage blocked"));};opening.onsuccess=()=>{if(blocked)opening.result.close();else resolve(opening.result);};});db.onversionchange=()=>db.close();
 async function run(scope:MapScope,source:MapDocument,change?:{version:number;action:MapAction}):Promise<MapSessionState>{
  const map=validateMap(source),s=validateScope(scope),key=scopeKey(s),initial=initialMapState(s,map),fingerprint=await mapFingerprint(map);
  return new Promise((resolve,fail)=>{
   const tx=db.transaction(STORE,change?"readwrite":"readonly"),os=tx.objectStore(STORE),req=os.get(key);let result:MapSessionState|undefined,error:unknown;
   tx.oncomplete=()=>result?resolve(result):fail(Error("Map state transaction without result"));
   tx.onabort=()=>fail(error??tx.error??Error("Map state transaction aborted"));
   req.onsuccess=()=>{try{if(req.result&&req.result.fingerprint!==fingerprint)reject("MAP_CONFLICT","state","Source geometry differs; choose a new session identity");const current=req.result?validateMapState(req.result.state,s,map):initial;if(!change){result=current;return;}if(current.version!==change.version)reject("MAP_CONFLICT","state","Map state changed; reload before applying");result=reduceMapState(current,map,change.action);os.put({key,fingerprint,state:result});}catch(e){error=e;tx.abort();}};
  });
 }
 return {get:(s,m)=>run(s,m),apply:(s,m,version,action)=>navigator.locks?withMapDraftFence(s,()=>run(s,m,{version,action})):run(s,m,{version,action}),close:()=>db.close()};
}

/** Serialize a reviewed live publication with other same-origin writes to this exact private map draft. Separate from the directory writer lock; never hold the directory lock across a live command. */
export async function withMapDraftFence<T>(scope:MapScope,work:()=>Promise<T>):Promise<T>{
 if(!navigator.locks)throw Error("Exclusive map draft lock unavailable");
 return await navigator.locks.request("session-companion-map-draft-v1:"+scopeKey(validateScope(scope)),{mode:"exclusive"},()=>work());
}
export async function openDirectoryMapStateStore(repo:DirectoryRepository):Promise<MapStateStore>{
 let closed=false;async function run(scope:MapScope,source:MapDocument,change?:{version:number;action:MapAction}){if(closed)throw Error("Map store closed");const map=validateMap(source),s=validateScope(scope),fingerprint=await mapFingerprint(map),key="map-"+await digestBytes(new TextEncoder().encode(scopeKey(s))),disk=await repo.read(key);if(disk.recovered)throw Error("Explicit map recovery required");let state=initialMapState(s,map);if(disk.bytes){const o=exact(parseStrictJson(disk.bytes,"map state"),["fingerprint","state"],"map");if(o.fingerprint!==fingerprint)reject("MAP_CONFLICT","state","Geometry differs");state=validateMapState(o.state,s,map)}if(!change)return state;if(state.version!==change.version)reject("MAP_CONFLICT","state","Map state changed");const next=reduceMapState(state,map,change.action);if(closed)throw Error("Map store closed");await repo.commit(key,disk,new TextEncoder().encode(JSON.stringify({fingerprint,state:next})));return next}return {get:(s,m)=>run(s,m),apply:(s,m,version,action)=>withMapDraftFence(s,()=>run(s,m,{version,action})),close(){closed=true}}
}
export async function migrateMapStateToDirectory(legacy:MapStateStore,repo:DirectoryRepository,scope:MapScope,source:MapDocument){const map=validateMap(source),s=validateScope(scope),state=validateMapState(await legacy.get(s,map),s,map),fingerprint=await mapFingerprint(map),key="map-"+await digestBytes(new TextEncoder().encode(scopeKey(s))),disk=await repo.read(key);if(disk.generation!==0||disk.recovered)throw Error("Migration destination not empty");return repo.commit(key,disk,new TextEncoder().encode(JSON.stringify({fingerprint,state})))}

/** Aggregate migration consumes the reviewed persisted row, never get()'s initial-state fallback. */
export async function migratePersistedMapRowToDirectory(raw:unknown,repo:DirectoryRepository,scope:MapScope,source:MapDocument){
 const map=validateMap(source),s=validateScope(scope),row=exact(raw,["key","fingerprint","state"],"legacy map"),canonical=scopeKey(s),fingerprint=await mapFingerprint(map);
 if(row.key!==canonical)throw Error("Legacy map key differs from its stored scope");
 if(row.fingerprint!==fingerprint)throw Error("Legacy map source fingerprint differs");
 const state=validateMapState(row.state,s,map);
 const key="map-"+await digestBytes(new TextEncoder().encode(canonical)),before=await repo.read(key);
 if(before.generation!==0||before.recovered)throw Error("Migration destination not empty");
 const saved=await repo.commit(key,before,new TextEncoder().encode(JSON.stringify({fingerprint,state})));
 const reopened=await openDirectoryMapStateStore(repo);
 try{if(JSON.stringify(await reopened.get(s,map))!==JSON.stringify(state))throw Error("Migrated map readback differs");return saved}finally{reopened.close()}
}
