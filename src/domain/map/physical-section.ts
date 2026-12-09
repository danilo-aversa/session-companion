import type {ElementKind,PhysicalSection} from "./contracts.ts";
import {fail,integer,obj} from "./values.ts";
export const SECTION_LIMITS={minThickness:20,maxThickness:10000,reference:"centerline"} as const;
export function validateThickness(kind:ElementKind,value:unknown,path:string):number{
 if(kind!=="wall"&&kind!=="barrier"&&kind!=="conduit")fail(path,"Physical thickness is declared only on walls, barriers or conduits");
 return integer(value,path,SECTION_LIMITS.minThickness,SECTION_LIMITS.maxThickness);
}
export function validatePhysicalSection(kind:ElementKind,value:unknown,path:string):PhysicalSection{
 if(kind!=="wall"&&kind!=="barrier"&&kind!=="door"&&kind!=="window"&&kind!=="conduit")fail(path,"Invalid physical section kind");
 const o=obj(value,["z","height","thicknessMm"],path),z=integer(o.z,path+"/z"),height=integer(o.height,path+"/height",1,1000000),thicknessMm=integer(o.thicknessMm,path+"/thicknessMm",SECTION_LIMITS.minThickness,SECTION_LIMITS.maxThickness);
 if(z+height>1000000)fail(path,"Section exceeds vertical coordinate range");
 return {z,height,thicknessMm};
}
