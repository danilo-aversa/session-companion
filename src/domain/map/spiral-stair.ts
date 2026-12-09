import type {CompiledShape,ElementKind,Geometry,Point,SpiralStair} from "./contracts.ts";
import {fail,integer,obj,point} from "./values.ts";
export const SPIRAL_LIMITS={innerRadiusMin:100,outerRadiusMax:20000,minWidth:200,minSweepMilliDeg:30000,maxSweepMilliDeg:360000,minSteps:3,maxSteps:128} as const;
export function validateSpiralStair(kind:ElementKind,value:unknown,path:string):SpiralStair{
 if(kind!=="stairs")fail(path,"Spiral metadata requires stairs");
 const o=obj(value,["center","innerRadiusMm","outerRadiusMm","startMilliDeg","sweepMilliDeg","steps"],path);
 const s={center:point(o.center,path+"/center"),innerRadiusMm:integer(o.innerRadiusMm,path+"/innerRadiusMm",100,19800),outerRadiusMm:integer(o.outerRadiusMm,path+"/outerRadiusMm",300,20000),startMilliDeg:integer(o.startMilliDeg,path+"/startMilliDeg",0,359999),sweepMilliDeg:integer(o.sweepMilliDeg,path+"/sweepMilliDeg",-360000,360000),steps:integer(o.steps,path+"/steps",3,128)};
 if(s.outerRadiusMm-s.innerRadiusMm<200||Math.abs(s.sweepMilliDeg)<30000||spiralStepMm(s)<2)fail(path,"Spiral width, sweep or tread length outside limits");
 return s;
}
export function spiralPoint(s:SpiralStair,fraction:number,radius:number):Point{
 const a=(s.startMilliDeg+s.sweepMilliDeg*fraction)*Math.PI/180000;
 return {x:Math.round(s.center.x+Math.cos(a)*radius),y:Math.round(s.center.y+Math.sin(a)*radius)};
}
export const spiralStepMm=(s:SpiralStair)=>Math.abs(s.sweepMilliDeg)*Math.PI/180000*s.innerRadiusMm/s.steps;
export function spiralEnds(s:SpiralStair){const r=(s.innerRadiusMm+s.outerRadiusMm)/2;return {start:spiralPoint(s,.5/s.steps,r),end:spiralPoint(s,1-.5/s.steps,r)};}
/** Canonical polygon uses all tread rays and bounded intermediate arc samples. */
export function spiralFootprint(s:SpiralStair):Extract<Geometry,{kind:"polygon"}>{
 const full=Math.abs(s.sweepMilliDeg)===360000,n=s.steps*Math.ceil(Math.abs(s.sweepMilliDeg)/s.steps/10000);
 const ring=(radius:number)=>Array.from({length:full?n:n+1},(_,i)=>spiralPoint(s,i/n,radius));
 let outer=ring(s.outerRadiusMm),inner=ring(s.innerRadiusMm);
 if(s.sweepMilliDeg<0){outer=outer.reverse();inner=inner.reverse();}
 return full?{kind:"polygon",outer,holes:[inner.reverse()]}:{kind:"polygon",outer:[...outer,...inner.reverse()],holes:[]};
}
export function validateSpiralFootprint(s:SpiralStair,shape:CompiledShape,path:string){
 const g=spiralFootprint(s),same=(a:Point[],b:Point[])=>a.length===b.length&&a.every((p,i)=>p.x===b[i]!.x&&p.y===b[i]!.y);
 if(!shape.closed||!same(g.outer,shape.outer)||g.holes.length!==shape.holes.length||!g.holes.every((r,i)=>same(r,shape.holes[i]!)))fail(path,"Spiral requires its exact canonical annular footprint");
}
