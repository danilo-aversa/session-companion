import type {BridgeBinding,MapBinding,ToolSession} from "../session-tools/contracts.ts";
import type {MapAction,MapDocument,MapSessionState} from "./contracts.ts";
import {isArcaneState} from "./arcane.ts";
import {isMechanismState} from "./mechanism-state.ts";
import {liftRouteFloorIds} from "./lift-motion.ts";
import {resolveBridgeBindings} from "./bridge-binding.ts";
/** A derived read model, not a second store. Door state owns both the open and lock bits atomically; discovery stays private. */
export function resolveMapBindings(map:MapDocument,draft:MapSessionState,bridges:readonly BridgeBinding[],bindings:readonly MapBinding[],tools:ToolSession|null|undefined,sourceDigest:string){
 const bridge=resolveBridgeBindings(draft,bridges,tools,sourceDigest),relevant=bindings.filter(b=>b.mapId===draft.scope.mapId);
 if(!relevant.length)return bridge;
 const boundIds=new Set([...bridge.boundIds,...relevant.map(b=>b.elementId)]),scoped=tools&&!tools.archived&&tools.sourceDigest===sourceDigest&&tools.scope.id===draft.scope.id&&tools.scope.revision===draft.scope.revision&&tools.scope.sessionId===draft.scope.sessionId?tools:null;
 let ready=bridge.ready&&!!scoped;
 const state={...bridge.state},open=new Set(state.openDoors??[]),locks=new Set(state.lockOverrides??[]),hatches=new Set(state.hatchOverrides??[]),lifts=new Set(state.liftOverrides??[]),floorOverrides=new Map((state.liftFloorOverrides??[]).map(x=>[x.liftId,x.floorId])),depthOverrides=new Map((state.basinDepthOverrides??[]).map(x=>[x.basinId,x.depthMm])),mechanismOverrides=new Map((state.mechanismOverrides??[]).map(x=>[x.mechanismId,x.state])),arcaneOverrides=new Map((state.arcaneOverrides??[]).map(x=>[x.effectId,x.state]));
 const toggle=(set:Set<string>,id:string,value:boolean)=>{if(value)set.add(id);else set.delete(id);};
 for(const b of relevant){
  const e=map.floors.find(f=>f.id===b.floorId)?.elements.find(e=>e.id===b.elementId),v=scoped&&Object.hasOwn(scoped.values,b.variableId)?scoped.values[b.variableId]:undefined;
  if(!e){ready=false;continue;}
  if(b.property==="door-state"){
   const valid=v==="closed"||v==="locked"||v==="open";if(!valid)ready=false;
   toggle(open,e.id,v==="open");toggle(locks,e.id,Boolean(e.doorPolicy?.initiallyLocked)!==(v==="locked"||!valid));
  }else if(b.property==="hatch-open"){
   const valid=typeof v==="boolean";if(!valid||!e.hatchPolicy)ready=false;
   if(e.hatchPolicy)toggle(hatches,e.id,e.hatchPolicy.initiallyOpen!==(v===true));
  }else if(b.property==="arcane-state"){
   const valid=isArcaneState(v);if(!valid||!e.arcaneEffect)ready=false;
   if(valid&&e.arcaneEffect&&v!==e.arcaneEffect.initial)arcaneOverrides.set(e.id,v);else arcaneOverrides.delete(e.id);
  }else if(b.property==="mechanism-state"){
   const valid=isMechanismState(e.variant,v);if(!valid||e.mechanismInitial===undefined)ready=false;
   if(valid&&e.mechanismInitial!==undefined&&v!==e.mechanismInitial)mechanismOverrides.set(e.id,v);else mechanismOverrides.delete(e.id);
  }else if(b.property==="basin-depth"){
   const valid=typeof v==="number"&&Number.isSafeInteger(v)&&v>=0&&v<=e.height;if(!valid||!e.basin)ready=false;
   if(valid&&typeof v==="number"&&e.basin&&v!==e.basin.initialDepthMm)depthOverrides.set(e.id,v);else depthOverrides.delete(e.id);
  }else if(b.property==="lift-floor"){
   const valid=typeof v==="string"&&liftRouteFloorIds(map,e.id).includes(v);if(!valid||!e.liftInitialFloorId)ready=false;
   if(valid&&typeof v==="string"&&v!==e.liftInitialFloorId)floorOverrides.set(e.id,v);else floorOverrides.delete(e.id);
  }else{
   const valid=v==="lower"||v==="upper";if(!valid||!e.liftInitial)ready=false;
   if(e.liftInitial)toggle(lifts,e.id,valid&&v!==e.liftInitial);
  }
 }
 for(const [key,set] of [["openDoors",open],["lockOverrides",locks],["hatchOverrides",hatches],["liftOverrides",lifts]] as const){if(set.size)state[key]=[...set].sort();else delete state[key];}
 if(floorOverrides.size)state.liftFloorOverrides=[...floorOverrides].map(([liftId,floorId])=>({liftId,floorId})).sort((a,b)=>a.liftId.localeCompare(b.liftId));else delete state.liftFloorOverrides;
 if(depthOverrides.size)state.basinDepthOverrides=[...depthOverrides].map(([basinId,depthMm])=>({basinId,depthMm})).sort((a,b)=>a.basinId.localeCompare(b.basinId));else delete state.basinDepthOverrides;
 if(mechanismOverrides.size)state.mechanismOverrides=[...mechanismOverrides].map(([mechanismId,state])=>({mechanismId,state})).sort((a,b)=>a.mechanismId.localeCompare(b.mechanismId));else delete state.mechanismOverrides;
 if(arcaneOverrides.size)state.arcaneOverrides=[...arcaneOverrides].map(([effectId,state])=>({effectId,state})).sort((a,b)=>a.effectId.localeCompare(b.effectId));else delete state.arcaneOverrides;
 return {state,boundIds,ready};
}
export function isBoundMapAction(action:MapAction,boundIds:ReadonlySet<string>):boolean{
 switch(action.kind){
 case "set-bridge":return boundIds.has(action.bridgeId);
 case "set-door":case "set-door-lock":return boundIds.has(action.doorId);
 case "set-hatch":return boundIds.has(action.hatchId);
 case "set-arcane-state":return boundIds.has(action.effectId);
 case "set-mechanism-state":return boundIds.has(action.mechanismId);
 case "set-basin-depth":return boundIds.has(action.basinId);
 case "set-lift":case "set-lift-floor":return boundIds.has(action.liftId);
 default:return false;
 }
}
