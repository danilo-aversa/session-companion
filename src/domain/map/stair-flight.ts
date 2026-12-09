import type {Bounds,CompiledShape,ElementKind,Point,StairFlight} from "./contracts.ts";
import {fail,integer,obj,point,envelope,insideBounds} from "./values.ts";
export const STAIR_LIMITS={minWidth:200,maxWidth:20000,minSteps:1,maxSteps:256,totalStepsPerFloor:8192} as const;
export function validateStairFlight(kind:ElementKind,value:unknown,path:string):StairFlight{
 if(kind!=="stairs")fail(path,"Stair flight metadata requires a stairs element");
 const o=obj(value,["start","end","widthMm","steps"],path),start=point(o.start,path+"/start"),end=point(o.end,path+"/end"),widthMm=integer(o.widthMm,path+"/widthMm",STAIR_LIMITS.minWidth,STAIR_LIMITS.maxWidth),steps=integer(o.steps,path+"/steps",STAIR_LIMITS.minSteps,STAIR_LIMITS.maxSteps);
 if(Math.hypot(end.x-start.x,end.y-start.y)<steps)fail(path,"Flight length is shorter than one millimetre per step");
 return {start,end,widthMm,steps};
}
export function checkStairBudget(flights:readonly (StairFlight|undefined)[],path:string){let total=0;for(const f of flights){total+=f?.steps??0;if(total>STAIR_LIMITS.totalStepsPerFloor)fail(path,"Stair step budget exceeded");}}
export function flightGeometry(f:StairFlight){
 const dx=f.end.x-f.start.x,dy=f.end.y-f.start.y,length=Math.hypot(dx,dy),ux=dx/length,uy=dy/length,nx=-uy,ny=ux,h=f.widthMm/2;
 const at=(t:number,offset:number):Point=>({x:f.start.x+dx*t+nx*offset,y:f.start.y+dy*t+ny*offset});
 const outer=[at(0,-h),at(1,-h),at(1,h),at(0,h)].map(p=>({x:Math.round(p.x),y:Math.round(p.y)}));
 return {length,ux,uy,nx,ny,at,outer};
}
export function flightBounds(f:StairFlight):Bounds{return envelope(flightGeometry(f).outer);}
export function validateFlightEnvelope(f:StairFlight,shape:CompiledShape,path:string){
 if(!shape.closed||!insideBounds(shape.bounds,flightBounds(f)))fail(path,"Stair flight exceeds its footprint bounds");
}
