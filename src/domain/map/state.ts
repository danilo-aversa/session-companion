import {MAP_LIMITS,scopeKey,regionKey,type MapDocument,type MapScope,type MapSessionState,type MapAction,type Camera} from "./contracts.ts";
import {obj,id,integer,bool,array,bounds,insideBounds,fail} from "./values.ts";
import {resolveDoorVariant} from "./variants.ts";
function operableDoors(map:MapDocument){return new Set(map.floors.flatMap(f=>f.elements.filter(e=>e.kind==="door"&&resolveDoorVariant(e.variant,e.material)!=="archway").map(e=>e.id)));}
export function validateScope(v:unknown):MapScope{const o=obj(v,["id","revision","mapId","sessionId"],"scope");return {id:id(o.id,"scope/id"),revision:id(o.revision,"scope/revision"),mapId:id(o.mapId,"scope/mapId"),sessionId:id(o.sessionId,"scope/sessionId")};}
function floor(map:MapDocument,id:string){const f=map.floors.find(f=>f.id===id);if(!f)fail("state/floor","Unknown floor");return f;}
function camera(v:unknown,map:MapDocument,floorId:string):Camera|null{if(v===null)return null;const o=obj(v,["bounds"],"state/camera"),b=bounds(o.bounds,"state/camera/bounds");if(!insideBounds(floor(map,floorId).bounds,b))fail("state/camera","Camera outside floor");return {bounds:b};}
export function initialMapState(scope:MapScope,map:MapDocument):MapSessionState{const s=validateScope(scope);if(s.mapId!==map.id||!map.floors[0])fail("state","Map scope mismatch");return {scope:s,version:0,selectedFloorId:map.floors[0].id,revealed:[],blackout:true,projectedFloorId:map.floors[0].id,camera:null};}
export function validateMapState(v:unknown,scope:MapScope,map:MapDocument):MapSessionState{
 const o=obj(v,["scope","version","selectedFloorId","revealed","blackout","projectedFloorId","camera"],"state",["openDoors"]),s=validateScope(o.scope);
 if(scopeKey(s)!==scopeKey(validateScope(scope))||s.mapId!==map.id)fail("state","Scope mismatch");
 const selectedFloorId=id(o.selectedFloorId,"state/selectedFloorId"),projectedFloorId=id(o.projectedFloorId,"state/projectedFloorId");floor(map,selectedFloorId);floor(map,projectedFloorId);
 const keys=new Set(map.floors.flatMap(f=>f.regions.map(r=>regionKey(f.id,r.id))));
 const revealed=array(o.revealed,"state/revealed",MAP_LIMITS.elements).map(v=>{if(typeof v!=="string"||!keys.has(v))fail("state/revealed","Unknown region");return v;});
 if(new Set(revealed).size!==revealed.length)fail("state/revealed","Duplicate region");
 const doors=operableDoors(map),openDoors=Object.hasOwn(o,"openDoors")?array(o.openDoors,"state/openDoors",MAP_LIMITS.elements).map(v=>{const door=id(v,"state/openDoors");if(!doors.has(door))fail("state/openDoors","Unknown or non-operable door");return door;}):[];
 if(new Set(openDoors).size!==openDoors.length)fail("state/openDoors","Duplicate door");
 return {scope:s,...(openDoors.length?{openDoors:openDoors.sort()}:{}),version:integer(o.version,"state/version",0,Number.MAX_SAFE_INTEGER-1),selectedFloorId,projectedFloorId,revealed,blackout:bool(o.blackout,"state/blackout"),camera:camera(o.camera,map,projectedFloorId)};
}
export function reduceMapState(state:MapSessionState,map:MapDocument,action:MapAction):MapSessionState{
 const s=validateMapState(state,state.scope,map),a=obj(action,["kind"],"action",["floorId","regionId","value","camera","doorId","open"]);
 const next={...s,version:s.version+1,revealed:[...s.revealed]};
 switch(a.kind){
  case "select-floor":obj(a,["kind","floorId"],"action");next.selectedFloorId=floor(map,id(a.floorId,"action/floorId")).id;break;
  case "reveal":case "hide":{obj(a,["kind","floorId","regionId"],"action");const f=floor(map,id(a.floorId,"action/floorId")),r=id(a.regionId,"action/regionId");if(!f.regions.some(x=>x.id===r))fail("action/regionId","Unknown region");const k=regionKey(f.id,r);next.revealed=next.revealed.filter(x=>x!==k);if(a.kind==="reveal")next.revealed.push(k);break;}
  case "set-door":{obj(a,["kind","doorId","open"],"action");const door=id(a.doorId,"action/doorId");if(!operableDoors(map).has(door))fail("action/doorId","Unknown or non-operable door");const open=bool(a.open,"action/open"),doors=new Set(s.openDoors??[]);if(open)doors.add(door);else doors.delete(door);if(doors.size)next.openDoors=[...doors].sort();else delete next.openDoors;break;}
  case "reset":obj(a,["kind"],"action");next.revealed=[];next.blackout=true;next.camera=null;break;
  case "blackout":obj(a,["kind","value"],"action");next.blackout=bool(a.value,"action/value");break;
  case "send":obj(a,["kind","floorId","camera"],"action");next.projectedFloorId=floor(map,id(a.floorId,"action/floorId")).id;next.camera=camera(a.camera,map,next.projectedFloorId);break;
  default:fail("action","Unknown action");
 }
 next.revealed.sort();return validateMapState(next,s.scope,map);
}
