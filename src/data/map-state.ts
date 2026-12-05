import {scopeKey,type MapScope,type MapDocument,type MapSessionState,type MapAction,type MapStateStore} from "../domain/map/contracts.ts";
import {validateScope,initialMapState,validateMapState,reduceMapState} from "../domain/map/state.ts";
import {reject} from "../domain/adventure/contracts.ts";
const STORE="sessions";
export async function openMapStateStore():Promise<MapStateStore>{
 const opening=indexedDB.open("session-companion-map-state",1);opening.onupgradeneeded=()=>opening.result.createObjectStore(STORE,{keyPath:"key"});
 const db=await new Promise<IDBDatabase>((resolve,fail)=>{let blocked=false;opening.onerror=()=>fail(opening.error);opening.onblocked=()=>{blocked=true;fail(Error("Map state storage blocked"));};opening.onsuccess=()=>{if(blocked)opening.result.close();else resolve(opening.result);};});db.onversionchange=()=>db.close();
 function run(scope:MapScope,map:MapDocument,change?:{version:number;action:MapAction}):Promise<MapSessionState>{
  const s=validateScope(scope),key=scopeKey(s),initial=initialMapState(s,map);
  return new Promise((resolve,fail)=>{
   const tx=db.transaction(STORE,change?"readwrite":"readonly"),os=tx.objectStore(STORE),req=os.get(key);let result:MapSessionState|undefined,error:unknown;
   tx.oncomplete=()=>result?resolve(result):fail(Error("Map state transaction without result"));
   tx.onabort=()=>fail(error??tx.error??Error("Map state transaction aborted"));
   req.onsuccess=()=>{try{const current=req.result?validateMapState(req.result.state,s,map):initial;if(!change){result=current;return;}if(current.version!==change.version)reject("MAP_CONFLICT","state","Map state changed; reload before applying");result=reduceMapState(current,map,change.action);os.put({key,state:result});}catch(e){error=e;tx.abort();}};
  });
 }
 return {get:(s,m)=>run(s,m),apply:(s,m,version,action)=>run(s,m,{version,action}),close:()=>db.close()};
}
