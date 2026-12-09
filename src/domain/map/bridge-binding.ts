import type {BridgeBinding,ToolSession} from "../session-tools/contracts.ts";
import type {MapSessionState} from "./contracts.ts";
/**
 * An ephemeral read model only. Never pass this state to MapStateStore.apply,
 * save, restore or migration. The tools store owns bound values; the map store
 * continues to own unbound motion, visibility and camera.
 */
export function resolveBridgeBindings(draft:MapSessionState,bindings:readonly BridgeBinding[],tools:ToolSession|null|undefined,sourceDigest:string){
 const relevant=bindings.filter(b=>b.mapId===draft.scope.mapId);
 const boundIds=new Set(relevant.map(b=>b.elementId));
 if(!relevant.length)return {state:draft,boundIds,ready:true};
 const scoped=tools&&!tools.archived&&tools.sourceDigest===sourceDigest&&tools.scope.id===draft.scope.id&&tools.scope.revision===draft.scope.revision&&tools.scope.sessionId===draft.scope.sessionId?tools:null;
 const ready=!!scoped&&relevant.every(b=>Object.hasOwn(scoped.values,b.variableId)&&typeof scoped.values[b.variableId]==="boolean");
 const stowed=new Set((draft.stowedBridges??[]).filter(id=>!boundIds.has(id)));
 for(const b of relevant)if(!ready||scoped!.values[b.variableId]===b.stowedWhen)stowed.add(b.elementId);
 const state={...draft};if(stowed.size)state.stowedBridges=[...stowed].sort();else delete state.stowedBridges;
 return {state,boundIds,ready};
}
