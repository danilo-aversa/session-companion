import type {BridgeMotion,CompiledShape,Bounds,Point,ElementKind,MapDocument,MapSessionState,Connection} from "./contracts.ts";
import {choice,fail,integer,obj,point} from "./values.ts";
import {isOperableDoor,doorIsLocked} from "./door-policy.ts";
import {liftAvailable} from "./lift-motion.ts";
import {hatchConnectionAvailable} from "./hatch-policy.ts";
export const BRIDGE_LIMITS={minLengthMm:100,minWidthMm:200,maxWidthMm:20000,maxStowedPermille:500,minRaisedAngleDeg:30,maxRaisedAngleDeg:90} as const;
export function validateBridgeMotion(kind:ElementKind,value:unknown,path:string):BridgeMotion{
 if(kind!=="bridge")fail(path,"Bridge motion requires a bridge element");
 const v=obj(value,["kind","start","end","widthMm"],path,["stowedPermille","raisedAngleDeg","angleDeg","stowedStart"]),motion=choice(v.kind,["retract","drawbridge","rotate","translate"] as const,path+"/kind");
 const o=obj(v,["kind","start","end","widthMm",motion==="retract"?"stowedPermille":motion==="drawbridge"?"raisedAngleDeg":motion==="rotate"?"angleDeg":"stowedStart"],path);
 const start=point(o.start,path+"/start"),end=point(o.end,path+"/end"),widthMm=integer(o.widthMm,path+"/widthMm",BRIDGE_LIMITS.minWidthMm,BRIDGE_LIMITS.maxWidthMm);
 if(Math.hypot(end.x-start.x,end.y-start.y)<BRIDGE_LIMITS.minLengthMm)fail(path,"Bridge axis is too short");
 if(motion==="rotate"){const angleDeg=integer(o.angleDeg,path+"/angleDeg",-180,180);if(Math.abs(angleDeg)<15)fail(path,"Rotation must be at least 15 degrees");return {kind:motion,start,end,widthMm,angleDeg};}
 if(motion==="translate"){const stowedStart=point(o.stowedStart,path+"/stowedStart");if(Math.hypot(stowedStart.x-start.x,stowedStart.y-start.y)<100)fail(path,"Translation must be at least 100 mm");return {kind:motion,start,end,widthMm,stowedStart};}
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
 return b.kind==="retract"?b.stowedPermille/1000:b.kind==="drawbridge"?b.raisedAngleDeg===90?0:Math.cos(b.raisedAngleDeg*Math.PI/180):1;
}
/** Local deck transform. Progress is a visual interpolation, never stored. */
export function bridgePose(b:BridgeMotion,t:number){if(b.kind==="rotate")return `rotate(${b.angleDeg*t})`;if(b.kind==="translate"){const angle=bridgeGeometry(b).angleDeg*Math.PI/180,dx=b.stowedStart.x-b.start.x,dy=b.stowedStart.y-b.start.y;return `translate(${(dx*Math.cos(angle)+dy*Math.sin(angle))*t} ${(-dx*Math.sin(angle)+dy*Math.cos(angle))*t})`;}return `scale(${1+(bridgePlanFraction(b,true)-1)*t} 1)`;}
/** Conservative integer swept bounding rectangle, including every continuous intermediate corner extremum. */
export function bridgeSweepBounds(b:BridgeMotion):Bounds|null{
 if(b.kind!=="rotate"&&b.kind!=="translate")return null;
 const {length,angleDeg}=bridgeGeometry(b),angle=angleDeg*Math.PI/180,h=b.widthMm/2,points:Point[]=[];
 for(const [x,y] of [[0,-h],[length,-h],[length,h],[0,h]] as const){const r=Math.hypot(x,y),a=Math.atan2(y,x)+angle;if(b.kind==="translate"){const px=b.start.x+r*Math.cos(a),py=b.start.y+r*Math.sin(a);points.push({x:px,y:py},{x:px+b.stowedStart.x-b.start.x,y:py+b.stowedStart.y-b.start.y});}else{const end=a+b.angleDeg*Math.PI/180,lo=Math.min(a,end),hi=Math.max(a,end);for(const q of [lo,hi,...Array.from({length:13},(_,i)=>(i-6)*Math.PI/2).filter(q=>q>lo&&q<hi)])points.push({x:b.start.x+r*Math.cos(q),y:b.start.y+r*Math.sin(q)});}}
 const minX=Math.floor(Math.min(...points.map(p=>p.x)))-1,minY=Math.floor(Math.min(...points.map(p=>p.y)))-1,maxX=Math.ceil(Math.max(...points.map(p=>p.x)))+1,maxY=Math.ceil(Math.max(...points.map(p=>p.y)))+1;return {x:minX,y:minY,width:maxX-minX,height:maxY-minY};
}
export function bridgeHitTransform(b:BridgeMotion,stowed:boolean){const {angleDeg}=bridgeGeometry(b);return `translate(${b.start.x} ${b.start.y}) rotate(${angleDeg}) ${bridgePose(b,stowed?1:0)} rotate(${-angleDeg}) translate(${-b.start.x} ${-b.start.y})`;}
export function bridgeCommandLabel(b:BridgeMotion,stowed:boolean){return b.kind==="drawbridge"?(stowed?"Lower bridge":"Raise bridge"):b.kind==="rotate"?(stowed?"Rotate to crossing":"Rotate away"):b.kind==="translate"?(stowed?"Slide into position":"Slide away"):(stowed?"Extend bridge":"Retract bridge");}
/** Current mechanical availability, not automatic traversal, token movement or disclosure. */
export function connectionAvailable(map:MapDocument,state:MapSessionState,c:Connection,originFloorId=c.from.floorId):boolean{
 const e=map.floors.find(f=>f.id===c.from.floorId)?.elements.find(e=>e.id===c.elementId);
 if(!e||!hatchConnectionAvailable(map,state,c))return false;
 if(e.liftInitial||e.liftInitialFloorId)return liftAvailable(map,state,c,originFloorId);
 if(e.bridgeMotion)return !state.stowedBridges?.includes(e.id);
 if(isOperableDoor(e))return !doorIsLocked(e,state)&&Boolean(state.openDoors?.includes(e.id));
 return true;
}
