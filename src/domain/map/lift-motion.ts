import type {CompiledElement,Connection,ElementKind,LiftStop,MapDocument,MapSessionState} from "./contracts.ts";
/** A two-stop cabin has exactly one authoritative stop, relative to its authored default. */
export function liftCurrentStop(initial:LiftStop,id:string,state:Pick<MapSessionState,"liftOverrides">):LiftStop{
 return state.liftOverrides?.includes(id)?initial==="lower"?"upper":"lower":initial;
}
export function liftLandingKind(element:CompiledElement,state:Pick<MapSessionState,"liftOverrides">):ElementKind{
 return element.liftInitial&&element.liftStop?liftCurrentStop(element.liftInitial,element.id,state)===element.liftStop?"lift":"shaft":element.kind;
}
export function liftPosition(map:MapDocument,id:string,state:Pick<MapSessionState,"liftOverrides">){
 const connection=map.connections.find(c=>c.kind==="lift"&&c.elementId===id);
 const lower=connection&&map.floors.find(f=>f.id===connection.from.floorId);
 const upper=connection&&map.floors.find(f=>f.id===connection.to.floorId);
 const source=lower?.elements.find(e=>e.id===id);
 if(!connection||!lower||!upper||!source?.liftInitial)return null;
 const stop=liftCurrentStop(source.liftInitial,id,state),floor=stop==="lower"?lower:upper;
 return {stop,floorId:floor.id,elevation:floor.elevation,lower,upper,label:source.label};
}
/** Mechanical availability at the requested landing, not autonomous movement. */
export function liftAvailable(map:MapDocument,state:MapSessionState,c:Connection,originFloorId:string):boolean{
 const p=liftPosition(map,c.elementId,state);return p?p.floorId===originFloorId:true;
}
