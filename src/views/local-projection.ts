import type { NativeStore } from "../domain/adventure/contracts";
import type { MapDocument, MapScope, MapSessionState, MapStateStore, ProjectionDTO } from "../domain/map/contracts";
import { scopeKey } from "../domain/map/contracts";
import { projectMap } from "../domain/map/projection";
import { openMapStateStore } from "../data/map-state";
import { directorySelectionEpoch,subscribeDirectory,type DirectoryRepository } from "../data/directory-repository";
import { openProjectionPublisher, type ProjectionPublisher } from "../app/projection-channel";

/** Master-window controller. No source model is sent to the receiver. The
 * actual domain projection is the single authority for every rendered DTO. */
interface ActiveProjection {
  scope:string; publisher:ProjectionPublisher; window:Window; map:MapDocument; nativeStore:NativeStore; digest:string;
  last:MapSessionState|null; black:boolean; timer:number; guard:MapStateStore|null; checking:boolean;
  repository:DirectoryRepository|undefined; selectionEpoch:number; unsubscribe:()=>void;
}
let current:ActiveProjection|null=null;
const listeners=new Set<()=>void>();
function notify(){for(const callback of listeners)callback();}
export function watchProjection(callback:()=>void){listeners.add(callback);return()=>{listeners.delete(callback);};}
function forScope(scope:MapScope){return current?.scope===scopeKey(scope)&&current.selectionEpoch===directorySelectionEpoch()&&!current.window.closed?current:null;}
export function projectionOpen(scope:MapScope){return forScope(scope)!==null;}
export function projectionStatus(scope:MapScope){const p=forScope(scope);return {open:!!p,hasView:!!p?.last,blackout:p?.black??true};}
export function closeLocalProjection(){
  const old=current;current=null;
  if(old){window.clearInterval(old.timer);old.unsubscribe();old.guard?.close();try{old.publisher.close();}catch{/* Channel timeout also clears receiver. */}}
  notify();
}
function emit(p:ActiveProjection,dto:ProjectionDTO){
  try{p.publisher.publish(dto);p.black=dto.blackout||!dto.bounds||dto.shapes.length===0;notify();}
  catch(error){closeLocalProjection();throw error;}
}
const snapshot=(state:MapSessionState):MapSessionState=>({...state,scope:{...state.scope},revealed:[...state.revealed],...(state.arcaneOverrides?{arcaneOverrides:state.arcaneOverrides.map(x=>({...x}))}:{}),...(state.stowedBridges?{stowedBridges:[...state.stowedBridges]}:{}),...(state.liftOverrides?{liftOverrides:[...state.liftOverrides]}:{}),...(state.liftFloorOverrides?{liftFloorOverrides:state.liftFloorOverrides.map(x=>({...x}))}:{}),...(state.mechanismOverrides?{mechanismOverrides:state.mechanismOverrides.map(x=>({...x}))}:{}),...(state.basinDepthOverrides?{basinDepthOverrides:state.basinDepthOverrides.map(x=>({...x}))}:{}),...(state.hatchOverrides?{hatchOverrides:[...state.hatchOverrides]}:{}),camera:state.camera?{bounds:{...state.camera.bounds}}:null});
export function projectedState(scope:MapScope):MapSessionState|null{const last=forScope(scope)?.last;return last?snapshot(last):null;}
/** Explicit publication replaces the authorized snapshot. Revocation can only reduce it. */
export function publishLocalProjection(scope:MapScope,state:MapSessionState,remember=true){
  const p=forScope(scope);if(!p)return false;
  const dto=projectMap(p.map,state);
  if(remember)p.last=snapshot(state);
  emit(p,dto);return true;
}
export function suspendLocalProjection(scope:MapScope,state:MapSessionState){
  return publishLocalProjection(scope,{...state,blackout:true},false);
}
export function revokeLocalProjection(scope:MapScope,state:MapSessionState,prior:MapSessionState|null){
  if(!prior)return suspendLocalProjection(scope,state);
  const allowed=new Set(state.revealed);
  return publishLocalProjection(scope,{...prior,version:state.version,revealed:prior.revealed.filter(id=>allowed.has(id)),blackout:state.blackout||prior.blackout});
}
async function guardPublication(p:ActiveProjection,scope:MapScope){
  if(current!==p||p.checking)return;
  if(p.window.closed||p.selectionEpoch!==directorySelectionEpoch()){closeLocalProjection();return;}
  if(!p.last)return;
  p.checking=true;
  const prior=p.last;
  try{
    if(!p.guard){
      const service=await openMapStateStore(p.repository);
      if(current!==p){service.close();return;}
      p.guard=service;
    }
    const revision=(await p.nativeStore.list()).find(item=>item.id===scope.id&&item.revision===scope.revision);
    if(current!==p)return;
    if(!revision||revision.digest!==p.digest){closeLocalProjection();return;}
    const state=await p.guard.get(scope,p.map);
    if(current!==p||p.last!==prior)return;
    const allowed=new Set(state.revealed);
    const revoked=prior.revealed.some(id=>!allowed.has(id));
    // Never mirror a different tab's floor/camera or new disclosures implicitly.
    const changedView=prior.projectedFloorId!==state.projectedFloorId||JSON.stringify(prior.camera)!==JSON.stringify(state.camera);
    const changedLift=JSON.stringify(prior.liftOverrides??[])!==JSON.stringify(state.liftOverrides??[])||JSON.stringify(prior.liftFloorOverrides??[])!==JSON.stringify(state.liftFloorOverrides??[]);
    const changedHatch=JSON.stringify(prior.hatchOverrides??[])!==JSON.stringify(state.hatchOverrides??[]);const changedBasin=JSON.stringify(prior.basinDepthOverrides??[])!==JSON.stringify(state.basinDepthOverrides??[]);const changedArcane=JSON.stringify(prior.arcaneOverrides??[])!==JSON.stringify(state.arcaneOverrides??[]);const changedBridge=JSON.stringify(prior.stowedBridges??[])!==JSON.stringify(state.stowedBridges??[]);const changedMechanism=JSON.stringify(prior.mechanismOverrides??[])!==JSON.stringify(state.mechanismOverrides??[]);
    if(state.blackout||changedView||revoked||changedLift||changedHatch||changedBasin||changedMechanism||changedBridge||changedArcane){
      if(!p.black)suspendLocalProjection(scope,state);
      // A stale or revoked publication requires explicit send/show; only an
      // already published subset remains eligible for restoration.
      p.last={...prior,version:state.version,revealed:prior.revealed.filter(id=>allowed.has(id)),blackout:true};if(state.liftOverrides)p.last.liftOverrides=[...state.liftOverrides];else delete p.last.liftOverrides;if(state.liftFloorOverrides)p.last.liftFloorOverrides=state.liftFloorOverrides.map(x=>({...x}));else delete p.last.liftFloorOverrides;if(state.hatchOverrides)p.last.hatchOverrides=[...state.hatchOverrides];else delete p.last.hatchOverrides;if(state.basinDepthOverrides)p.last.basinDepthOverrides=state.basinDepthOverrides.map(x=>({...x}));else delete p.last.basinDepthOverrides;if(state.mechanismOverrides)p.last.mechanismOverrides=state.mechanismOverrides.map(x=>({...x}));else delete p.last.mechanismOverrides;if(state.stowedBridges)p.last.stowedBridges=[...state.stowedBridges];else delete p.last.stowedBridges;if(state.arcaneOverrides)p.last.arcaneOverrides=state.arcaneOverrides.map(x=>({...x}));else delete p.last.arcaneOverrides;
      notify();
    }
  }catch{if(current===p){try{suspendLocalProjection(scope,prior);}catch{closeLocalProjection();}}}
  finally{p.checking=false;}
}
/** Direct user gesture opens a dedicated route with only a random channel ID. */
export function launchProjection(scope:MapScope,map:MapDocument,nativeStore:NativeStore,digest:string,repository?:DirectoryRepository):boolean {
  const existing=forScope(scope);if(existing&&existing.repository===repository&&existing.nativeStore===nativeStore&&existing.digest===digest){existing.window.focus();return true;}
  closeLocalProjection();
  const channel=crypto.randomUUID();
  const target=new URL(location.href);target.search="";target.hash="#/projection/"+channel;
  const publisher=openProjectionPublisher(channel);
  try{
    const popup=window.open(target.href,"sc_projection_"+channel,"popup,width=1000,height=740");
    if(!popup)throw Error("Projection window blocked. Allow pop-ups for this site and retry.");
    try{popup.opener=null;}catch{/* Dedicated route still has no source rendering input. */}
    const p:ActiveProjection={scope:scopeKey(scope),publisher,window:popup,map,nativeStore,digest,last:null,black:true,timer:0,guard:null,checking:false,repository,selectionEpoch:directorySelectionEpoch(),unsubscribe:()=>{}};
    p.unsubscribe=subscribeDirectory(()=>{if(current===p&&p.selectionEpoch!==directorySelectionEpoch())closeLocalProjection();});
    p.timer=window.setInterval(()=>void guardPublication(p,scope),750);
    current=p;notify();return false;
  }catch(error){publisher.close();throw error;}
}
if(typeof window!=="undefined")window.addEventListener("pagehide",closeLocalProjection);
