/** Authoring-only conversion. Never infer intent or rewrite a live map.
 * Input must be a validated canonical map; wrapper verifies an exact round trip.
 */
import {validateMap} from "./geometry.ts";
import {compileConstruction,ConstructionError} from "./construction-runtime.mjs";
import {diffConstructionMaps} from "./construction-diff.mjs";
const clone=value=>JSON.parse(JSON.stringify(value));
function singleLine(g){return g?.kind==="path"&&!g.closed&&g.segments.length===1&&g.segments[0].kind==="line"?[g.start,g.segments[0].to]:null;}
function same(a,b){return a.x===b.x&&a.y===b.y;}
function unsupported(path,message){throw new ConstructionError("DECOMPILE_UNSUPPORTED",path,message);}
export function explicitConstructionRecipe(map){
 const source=clone(map);
 return {format:"sc-map-construction",schemaVersion:1,id:source.id,title:source.title,gridMm:source.gridMm,floors:source.floors.map(f=>{
  const byId=new Map(f.elements.map(e=>[e.id,e]));
  const elements=f.elements.map(e=>{
   const out={...e,z:e.z-f.elevation};
   if(!e.host)return out;
   const path="map/floor/"+f.id+"/element/"+e.id,w=singleLine(byId.get(e.host.wallId)?.geometry),line=singleLine(e.geometry);
   if(!w||!line)unsupported(path,"Opening/host must be a canonical single straight path to preserve source geometry");
   const [a,b]=w,len=Math.hypot(b.x-a.x,b.y-a.y),p={x:Math.round(a.x+(b.x-a.x)*e.host.start/len),y:Math.round(a.y+(b.y-a.y)*e.host.start/len)};
   delete out.geometry;if(!same(line[0],p))out.reverse=true;
   return out;
  });
  return {...f,elements,elementOrder:f.elements.map(e=>e.id)};
 }),connections:source.connections};
}
export function decompileConstructionMap(value){
 const original=validateMap(value,"decompile/input"),recipe=explicitConstructionRecipe(original),compiled=compileConstruction(recipe),comparison=diffConstructionMaps({...original,schemaVersion:2},compiled);
 if(comparison.changed)throw new ConstructionError("DECOMPILE_ROUNDTRIP","decompile/result","Explicit recipe changes canonical geometry, identities, fields or ordering; no output written");
 return {recipe,map:compiled,sourceMapSchemaVersion:original.schemaVersion,outputMapSchemaVersion:compiled.schemaVersion,comparison};
}
