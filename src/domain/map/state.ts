import {MAP_LIMITS,scopeKey,regionKey,type MapDocument,type MapScope,type MapSessionState,type MapAction,type Camera} from "./contracts.ts";
import {obj,id,integer,bool,array,bounds,insideBounds,fail} from "./values.ts";
import {doorIsLocked,isOperableDoor} from "./door-policy.ts";
function movingLifts(map:MapDocument){return new Map(map.floors.flatMap(f=>f.elements.filter(e=>e.kind==="lift"&&e.liftInitial).map(e=>[e.id,e.liftInitial!] as const)));}
function movableBridges(map:MapDocument){return new Set(map.floors.flatMap(f=>f.elements.filter(e=>e.kind==="bridge"&&e.bridgeMotion).map(e=>e.id)));}
function operableDoors(map:MapDocument){return new Map(map.floors.flatMap(f=>f.elements.filter(isOperableDoor).map(e=>[e.id,e] as const)));}
export function validateScope(v:unknown):MapScope{const o=obj(v,["id","revision","mapId","sessionId"],"scope");return {id:id(o.id,"scope/id"),revision:id(o.revision,"scope/revision"),mapId:id(o.mapId,"scope/mapId"),sessionId:id(o.sessionId,"scope/sessionId")};}
function floor(map:MapDocument,id:string){const f=map.floors.find(f=>f.id===id);if(!f)fail("state/floor","Unknown floor");return f;}
function camera(v:unknown,map:MapDocument,floorId:string):Camera|null{if(v===null)return null;const o=obj(v,["bounds"],"state/camera"),b=bounds(o.bounds,"state/camera/bounds");if(!insideBounds(floor(map,floorId).bounds,b))fail("state/camera","Camera outside floor");return {bounds:b};}
export function initialMapState(scope:MapScope,map:MapDocument):MapSessionState{const s=validateScope(scope);if(s.mapId!==map.id||!map.floors[0])fail("state","Map scope mismatch");return {scope:s,version:0,selectedFloorId:map.floors[0].id,revealed:[],blackout:true,projectedFloorId:map.floors[0].id,camera:null};}
export function validateMapState(v:unknown,scope:MapScope,map:MapDocument):MapSessionState{
 const o=obj(v,["scope","version","selectedFloorId","revealed","blackout","projectedFloorId","camera"],"state",["openDoors","lockOverrides","discoveredDoors","stowedBridges","liftOverrides"]),s=validateScope(o.scope);
 if(scopeKey(s)!==scopeKey(validateScope(scope))||s.mapId!==map.id)fail("state","Scope mismatch");
 const selectedFloorId=id(o.selectedFloorId,"state/selectedFloorId"),projectedFloorId=id(o.projectedFloorId,"state/projectedFloorId");floor(map,selectedFloorId);floor(map,projectedFloorId);
 const keys=new Set(map.floors.flatMap(f=>f.regions.map(r=>regionKey(f.id,r.id))));
 const revealed=array(o.revealed,"state/revealed",MAP_LIMITS.elements).map(v=>{if(typeof v!=="string"||!keys.has(v))fail("state/revealed","Unknown region");return v;});
 if(new Set(revealed).size!==revealed.length)fail("state/revealed","Duplicate region");
 const doors=operableDoors(map),openDoors=Object.hasOwn(o,"openDoors")?array(o.openDoors,"state/openDoors",MAP_LIMITS.elements).map(v=>{const door=id(v,"state/openDoors");if(!doors.has(door))fail("state/openDoors","Unknown or non-operable door");return door;}):[];
 if(new Set(openDoors).size!==openDoors.length)fail("state/openDoors","Duplicate door");
 const doorList=(key:"lockOverrides"|"discoveredDoors")=>{const values=Object.hasOwn(o,key)?array(o[key],"state/"+key,MAP_LIMITS.elements).map(v=>{const d=id(v,"state/"+key),e=doors.get(d);if(!e||(key==="discoveredDoors"&&!e.doorPolicy?.concealed))fail("state/"+key,"Unknown or ineligible door");return d;}):[];if(new Set(values).size!==values.length)fail("state/"+key,"Duplicate door");return values.sort();};
 const lockOverrides=doorList("lockOverrides"),discoveredDoors=doorList("discoveredDoors");
 const bridges=movableBridges(map),stowedBridges=Object.hasOwn(o,"stowedBridges")?array(o.stowedBridges,"state/stowedBridges",MAP_LIMITS.elements).map(v=>{const b=id(v,"state/stowedBridges");if(!bridges.has(b))fail("state/stowedBridges","Unknown or immovable bridge");return b;}):[];
 if(new Set(stowedBridges).size!==stowedBridges.length)fail("state/stowedBridges","Duplicate bridge");
 const lifts=movingLifts(map),liftOverrides=Object.hasOwn(o,"liftOverrides")?array(o.liftOverrides,"state/liftOverrides",MAP_LIMITS.elements).map(v=>{const k=id(v,"state/liftOverrides");if(!lifts.has(k))fail("state/liftOverrides","Unknown or static lift");return k;}):[];if(new Set(liftOverrides).size!==liftOverrides.length)fail("state/liftOverrides","Duplicate lift");
 const overrides=new Set(lockOverrides);for(const d of openDoors)if(Boolean(doors.get(d)!.doorPolicy?.initiallyLocked)!==overrides.has(d))fail("state/openDoors","Locked door cannot be open");
 return {scope:s,...(openDoors.length?{openDoors:openDoors.sort()}:{}),...(lockOverrides.length?{lockOverrides}:{}),...(discoveredDoors.length?{discoveredDoors}:{}),...(stowedBridges.length?{stowedBridges:stowedBridges.sort()}:{}),...(liftOverrides.length?{liftOverrides:liftOverrides.sort()}:{}),version:integer(o.version,"state/version",0,Number.MAX_SAFE_INTEGER-1),selectedFloorId,projectedFloorId,revealed,blackout:bool(o.blackout,"state/blackout"),camera:camera(o.camera,map,projectedFloorId)};
}
export function reduceMapState(state:MapSessionState,map:MapDocument,action:MapAction):MapSessionState{
 const s=validateMapState(state,state.scope,map),a=obj(action,["kind"],"action",["floorId","regionId","value","camera","doorId","open","locked","discovered","bridgeId","stowed","liftId","stop"]);
 const next={...s,version:s.version+1,revealed:[...s.revealed]};
 switch(a.kind){
  case "select-floor":obj(a,["kind","floorId"],"action");next.selectedFloorId=floor(map,id(a.floorId,"action/floorId")).id;break;
  case "reveal":case "hide":{obj(a,["kind","floorId","regionId"],"action");const f=floor(map,id(a.floorId,"action/floorId")),r=id(a.regionId,"action/regionId");if(!f.regions.some(x=>x.id===r))fail("action/regionId","Unknown region");const k=regionKey(f.id,r);next.revealed=next.revealed.filter(x=>x!==k);if(a.kind==="reveal")next.revealed.push(k);break;}
  case "set-door":{obj(a,["kind","doorId","open"],"action");const door=id(a.doorId,"action/doorId");const definition=operableDoors(map).get(door);if(!definition)fail("action/doorId","Unknown or non-operable door");const open=bool(a.open,"action/open"),doors=new Set(s.openDoors??[]);if(open&&doorIsLocked(definition,s))fail("action/open","Unlock door before opening");if(open)doors.add(door);else doors.delete(door);if(doors.size)next.openDoors=[...doors].sort();else delete next.openDoors;break;}
  case "set-door-lock":{obj(a,["kind","doorId","locked"],"action");const door=id(a.doorId,"action/doorId"),definition=operableDoors(map).get(door),locked=bool(a.locked,"action/locked");if(!definition)fail("action/doorId","Unknown or non-operable door");if(locked&&s.openDoors?.includes(door))fail("action/locked","Close door before locking");const overrides=new Set(s.lockOverrides??[]);if(locked!==Boolean(definition.doorPolicy?.initiallyLocked))overrides.add(door);else overrides.delete(door);if(overrides.size)next.lockOverrides=[...overrides].sort();else delete next.lockOverrides;break;}
  case "set-door-discovery":{obj(a,["kind","doorId","discovered"],"action");const door=id(a.doorId,"action/doorId"),definition=operableDoors(map).get(door);if(!definition?.doorPolicy?.concealed)fail("action/doorId","Unknown or non-secret door");const discovered=bool(a.discovered,"action/discovered"),known=new Set(s.discoveredDoors??[]);if(discovered)known.add(door);else known.delete(door);if(known.size)next.discoveredDoors=[...known].sort();else delete next.discoveredDoors;break;}
  case "set-bridge":{obj(a,["kind","bridgeId","stowed"],"action");const bridge=id(a.bridgeId,"action/bridgeId");if(!movableBridges(map).has(bridge))fail("action/bridgeId","Unknown or immovable bridge");const stowed=bool(a.stowed,"action/stowed"),bridges=new Set(s.stowedBridges??[]);if(stowed)bridges.add(bridge);else bridges.delete(bridge);if(bridges.size)next.stowedBridges=[...bridges].sort();else delete next.stowedBridges;break;}
  case "set-lift":{obj(a,["kind","liftId","stop"],"action");const k=id(a.liftId,"action/liftId"),initial=movingLifts(map).get(k);if(!initial)fail("action/liftId","Unknown or static lift");if(a.stop!=="lower"&&a.stop!=="upper")fail("action/stop","Unknown lift stop");const set=new Set(s.liftOverrides??[]);if(a.stop===initial)set.delete(k);else set.add(k);if(set.size)next.liftOverrides=[...set].sort();else delete next.liftOverrides;break;}
  case "reset":obj(a,["kind"],"action");delete next.discoveredDoors;next.revealed=[];next.blackout=true;next.camera=null;break;
  case "blackout":obj(a,["kind","value"],"action");next.blackout=bool(a.value,"action/value");break;
  case "send":obj(a,["kind","floorId","camera"],"action");next.projectedFloorId=floor(map,id(a.floorId,"action/floorId")).id;next.camera=camera(a.camera,map,next.projectedFloorId);break;
  default:fail("action","Unknown action");
 }
 next.revealed.sort();return validateMapState(next,s.scope,map);
}
