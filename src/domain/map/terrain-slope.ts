import type {CompiledShape,CompiledTerrainSlope,ElementKind,FloorPattern,Point,TerrainSlope} from "./contracts.ts";
import {fail,integer,obj,point} from "./values.ts";
import {containsPoint,consume,type WorkBudget} from "./kernel.ts";
export const TERRAIN_SLOPE_LIMITS={minRunMm:100,maxContours:16,patterns:["slabs","brick","earth","sand","rock","mosaic","mud","rubble","ice","obsidian","vegetation","ash"]} as const;
export function validateTerrainSlope(kind:ElementKind,pattern:FloorPattern|undefined,value:unknown,path:string):TerrainSlope{
 if(kind!=="terrain"||!pattern||!(TERRAIN_SLOPE_LIMITS.patterns as readonly string[]).includes(pattern))fail(path,"Slope requires a non-liquid terrain finish");
 const o=obj(value,["start","end","contours"],path),start=point(o.start,path+"/start"),end=point(o.end,path+"/end"),contours=integer(o.contours,path+"/contours",0,TERRAIN_SLOPE_LIMITS.maxContours);
 if(Math.hypot(end.x-start.x,end.y-start.y)<TERRAIN_SLOPE_LIMITS.minRunMm)fail(path,"Slope run is too short");return {start,end,contours};
}
export function validateSlopeFootprint(slope:TerrainSlope,shape:CompiledShape,path:string,budget:WorkBudget){
 const {start,end}=slope,dx=end.x-start.x,dy=end.y-start.y,len=dx*dx+dy*dy;
 consume(budget,2*(shape.outer.length+shape.holes.reduce((n,h)=>n+h.length,0)));
 if(!shape.closed||!containsPoint(shape,start)||!containsPoint(shape,end))fail(path,"Slope endpoints must lie in the terrain footprint");
 for(const ring of [shape.outer,...shape.holes])for(const p of ring){consume(budget);const dot=(p.x-start.x)*dx+(p.y-start.y)*dy;if(dot<0||dot>len)fail(path,"Slope axis must span the entire footprint");}
}
export function validateCompiledTerrainSlope(kind:ElementKind,pattern:FloorPattern|undefined,value:unknown,shape:CompiledShape,path:string,budget:WorkBudget):CompiledTerrainSlope{
 const o=obj(value,["start","end","contours","bottomZ","riseMm"],path),slope=validateTerrainSlope(kind,pattern,{start:o.start,end:o.end,contours:o.contours},path),bottomZ=integer(o.bottomZ,path+"/bottomZ"),riseMm=integer(o.riseMm,path+"/riseMm",1,1000000);
 if(bottomZ+riseMm>1000000)fail(path,"Slope top exceeds coordinate domain");validateSlopeFootprint(slope,shape,path,budget);return {...slope,bottomZ,riseMm};
}
/** Surface query only, not a traversal, collision, or game-rule calculation. */
export function terrainElevationAt(slope:CompiledTerrainSlope,shape:CompiledShape,p:Point):number|null{
 if(!containsPoint(shape,p))return null;const dx=slope.end.x-slope.start.x,dy=slope.end.y-slope.start.y,t=((p.x-slope.start.x)*dx+(p.y-slope.start.y)*dy)/(dx*dx+dy*dy);return slope.bottomZ+slope.riseMm*t;
}
