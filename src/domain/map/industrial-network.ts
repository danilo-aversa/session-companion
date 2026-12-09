import type {CompiledShape,ConduitLinks,ElementKind,MapDocument,MapElement} from "./contracts.ts";
import {choice,fail,id,obj} from "./values.ts";
import {containsPoint,consume,equal,type WorkBudget} from "./kernel.ts";
export function validateConduitLinks(kind:ElementKind,value:unknown,path:string):ConduitLinks{
 if(kind!=="conduit")fail(path,"Industrial links require a conduit");
 const o=obj(value,[],path,["start","end"]),links:ConduitLinks={};
 for(const end of ["start","end"] as const)if(Object.hasOwn(o,end)){
  const r=obj(o[end],["elementId","port"],path+"/"+end);links[end]={elementId:id(r.elementId,path+"/"+end+"/elementId"),port:choice(r.port,["start","end","body"] as const,path+"/"+end+"/port")};
 }
 if(!links.start&&!links.end)fail(path,"Empty industrial links");
 return links;
}
type Entry={element:MapElement;shape:CompiledShape;floorId:string};
const endpoint=(shape:CompiledShape,end:"start"|"end")=>end==="start"?shape.outer[0]!:shape.outer[shape.outer.length-1]!;
/** Explicit references only; crossing or touching paths do not imply a connection. */
export function validateIndustrialNetwork(entries:ReadonlyMap<string,Entry>,budget:WorkBudget,path:string){
 for(const [key,{element:e,shape,floorId}] of entries)for(const end of ["start","end"] as const){
  const link=e.conduitLinks?.[end];if(!link)continue;
  const p=path+"/element/"+key+"/conduitLinks/"+end,target=entries.get(link.elementId);
  if(!target||target.element.id===key||target.floorId!==floorId)fail(p,"Industrial link needs a distinct same-floor target");
  const t=target.element,point=endpoint(shape,end);
  if(t.kind==="conduit"){
   if(link.port==="body"||e.variant!==t.variant||e.z!==t.z||e.height!==t.height||e.thicknessMm!==t.thicknessMm||!equal(point,endpoint(target.shape,link.port)))fail(p,"Conduit endpoints must match XYZ, medium and section");
  }else if(t.kind==="mechanism"){
   consume(budget,target.shape.outer.length+target.shape.holes.reduce((n,r)=>n+r.length,0));
   if(link.port!=="body"||e.z<t.z||e.z+e.height>t.z+t.height||!containsPoint(target.shape,point))fail(p,"Conduit must terminate within declared mechanism footprint and vertical extent");
  }else fail(p,"Industrial link target must be conduit or mechanism");
 }
}
/** Private graph of authored links; no traversal or fluid simulation, no public identifiers. */
export function industrialNeighbors(map:MapDocument,elementId:string):string[]{
 const result=new Set<string>();
 for(const f of map.floors)for(const e of f.elements)for(const link of Object.values(e.conduitLinks??{})){
  if(e.id===elementId)result.add(link.elementId);if(link.elementId===elementId)result.add(e.id);
 }
 return [...result].sort();
}
