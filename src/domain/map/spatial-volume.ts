import type {ElementKind,SolidExtent} from "./contracts.ts";
import {fail,integer,obj} from "./values.ts";
export const SOLID_KINDS=["column","table","crate","bed","platform"] as const satisfies readonly ElementKind[];
export function isSolidKind(kind:ElementKind){return (SOLID_KINDS as readonly ElementKind[]).includes(kind);}
export function overlapZ(a:SolidExtent,b:SolidExtent){return a.z<b.z+b.height&&b.z<a.z+a.height;}
export function validateSolidExtent(kind:ElementKind,value:unknown,path:string):SolidExtent{
 if(!isSolidKind(kind))fail(path,"Occupied extrusion requires a supported solid kind");
 const o=obj(value,["z","height"],path),z=integer(o.z,path+"/z"),height=integer(o.height,path+"/height",1,1000000);
 if(z+height>1000000)fail(path,"Extrusion exceeds vertical coordinate range");
 return {z,height};
}
