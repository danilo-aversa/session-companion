import type {BasinPolicy,CompiledBasin,CompiledElement,ElementKind,MapElement,MapSessionState} from "./contracts.ts";
import {array,fail,integer,obj} from "./values.ts";
import {geometryValue} from "./curves.ts";
import {validateFloorSurface} from "./floor-surface.ts";
export const BASIN_LIMITS={profiles:16,maxDepthMm:1000000,dryPatterns:["slabs","brick","earth","sand","rock","mosaic","mud","rubble","obsidian","ash"]} as const;
export function validateBasin(kind:ElementKind,surface:unknown,height:unknown,value:unknown,path:string):BasinPolicy{
 if(kind!=="terrain")fail(path,"Basin requires terrain");
 const wet=validateFloorSurface(kind,surface,path+"/wetSurface");if(wet.pattern!=="water"&&wet.pattern!=="magma")fail(path,"Basin liquid must be water or magma");
 const max=integer(height,path+"/maxDepth",1,BASIN_LIMITS.maxDepthMm),o=obj(value,["initialDepthMm","drySurface"],path,["profiles"]),initialDepthMm=integer(o.initialDepthMm,path+"/initialDepthMm",0,max),drySurface=validateFloorSurface(kind,o.drySurface,path+"/drySurface");
 if(!(BASIN_LIMITS.dryPatterns as readonly string[]).includes(drySurface.pattern))fail(path,"Unsupported dry basin surface");
 const profiles=Object.hasOwn(o,"profiles")?array(o.profiles,path+"/profiles",BASIN_LIMITS.profiles,1).map((v,i)=>{const p=path+"/profiles/"+i,r=obj(v,["depthMm","geometry"],p);return {depthMm:integer(r.depthMm,p+"/depthMm",1,max),geometry:geometryValue(r.geometry,p+"/geometry")};}):undefined;
 if(profiles&&(profiles[0]!.depthMm!==1||profiles.some((p,i)=>i>0&&p.depthMm<=profiles[i-1]!.depthMm)))fail(path,"Profiles must begin at 1 mm and increase strictly");
 return {initialDepthMm,drySurface,...(profiles?{profiles}:{})};
}
type BasinState=Pick<MapSessionState,"basinDepthOverrides">;
export function basinDepth(id:string,initial:number,state:BasinState):number{return state.basinDepthOverrides?.find(x=>x.basinId===id)?.depthMm??initial;}
export function basinDefinitions(elements:readonly MapElement[]){return elements.filter(e=>e.basin).map(e=>({id:e.id,initial:e.basin!.initialDepthMm,max:e.height}));}
/** Derived appearance only. Do not write these items back to the canonical map or session. */
export function resolveBasinElements(elements:readonly CompiledElement[],state:BasinState):CompiledElement[]{
 const result:CompiledElement[]=[];
 for(const element of elements){
  const {basin,...e}=element;if(!basin){result.push(element);continue;}
  const depth=basinDepth(e.id,basin.initialDepthMm,state);
  result.push({...e,surface:basin.drySurface});
  if(depth===0)continue;
  const wet=basin.profiles?.filter(p=>p.depthMm<=depth).at(-1)?.shape??e.shape;
  result.push({...e,id:e.id+":liquid",shape:wet,liquidSurfaceZ:basin.bottomZ+depth});
 }
 return result;
}
