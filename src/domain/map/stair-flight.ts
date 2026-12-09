import type {Bounds,CompiledShape,ElementKind,Point,StairFlight,StairRoute,SpiralStair} from "./contracts.ts";
import {array,fail,integer,obj,point,envelope,insideBounds} from "./values.ts";
export const STAIR_LIMITS={minWidth:200,maxWidth:20000,minSteps:1,maxSteps:256,totalStepsPerFloor:8192,maxFlights:8,maxLandingVertices:16} as const;
export function validateStairFlight(kind:ElementKind,value:unknown,path:string):StairFlight{
 if(kind!=="stairs")fail(path,"Stair flight metadata requires a stairs element");
 const o=obj(value,["start","end","widthMm","steps"],path),start=point(o.start,path+"/start"),end=point(o.end,path+"/end"),widthMm=integer(o.widthMm,path+"/widthMm",STAIR_LIMITS.minWidth,STAIR_LIMITS.maxWidth),steps=integer(o.steps,path+"/steps",STAIR_LIMITS.minSteps,STAIR_LIMITS.maxSteps);
 if(Math.hypot(end.x-start.x,end.y-start.y)<steps)fail(path,"Flight length is shorter than one millimetre per step");
 return {start,end,widthMm,steps};
}
export function checkStairBudget(flights:readonly (StairFlight|StairRoute|SpiralStair|undefined)[],path:string){let total=0;for(const f of flights){total+=f?("flights" in f?f.flights.reduce((n,x)=>n+x.steps,0):f.steps):0;if(total>STAIR_LIMITS.totalStepsPerFloor)fail(path,"Stair step budget exceeded");}}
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

export function validateStairRoute(kind:ElementKind,value:unknown,path:string):StairRoute{
 if(kind!=="stairs")fail(path,"Stair route requires a stairs element");
 const o=obj(value,["flights","landings"],path);
 const flights=array(o.flights,path+"/flights",STAIR_LIMITS.maxFlights,2).map((v,i)=>{
  const p=path+"/flights/"+i,f=obj(v,["start","end","widthMm","steps","riseMm"],p);
  return {...validateStairFlight(kind,{start:f.start,end:f.end,widthMm:f.widthMm,steps:f.steps},p),riseMm:integer(f.riseMm,p+"/riseMm",1,1000000)};
 });
 const landings=array(o.landings,path+"/landings",STAIR_LIMITS.maxFlights-1,1).map((v,i)=>{
  const p=path+"/landings/"+i,l=obj(v,["outer"],p);
  return {outer:array(l.outer,p+"/outer",STAIR_LIMITS.maxLandingVertices,3).map((q,j)=>point(q,p+"/outer/"+j))};
 });
 if(landings.length!==flights.length-1)fail(path,"Exactly one landing is required between consecutive flights");
 return {flights,landings};
}
export function validateStairRouteEnvelope(route:StairRoute,shape:CompiledShape,path:string){
 for(const f of route.flights)validateFlightEnvelope(f,shape,path);
 for(const l of route.landings)if(!insideBounds(shape.bounds,envelope(l.outer)))fail(path,"Landing exceeds stair footprint bounds");
}
export function stairEnds(stair:StairFlight|undefined,route:StairRoute|undefined){
 return route?{start:route.flights[0]!.start,end:route.flights.at(-1)!.end}:stair;
}
