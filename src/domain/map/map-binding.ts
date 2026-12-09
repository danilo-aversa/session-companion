import type {BridgeBinding,MapBinding,ToolSession} from "../session-tools/contracts.ts";
import type {MapAction,MapDocument,MapSessionState} from "./contracts.ts";
import {resolveBridgeBindings} from "./bridge-binding.ts";
/** A derived read model, not a second store. Door state owns both the open and lock bits atomically; discovery stays private. */
export function resolveMapBindings(map:MapDocument,draft:MapSessionState,bridges:readonly BridgeBinding[],bindings:readonly MapBinding[],tools:ToolSession|null|undefined,sourceDigest:string){
 const bridge=resolveBridgeBindings(draft,bridges,tools,sourceDigest),relevant=bindings.filter(b=>b.mapId===draft.scope.mapId);
 if(!relevant.length)return bridge;
 const boundIds=new Set([...bridge.boundIds,...relevant.map(b=>b.elementId)]),scoped=tools&&!tools.archived&&tools.sourceDigest===sourceDigest&&tools.scope.id===draft.scope.id&&tools.scope.revision===draft.scope.revision&&tools.scope.sessionId===draft.scope.sessionId?tools:null;
 let ready=bridge.ready&&!!scoped;
 const state={...bridge.state},open=new Set(state.openDoors??[]),locks=new Set(state.lockOverrides??[]),hatches=new Set(state.hatchOverrides??[]),lifts=new Set(state.liftOverrides??[]);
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
  }else{
   const valid=v==="lower"||v==="upper";if(!valid||!e.liftInitial)ready=false;
   if(e.liftInitial)toggle(lifts,e.id,valid&&v!==e.liftInitial);
  }
 }
 for(const [key,set] of [["openDoors",open],["lockOverrides",locks],["hatchOverrides",hatches],["liftOverrides",lifts]] as const){if(set.size)state[key]=[...set].sort();else delete state[key];}
 return {state,boundIds,ready};
}
export function isBoundMapAction(action:MapAction,boundIds:ReadonlySet<string>):boolean{
 switch(action.kind){
 case "set-bridge":return boundIds.has(action.bridgeId);
 case "set-door":case "set-door-lock":return boundIds.has(action.doorId);
 case "set-hatch":return boundIds.has(action.hatchId);
 case "set-lift":return boundIds.has(action.liftId);
 default:return false;
 }
}
