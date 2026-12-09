/** Production adapter: same parser, kernel and canonical validator as import. */
import {intersect,union,difference,inflatePaths,FillRule,JoinType,EndType} from "clipper2-ts";
import {geometryValue,compileGeometry} from "./curves.ts";
import {newBudget,consume,signedArea2,overlapArea2,containsPoint,pointOnSegment} from "./kernel.ts";
import {validateMap} from "./geometry.ts";
import {measureHostPath,hostedGeometry,openingConnectionPoint} from "./host-path.ts";
import {MAP_LIMITS} from "./contracts.ts";
import {REGISTRY,MATERIALS} from "./registry.ts";
import {validateSpiralStair,spiralFootprint} from "./spiral-stair.ts";
import {validateVariant} from "./variants.ts";
import {ConstructionError,expandConstruction,CONSTRUCTION_LIMITS} from "./construction.mjs";
import {constructionDiagnostic,constructionReport} from "./construction-report.mjs";
const fail=(code,path,message)=>{throw new ConstructionError(code,path,message);};
const ringOrder=(a,b)=>a.x-b.x||a.y-b.y;
function normalizeRing(r){
 let first=0;for(let i=1;i<r.length;i++)if(ringOrder(r[i],r[first])<0)first=i;
 return [...r.slice(first),...r.slice(0,first)].map(({x,y})=>({x,y}));
}
function canonicalPolygon(paths,path,componentAt,shape,budget){
 let points=0;const outers=[],holes=[];
 for(const ring of paths){points+=ring.length;if(points>MAP_LIMITS.derived||ring.length>MAP_LIMITS.ring||ring.length<3||ring.some(q=>!Number.isSafeInteger(q.x)||!Number.isSafeInteger(q.y)||Math.abs(q.x)>MAP_LIMITS.coordinate||Math.abs(q.y)>MAP_LIMITS.coordinate))fail("BOOLEAN_LIMIT",path,"Result exceeds canonical ring/coordinate limits");
  const area=signedArea2(ring);if(!area)fail("BOOLEAN_DEGENERATE",path,"Degenerate result ring");(area>0?outers:holes).push(normalizeRing(ring));}
 if(!outers.length)fail("BOOLEAN_COMPONENTS",path,"Operation produced an empty surface");
 if(outers.length!==1&&!componentAt)fail("BOOLEAN_COMPONENTS",path,"Result is disconnected; declare separate regions/components or explicitly select componentAt");
 if(outers.length>128||holes.length>128)fail("BOOLEAN_LIMIT",path,"Result component budget exceeded");
 if(!componentAt&&outers.length===1){
  if(holes.length>MAP_LIMITS.holes)fail("BOOLEAN_LIMIT",path,"Too many holes");
  holes.sort((a,b)=>ringOrder(a[0],b[0])||a.length-b.length);
  return {kind:"polygon",outer:outers[0],holes};
 }
 // A hole belongs to the smallest containing outer; nested islands stay separate.
 const components=outers.map((outer,i)=>{const g={kind:"polygon",outer,holes:[]};return {g,area:signedArea2(outer),outer:shape(g,path+"/component/"+i+"/outer")};});
 for(const h of holes){
  const owners=components.filter(c=>{consume(budget,c.outer.outer.length);return containsPoint(c.outer,h[0]);}).sort((a,b)=>a.area-b.area);
  if(!owners.length||owners.length>1&&owners[0].area===owners[1].area)fail("BOOLEAN_COMPONENTS",path,"Ambiguous or missing hole owner");
  owners[0].g.holes.push(h);
 }
 const matches=[];
 for(const [i,c] of components.entries()){
  if(c.g.holes.length>MAP_LIMITS.holes)fail("BOOLEAN_LIMIT",path,"Too many holes in component");
  c.g.holes.sort((a,b)=>ringOrder(a[0],b[0])||a.length-b.length);
  const g={kind:"polygon",outer:c.g.outer,holes:c.g.holes},s=shape(g,path+"/component/"+i),rings=[s.outer,...s.holes];
  let boundary=false;for(const ring of rings)for(let k=0;k<ring.length;k++){consume(budget);if(pointOnSegment(componentAt,ring[k],ring[(k+1)%ring.length]))boundary=true;}
  if(boundary)fail("BOOLEAN_SELECTOR",path,"componentAt must not lie on a boundary");
  consume(budget,rings.reduce((n,r)=>n+r.length,0));if(containsPoint(s,componentAt))matches.push(g);
 }
 if(matches.length!==1)fail("BOOLEAN_SELECTOR",path,"componentAt must select exactly one filled component");
 return matches[0];
}
export function compileConstructionDetailed(source){
 const budget=newBudget(),cache=new WeakMap(),trace=[],limit=budget.remaining;
 function shape(g,path){if(cache.has(g))return cache.get(g);const value=compileGeometry(geometryValue(g,path),path,budget);cache.set(g,value);return value;}
 function primitive(g,path){const parsed=geometryValue(g,path);shape(parsed,path);return parsed;}
 function boolean(op,gs,options,path){
  const inputs=gs.map((g,i)=>shape(g,path+"/operand/"+i));if(inputs.some(s=>!s.closed))fail("BOOLEAN_OPEN",path,"Boolean/offset operators require closed surfaces");
  const rings=inputs.map(s=>[s.outer,...s.holes].map(ring=>ring.map(({x,y})=>({x,y}))));const n=rings.flat().reduce((s,r)=>s+r.length,0);if(n>4096)fail("BOOLEAN_LIMIT",path,"Boolean operand point budget (4096) exceeded");consume(budget,n+Math.ceil(n*n/8));
  let output;
  try{
   if(op==="union")output=union(rings[0],rings[1],FillRule.NonZero);
   else if(op==="intersection")output=intersect(rings[0],rings[1],FillRule.NonZero);
   else if(op==="difference")output=difference(rings[0],rings[1],FillRule.NonZero);
   else if(op==="offset")output=inflatePaths(rings[0],options.distanceMm,{miter:JoinType.Miter,round:JoinType.Round,bevel:JoinType.Bevel}[options.join],EndType.Polygon,2,3);
   else fail("OPERATOR",path,"Unknown boolean operator");
  }catch(e){if(e instanceof ConstructionError)throw e;fail("BOOLEAN_KERNEL",path,e instanceof Error?e.message:String(e));}
  const result=canonicalPolygon(output,path,options?.componentAt,shape,budget);shape(result,path+"/result");return result;
 }
 function element(e,path){if(!Object.hasOwn(REGISTRY,e.kind))fail("ELEMENT_KIND",path,"Unknown canonical element kind");const reg=REGISTRY[e.kind];if(!reg.geometries.includes(e.geometry.kind))fail("ELEMENT_GEOMETRY",path,"Transformed shape not supported by this element; use a compatible orientation or primitive");if(!MATERIALS.includes(e.material))fail("MATERIAL",path,"Unsupported canonical material");if(Object.hasOwn(e,"variant"))validateVariant(e.kind,e.variant,path+"/variant");if(shape(e.geometry,path+"/geometry").closed!==reg.closed)fail("ELEMENT_GEOMETRY",path,"Geometry closure differs from the canonical element kind");}
 let expanded;
 try{
  expanded=expandConstruction(source,{primitive,shape,boolean,element,spiral:(v,p)=>spiralFootprint(validateSpiralStair("stairs",v,p)),hostPath:(s,p)=>measureHostPath(s,p,budget),hostGeometry:hostedGeometry,openingPoint:openingConnectionPoint,overlap:(a,b)=>overlapArea2(a,b,budget)},entry=>trace.push(entry));
  const map=validateMap(expanded,"construction/result");return {map,report:constructionReport(map,trace,budget,limit)};
 }catch(error){
  const d=constructionDiagnostic(error,trace,expanded);if(d&&d!==error.diagnostic){const wrapped=new ConstructionError(d.code,d.path,d.message);wrapped.diagnostic=d;throw wrapped;}throw error;
 }
}
export function compileConstruction(source){return compileConstructionDetailed(source).map;}
export {CONSTRUCTION_LIMITS,ConstructionError};
