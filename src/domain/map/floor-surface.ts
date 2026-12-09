import type {ElementKind,FloorPattern,FloorSurface} from "./contracts.ts";
import {choice,fail,integer,obj} from "./values.ts";
export const FLOOR_PATTERNS=["slabs","brick","parquet","grating","earth","sand","rock","mosaic","water","magma","mud","rubble","arcane","chasm","ice","obsidian","vegetation","ash"] as const satisfies readonly FloorPattern[];
export const FLOOR_SURFACE_LIMITS={moduleMin:100,moduleMax:10000,intensityMax:500,defaultIntensity:220,distinct:128} as const;
export function validateFloorSurface(kind:ElementKind,value:unknown,path:string):FloorSurface{
 if(kind!=="room"&&kind!=="platform"&&kind!=="terrain")fail(path,"Floor finish requires an explicit room, platform or terrain surface");
 const o=obj(value,["pattern","moduleMm","angleDeg"],path,["intensityPermille"]);
 return {pattern:choice(o.pattern,FLOOR_PATTERNS,path+"/pattern"),moduleMm:integer(o.moduleMm,path+"/moduleMm",FLOOR_SURFACE_LIMITS.moduleMin,FLOOR_SURFACE_LIMITS.moduleMax),angleDeg:integer(o.angleDeg,path+"/angleDeg",0,359),...(Object.hasOwn(o,"intensityPermille")?{intensityPermille:integer(o.intensityPermille,path+"/intensityPermille",0,FLOOR_SURFACE_LIMITS.intensityMax)}:{})};
}
export function floorSurfaceKey(surface:FloorSurface):string{
 return [surface.pattern,surface.moduleMm,surface.angleDeg,surface.intensityPermille??FLOOR_SURFACE_LIMITS.defaultIntensity].join("-");
}
export function checkFloorSurfaceBudget(surfaces:readonly (FloorSurface|undefined)[],path:string){
 const keys=new Set<string>();for(const s of surfaces){if(s)keys.add(floorSurfaceKey(s));if(keys.size>FLOOR_SURFACE_LIMITS.distinct)fail(path,"Too many distinct floor finishes (128)");}
}
