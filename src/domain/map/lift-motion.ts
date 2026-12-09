import type {CompiledElement,Connection,ElementKind,LiftStop,MapAction,MapDocument,MapSessionState} from "./contracts.ts";
type LiftState=Pick<MapSessionState,"liftOverrides"|"liftFloorOverrides">;
/** Legacy two-stop cabins retain the same sparse saved-state format. */
export function liftCurrentStop(initial:LiftStop,id:string,state:LiftState):LiftStop{
 return state.liftOverrides?.includes(id)?initial==="lower"?"upper":"lower":initial;
}
export function liftCurrentFloor(initial:string,id:string,state:LiftState):string{
 return state.liftFloorOverrides?.find(x=>x.liftId===id)?.floorId??initial;
}
/** Only explicitly authored connections create stops. The lowest landing is the canonical cabin source. */
export function liftRouteFloorIds(map:MapDocument,id:string):string[]{
 const links=map.connections.filter(c=>c.kind==="lift"&&c.elementId===id);
 return [...new Set(links.flatMap(c=>[c.from.floorId,c.to.floorId]))].sort((a,b)=>(map.floors.find(f=>f.id===a)?.elevation??0)-(map.floors.find(f=>f.id===b)?.elevation??0));
}
export function liftLandingKind(element:CompiledElement,state:LiftState):ElementKind{
 if(element.liftInitialFloorId&&element.liftLandingFloorId)return liftCurrentFloor(element.liftInitialFloorId,element.id,state)===element.liftLandingFloorId?"lift":"shaft";
 return element.liftInitial&&element.liftStop?liftCurrentStop(element.liftInitial,element.id,state)===element.liftStop?"lift":"shaft":element.kind;
}
export function liftPosition(map:MapDocument,id:string,state:LiftState){
 const connection=map.connections.find(c=>c.kind==="lift"&&c.elementId===id);
 const lower=connection&&map.floors.find(f=>f.id===connection.from.floorId);
 const upper=connection&&map.floors.find(f=>f.id===connection.to.floorId);
 const source=lower?.elements.find(e=>e.id===id);
 if(!connection||!lower||!upper||!source)return null;
 if(source.liftInitialFloorId){
  const stops=liftRouteFloorIds(map,id).map(floorId=>{const f=map.floors.find(f=>f.id===floorId)!;return {value:floorId,label:f.label,action:{kind:"set-lift-floor",liftId:id,floorId} as MapAction};});
  const stop=liftCurrentFloor(source.liftInitialFloorId,id,state),floor=map.floors.find(f=>f.id===stop)!;
  return {stop,floorId:floor.id,elevation:floor.elevation,lower,upper,label:source.label,stops};
 }
 if(!source.liftInitial)return null;
 const stop=liftCurrentStop(source.liftInitial,id,state),floor=stop==="lower"?lower:upper;
 const stops=(["lower","upper"] as const).map(value=>({value,label:value==="lower"?lower.label:upper.label,action:{kind:"set-lift",liftId:id,stop:value} as MapAction}));
 return {stop,floorId:floor.id,elevation:floor.elevation,lower,upper,label:source.label,stops};
}
/** Mechanical availability is local to the requested authored landing, not autonomous movement. */
export function liftAvailable(map:MapDocument,state:MapSessionState,c:Connection,originFloorId:string):boolean{
 const p=liftPosition(map,c.elementId,state);return p?(c.from.floorId===originFloorId||c.to.floorId===originFloorId)&&p.floorId===originFloorId:true;
}
