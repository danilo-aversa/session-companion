import type {BridgeMotion,CompiledShape,ElementKind,MapDocument,MapSessionState,Connection} from "./contracts.ts";
import {choice,fail,integer,obj,point} from "./values.ts";
import {isOperableDoor,doorIsLocked} from "./door-policy.ts";
import {liftAvailable} from "./lift-motion.ts";
import {hatchConnectionAvailable} from "./hatch-policy.ts";
export const BRIDGE_LIMITS={minLengthMm:100,minWidthMm:200,maxWidthMm:20000,maxStowedPermille:500,minRaisedAngleDeg:30,maxRaisedAngleDeg:90} as const;
export function validateBridgeMotion(kind:ElementKind,value:unknown,path:string):BridgeMotion{
 if(kind!=="bridge")fail(path,"Bridge motion requires a bridge element");
 const v=obj(value,["kind","start","end","widthMm"],path,["stowedPermille","raisedAngleDeg"]),motion=choice(v.kind,["retract","drawbridge"] as const,path+"/kind");
 const o=obj(v,["kind","start","end","widthMm",motion==="retract"?"stowedPermille":"raisedAngleDeg"],path);
 const start=point(o.start,path+"/start"),end=point(o.end,path+"/end"),widthMm=integer(o.widthMm,path+"/widthMm",BRIDGE_LIMITS.minWidthMm,BRIDGE_LIMITS.maxWidthMm);
 if(Math.hypot(end.x-start.x,end.y-start.y)<BRIDGE_LIMITS.minLengthMm)fail(path,"Bridge axis is too short");
 return motion==="retract"?{kind:motion,start,end,widthMm,stowedPermille:integer(o.stowedPermille,path+"/stowedPermille",0,BRIDGE_LIMITS.maxStowedPermille)}:{kind:motion,start,end,widthMm,raisedAngleDeg:integer(o.raisedAngleDeg,path+"/raisedAngleDeg",BRIDGE_LIMITS.minRaisedAngleDeg,BRIDGE_LIMITS.maxRaisedAngleDeg)};
}
export function bridgeGeometry(b:BridgeMotion){
 const dx=b.end.x-b.start.x,dy=b.end.y-b.start.y,length=Math.hypot(dx,dy),nx=-dy/length,ny=dx/length,h=b.widthMm/2;
 const outer=[{x:b.start.x-nx*h,y:b.start.y-ny*h},{x:b.end.x-nx*h,y:b.end.y-ny*h},{x:b.end.x+nx*h,y:b.end.y+ny*h},{x:b.start.x+nx*h,y:b.start.y+ny*h}].map(p=>({x:Math.round(p.x),y:Math.round(p.y)}));
 return {length,angleDeg:Math.atan2(dy,dx)*180/Math.PI,outer};
}
export function validateBridgeFootprint(b:BridgeMotion,s:CompiledShape,path:string){
 const key=(p:{x:number;y:number})=>p.x+","+p.y,expected=new Set(bridgeGeometry(b).outer.map(key));
 if(!s.closed||s.holes.length||s.outer.length!==4||expected.size!==4||new Set(s.outer.map(key)).size!==4||s.outer.some(p=>!expected.has(key(p))))fail(path,"Bridge footprint must equal the declared deployed rectangular deck");
}
export function bridgePlanFraction(b:BridgeMotion,stowed:boolean){
 if(!stowed)return 1;
 return b.kind==="retract"?b.stowedPermille/1000:b.raisedAngleDeg===90?0:Math.cos(b.raisedAngleDeg*Math.PI/180);
}
/** Current mechanical availability, not automatic traversal, token movement or disclosure. */
export function connectionAvailable(map:MapDocument,state:MapSessionState,c:Connection,originFloorId=c.from.floorId):boolean{
 const e=map.floors.find(f=>f.id===c.from.floorId)?.elements.find(e=>e.id===c.elementId);
 if(!e||!hatchConnectionAvailable(map,state,c))return false;
 if(e.liftInitial||e.liftInitialFloorId)return liftAvailable(map,state,c,originFloorId);
 if(e.bridgeMotion)return !state.stowedBridges?.includes(e.id);
 if(isOperableDoor(e))return !doorIsLocked(e,state)&&Boolean(state.openDoors?.includes(e.id));
 return true;
}
