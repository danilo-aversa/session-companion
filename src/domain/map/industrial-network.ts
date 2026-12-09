import type {CompiledShape,ConduitLinks,ElementKind,MapDocument,MapElement,MapFloor,MechanismPort} from "./contracts.ts";
import {array,choice,fail,id,integer,obj,point,unique} from "./values.ts";
import {containsPoint,consume,equal,boxesOverlap,overlapArea2,type WorkBudget} from "./kernel.ts";
import {CONDUIT_VARIANTS} from "./variants.ts";
import {regionKey} from "./contracts.ts";
import {compileGeometry} from "./curves.ts";
import {isSolidKind} from "./spatial-volume.ts";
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
  const p=path+"/"+end,r=obj(o[end],["elementId","port"],p,["portId","riserApertures"]),elementId=id(r.elementId,p+"/elementId"),port=choice(r.port,["start","end","body","machine"] as const,p+"/port");
  if(port==="machine"){if(Object.hasOwn(r,"riserApertures"))fail(p,"Risers connect conduit endpoints only");links[end]={elementId,port,portId:id(r.portId,p+"/portId")};}else{if(Object.hasOwn(r,"portId"))fail(p,"Port ID is only valid for a typed mechanism port");const riserApertures=Object.hasOwn(r,"riserApertures")?array(r.riserApertures,p+"/riserApertures",16,1).map(x=>id(x,p+"/riserApertures")):undefined;if(riserApertures&&(port==="body"||new Set(riserApertures).size!==riserApertures.length))fail(p,"Riser requires unique apertures and conduit endpoint");links[end]={elementId,port,...(riserApertures?{riserApertures}:{})};}
 }
 if(!links.start&&!links.end)fail(path,"Empty industrial links");
 return links;
}
type Entry={element:MapElement;shape:CompiledShape;floorId:string};
const endpoint=(shape:CompiledShape,end:"start"|"end")=>end==="start"?shape.outer[0]!:shape.outer[shape.outer.length-1]!;
/** Explicit references only; crossing or touching paths do not imply a connection. */
export interface RiserMark {end:"start"|"end";regions:string[]}
export function validateIndustrialNetwork(entries:ReadonlyMap<string,Entry>,budget:WorkBudget,path:string,floors:readonly MapFloor[]=[],contains?:(a:CompiledShape,b:CompiledShape,budget:WorkBudget)=>boolean){
 const riserMarks=new Map<string,RiserMark[]>(),endpointEdges=new Map<string,Set<string>>(),riserEndpoints=new Set<string>(),usedApertures=new Set<string>(),floorById=new Map(floors.map(f=>[f.id,f]));
 const keyOf=(id:string,end:string)=>JSON.stringify([id,end]);
 const record=(a:string,b:string)=>{const s=endpointEdges.get(a)??new Set<string>();s.add(b);endpointEdges.set(a,s);};
 const ports=new Map<string,Map<string,MechanismPort>>(),occupied=new Set<string>();
 for(const [key,{element:e,shape}] of entries){if(!e.mechanismPorts)continue;const p=path+"/element/"+key+"/mechanismPorts",byId=new Map<string,MechanismPort>();for(const port of e.mechanismPorts){consume(budget,shape.outer.length+shape.holes.reduce((n,r)=>n+r.length,0));if(port.z<e.z||port.z+port.height>e.z+e.height||!containsPoint(shape,port.point))fail(p+"/"+port.id,"Technical port must lie inside mechanism footprint and vertical extent");byId.set(port.id,port);}ports.set(key,byId);}
 for(const [key,{element:e,shape,floorId}] of entries)for(const end of ["start","end"] as const){
  const link=e.conduitLinks?.[end];if(!link)continue;consume(budget);
  const p=path+"/element/"+key+"/conduitLinks/"+end,target=entries.get(link.elementId);
  if(!target||target.element.id===key)fail(p,"Industrial link needs a distinct target");
  const t=target.element,position=endpoint(shape,end);
  const sourceKey=keyOf(e.id,end),targetKey=keyOf(t.id,link.port==="machine"?link.portId:link.port);record(sourceKey,targetKey);if(t.kind==="conduit")record(targetKey,sourceKey);
  const apertures=link.port!=="machine"?link.riserApertures:undefined;
  if(apertures){
   if(t.kind!=="conduit"||(link.port!=="start"&&link.port!=="end")||target.floorId===floorId||e.z>=t.z||e.variant!==t.variant||e.height!==t.height||e.thicknessMm!==t.thicknessMm||!equal(position,endpoint(target.shape,link.port)))fail(p,"Riser requires aligned lower-to-upper conduit endpoints with matching medium and section");
   if(riserEndpoints.has(sourceKey)||riserEndpoints.has(targetKey))fail(p,"Riser endpoint already occupied");riserEndpoints.add(sourceKey);riserEndpoints.add(targetKey);
   const half=Math.ceil(e.thicknessMm!/2),foot=compileGeometry({kind:"rectangle",bounds:{x:position.x-half,y:position.y-half,width:half*2,height:half*2}},p+"/riser",budget),required=floors.filter(f=>f.elevation>e.z&&f.elevation<=t.z&&boxesOverlap(f.bounds,foot.bounds)).sort((a,b)=>a.elevation-b.elevation);
   if(!contains||!floorById.has(floorId)||!floorById.has(target.floorId)||required.length!==apertures.length||!required.some(f=>f.id===target.floorId))fail(p,"Riser needs an explicit aperture on every crossed floor");
   const regions=[regionKey(floorId,e.regionId),regionKey(target.floorId,t.regionId)];
   for(const [i,apertureId] of apertures.entries()){const a=entries.get(apertureId),f=required[i]!;if(!a||a.floorId!==f.id||a.element.kind!=="vertical-opening"||a.element.hatchPolicy||a.element.z!==f.elevation||!contains(a.shape,foot,budget)||usedApertures.has(apertureId))fail(p,"Riser aperture must be unique, ordered bottom-to-top, unhatchable, at floor elevation and contain full section");usedApertures.add(apertureId);regions.push(regionKey(a.floorId,a.element.regionId));}
   for(const {element:obstacle,shape:obstacleShape} of entries.values()){consume(budget);if(!isSolidKind(obstacle.kind)||obstacle.z>=t.z+t.height||obstacle.z+obstacle.height<=e.z||!boxesOverlap(obstacleShape.bounds,foot.bounds))continue;if(overlapArea2(obstacleShape,foot,budget)>0)fail(p,"Solid element obstructs riser clearance");}
   for(const [id,side] of [[e.id,end],[t.id,link.port]] as const){const list=riserMarks.get(id)??[];list.push({end:side,regions:[...new Set(regions)]});riserMarks.set(id,list);}continue;
  }
  if(target.floorId!==floorId)fail(p,"Cross-floor industrial link requires explicit riser apertures");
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
 for(const endpoint of riserEndpoints)if(endpointEdges.get(endpoint)?.size!==1)fail(path,"Riser endpoint cannot also join another conduit or mechanism");return riserMarks;
}
/** Private graph of authored links; no traversal or fluid simulation, no public identifiers. */
export function industrialNeighbors(map:MapDocument,elementId:string):string[]{
 const result=new Set<string>();
 for(const f of map.floors)for(const e of f.elements)for(const link of Object.values(e.conduitLinks??{})){
  if(e.id===elementId)result.add(link.elementId);if(link.elementId===elementId)result.add(e.id);
 }
 return [...result].sort();
}
