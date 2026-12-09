import type {CompiledShape,ConduitLinks,ElementKind,MapDocument,MapElement,MechanismPort} from "./contracts.ts";
import {array,choice,fail,id,integer,obj,point,unique} from "./values.ts";
import {containsPoint,consume,equal,type WorkBudget} from "./kernel.ts";
import {CONDUIT_VARIANTS} from "./variants.ts";
import {SECTION_LIMITS} from "./physical-section.ts";
export const INDUSTRIAL_PORT_LIMITS={portsPerMechanism:32} as const;
export function validateMechanismPorts(kind:ElementKind,value:unknown,path:string):MechanismPort[]{
 if(kind!=="mechanism")fail(path,"Technical ports require a mechanism");
 const ports=array(value,path,INDUSTRIAL_PORT_LIMITS.portsPerMechanism,1).map((v,i)=>{const p=path+"/"+i,o=obj(v,["id","point","z","height","thicknessMm","medium","role"],p);return {id:id(o.id,p+"/id"),point:point(o.point,p+"/point"),z:integer(o.z,p+"/z"),height:integer(o.height,p+"/height",1,1000000),thicknessMm:integer(o.thicknessMm,p+"/thicknessMm",SECTION_LIMITS.minThickness,SECTION_LIMITS.maxThickness),medium:choice(o.medium,CONDUIT_VARIANTS,p+"/medium"),role:choice(o.role,["input","output","bidirectional"] as const,p+"/role")};});unique(ports,x=>x.id,path);return ports;
}
export function validateConduitLinks(kind:ElementKind,value:unknown,path:string):ConduitLinks{
 if(kind!=="conduit")fail(path,"Industrial links require a conduit");
 const o=obj(value,[],path,["start","end"]),links:ConduitLinks={};
 for(const end of ["start","end"] as const)if(Object.hasOwn(o,end)){
  const p=path+"/"+end,r=obj(o[end],["elementId","port"],p,["portId"]),elementId=id(r.elementId,p+"/elementId"),port=choice(r.port,["start","end","body","machine"] as const,p+"/port");
  if(port==="machine")links[end]={elementId,port,portId:id(r.portId,p+"/portId")};else{if(Object.hasOwn(r,"portId"))fail(p,"Port ID is only valid for a typed mechanism port");links[end]={elementId,port};}
 }
 if(!links.start&&!links.end)fail(path,"Empty industrial links");
 return links;
}
type Entry={element:MapElement;shape:CompiledShape;floorId:string};
const endpoint=(shape:CompiledShape,end:"start"|"end")=>end==="start"?shape.outer[0]!:shape.outer[shape.outer.length-1]!;
/** Explicit references only; crossing or touching paths do not imply a connection. */
export function validateIndustrialNetwork(entries:ReadonlyMap<string,Entry>,budget:WorkBudget,path:string){
 const ports=new Map<string,Map<string,MechanismPort>>(),occupied=new Set<string>();
 for(const [key,{element:e,shape}] of entries){if(!e.mechanismPorts)continue;const p=path+"/element/"+key+"/mechanismPorts",byId=new Map<string,MechanismPort>();for(const port of e.mechanismPorts){consume(budget,shape.outer.length+shape.holes.reduce((n,r)=>n+r.length,0));if(port.z<e.z||port.z+port.height>e.z+e.height||!containsPoint(shape,port.point))fail(p+"/"+port.id,"Technical port must lie inside mechanism footprint and vertical extent");byId.set(port.id,port);}ports.set(key,byId);}
 for(const [key,{element:e,shape,floorId}] of entries)for(const end of ["start","end"] as const){
  const link=e.conduitLinks?.[end];if(!link)continue;consume(budget);
  const p=path+"/element/"+key+"/conduitLinks/"+end,target=entries.get(link.elementId);
  if(!target||target.element.id===key||target.floorId!==floorId)fail(p,"Industrial link needs a distinct same-floor target");
  const t=target.element,position=endpoint(shape,end);
  if(t.kind==="conduit"){
   if((link.port!=="start"&&link.port!=="end")||e.variant!==t.variant||e.z!==t.z||e.height!==t.height||e.thicknessMm!==t.thicknessMm||!equal(position,endpoint(target.shape,link.port)))fail(p,"Conduit endpoints must match XYZ, medium and section");
  }else if(t.kind==="mechanism"){
   if(link.port==="machine"){
    const port=ports.get(t.id)?.get(link.portId),key=JSON.stringify([t.id,link.portId]);
    if(!port)fail(p,"Unknown named mechanism port");if(e.variant!==port.medium||e.z!==port.z||e.height!==port.height||e.thicknessMm!==port.thicknessMm||!equal(position,port.point))fail(p,"Typed mechanism port mismatch: expected "+JSON.stringify({point:port.point,z:port.z,height:port.height,thicknessMm:port.thicknessMm,medium:port.medium})+", received "+JSON.stringify({point:position,z:e.z,height:e.height,thicknessMm:e.thicknessMm,medium:e.variant}));
    if(occupied.has(key))fail(p,"Technical port already has an explicit conduit endpoint");occupied.add(key);
   }else{
    consume(budget,target.shape.outer.length+target.shape.holes.reduce((n,r)=>n+r.length,0));
    if(link.port!=="body"||t.mechanismPorts||e.z<t.z||e.z+e.height>t.z+t.height||!containsPoint(target.shape,position))fail(p,"Legacy body link requires an untyped mechanism and matching footprint/vertical extent");
   }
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
