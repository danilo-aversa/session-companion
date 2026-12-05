import {LAYERS,MAP_LIMITS,type ProjectionDTO,type ProjectionShape,type CompiledShape,type Point} from "./contracts.ts";
import {MATERIALS,KINDS} from "./registry.ts";
import {obj,array,integer,bool,choice,point,bounds,envelope,fail} from "./values.ts";
const same=(a:Point,b:Point)=>a.x===b.x&&a.y===b.y;
export function validateProjectionDTO(value:unknown):ProjectionDTO{
 const o=obj(value,["schemaVersion","version","blackout","bounds","gridMm","shapes"],"projection");if(o.schemaVersion!==1)fail("projection","Unsupported projection schema");
 const version=integer(o.version,"projection/version",0,Number.MAX_SAFE_INTEGER-1),blackout=bool(o.blackout,"projection/blackout"),gridMm=integer(o.gridMm,"projection/gridMm",100,100000);
 if(blackout){if(o.bounds!==null||!Array.isArray(o.shapes)||o.shapes.length!==0||gridMm!==1000)fail("projection","Blackout must contain no geometry or authored metadata");return {schemaVersion:1,version,blackout:true,bounds:null,gridMm:1000,shapes:[]};}
 const view=bounds(o.bounds,"projection/bounds");let count=0;
 const shapeValue=(v:unknown,p:string):CompiledShape=>{const s=obj(v,["closed","outer","holes","bounds"],p),closed=bool(s.closed,p+"/closed");
 const ring=(v:unknown,path:string,min:number)=>{const a=array(v,path,4096,min).map((v,i)=>point(v,path+"/"+i));count+=a.length;if(count>MAP_LIMITS.derived)fail(p,"Projection point budget exceeded");if(a.some((v,i)=>i>0&&same(v,a[i-1]!)))fail(p,"Zero length edge");return a;};
 const outer=ring(s.outer,p+"/outer",closed?3:2),holes=array(s.holes,p+"/holes",MAP_LIMITS.holes).map((v,i)=>ring(v,p+"/holes/"+i,3));if(!closed&&holes.length)fail(p,"Open shape has holes");
 const b=obj(s.bounds,["x","y","width","height"],p+"/bounds"),actual=envelope(outer);if(b.x!==actual.x||b.y!==actual.y||b.width!==actual.width||b.height!==actual.height||closed&&(actual.width===0||actual.height===0))fail(p,"Shape bounds mismatch");
 for(const hole of holes)for(const pt of hole)if(pt.x<actual.x||pt.x>actual.x+actual.width||pt.y<actual.y||pt.y>actual.y+actual.height)fail(p,"Hole outside bounds");
 return {closed,outer,holes,bounds:actual};};
 const shapes=array(o.shapes,"projection/shapes",MAP_LIMITS.elements*2,1).map((v,i):ProjectionShape=>{const p="projection/shape/"+i,s=obj(v,["kind","layer","shape","material"],p),kind=choice(s.kind,KINDS,p+"/kind"),layer=LAYERS[kind];if(s.layer!==layer)fail(p,"Registry layer mismatch");const shape=shapeValue(s.shape,p+"/shape");if(shape.closed!==(kind!=="wall"&&kind!=="door"&&kind!=="window"))fail(p,"Registry shape mismatch");return {kind,layer,shape,material:choice(s.material,MATERIALS,p+"/material")};});
 return {schemaVersion:1,version,blackout:false,bounds:view,gridMm,shapes};
}
