// Shared independent qualification, actual project wrapper and pinned libraries.
import {compileGeometry,geometryValue} from "../../../src/domain/map/curves.ts";
import {overlapArea2,outsideArea2,segmentIntersections,containsPoint,containsLine,newBudget,consume,filledArea2,boxesTouch,boxesOverlap} from "../../../src/domain/map/kernel.ts";
import {booleanCases,segments,polygons,invalidRings} from "./geometry-fixtures.mjs";
import {area2,polygonArea2,maxArcChordError} from "./geometry-oracle.mjs";
const point=([x,y])=>({x,y});
const tuple=p=>[p.x,p.y];
const ring=ps=>ps.map(point);
const check=(v,m)=>{if(!v)throw Error(m);};
const same=(a,b,m)=>check(JSON.stringify(a)===JSON.stringify(b),m);
const compile=(g,id="qa")=>compileGeometry(geometryValue(g,"qa/"+id),"qa/"+id,newBudget());
const rectangle=b=>({kind:"rectangle",bounds:{x:b.x,y:b.y,width:b.w,height:b.h}});
function rejected(fn,id){try{fn();}catch(e){check(e?.name==="PackageError"&&e.diagnostic?.code==="MAP_VALIDATION",id+" untyped "+e);return;}throw Error(id+" was accepted");}
const polygon=p=>({kind:"polygon",outer:ring(p.outer),holes:p.holes.map(ring)});
function sampleDeviation(points,at){
 let max=0;
 for(let i=0;i<=2000;i++){
  const p=at(i/2000);let nearest=Infinity;
  for(let j=1;j<points.length;j++){
   const a=points[j-1],b=points[j],dx=b.x-a.x,dy=b.y-a.y,d=dx*dx+dy*dy;
   const t=d?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/d)):0;
   nearest=Math.min(nearest,Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy));
  }
  max=Math.max(max,nearest);
 }
 return max;
}
export function independentKernelProbe(){
 const cases=[];
 for(const f of booleanCases){
  const a=compile(rectangle(f.a),f.id+"-a"),b=compile(rectangle(f.b),f.id+"-b"),raw=JSON.stringify([a,b]);
  const overlap=overlapArea2(a,b,newBudget()),outside=outsideArea2(a,b,newBudget());
  check(BigInt(overlap)===f.expected[1],f.id+" wrapper overlap");
  check(BigInt(outside)===f.expected[2],f.id+" wrapper difference");
  check(overlap+outside===filledArea2(a),f.id+" area conservation");
  check(overlapArea2(b,a,newBudget())===overlap,f.id+" symmetry");
  check(JSON.stringify([a,b])===raw,f.id+" mutated input");
  cases.push({id:f.id,overlap,outside,a,b});
 }
 for(const f of segments){
  const hits=segmentIntersections(...f.points.map(point)),n=f.expected==="disjoint"?0:f.expected==="overlap"?2:1;
  check(hits.length===n,f.id+" intersection count expected "+n+" got "+hits.length);
  for(const p of hits)check(Number.isFinite(p.x)&&Number.isFinite(p.y),f.id+" nonfinite intersection");
  cases.push({id:f.id,hits:hits.map(tuple).sort((a,b)=>a[0]-b[0]||a[1]-b[1])});
 }
 for(const [id,p] of Object.entries(polygons)){
  const g=polygon(p),s=compile(g,id);
  check(BigInt(filledArea2(s))===p.area2,id+" signed area");
  check(polygonArea2({outer:s.outer.map(tuple),holes:s.holes.map(h=>h.map(tuple))})===p.area2,id+" compiled rings");
  check(area2(s.outer.map(tuple))>0n,id+" outer orientation");
  for(const h of s.holes)check(area2(h.map(tuple))<0n,id+" hole orientation");
  same(s,compile(g,id),id+" raw repeat");
  cases.push({id,shape:s});
 }
 const h=compile(polygon(polygons.hole),"hole-contains");
 check(containsPoint(h,{x:500,y:500}),"inside solid");
 check(!containsPoint(h,{x:2500,y:2500}),"hole filled");
 check(!containsPoint(h,{x:6000,y:2500}),"outside solid");
 check(!containsLine(h,{x:500,y:2500},{x:4500,y:2500}),"line crosses hole");
 check(containsLine(h,{x:500,y:500},{x:4500,y:500}),"line within solid");
 for(const f of invalidRings)rejected(()=>compile(polygon(f),f.id),f.id);
 rejected(()=>compile(polygon({outer:[...polygons.concave.outer].reverse(),holes:[]}),"wrong-winding"),"wrong winding");
 rejected(()=>compile({kind:"rectangle",bounds:{x:0,y:0,width:0,height:1}}),"zero width");
 rejected(()=>compile({kind:"circle",center:{x:999995,y:0},radius:10}),"circle outside coordinate domain");
 rejected(()=>compile({kind:"path",start:{x:0,y:0},segments:[{kind:"line",to:{x:1000,y:0}},{kind:"line",to:{x:1000,y:1000}}],closed:true}),"implicit path close");
 rejected(()=>compile({kind:"arc",start:{x:1000,y:0},center:{x:0,y:0},end:{x:0,y:1100},clockwise:true}),"radius mismatch");
 rejected(()=>compile({kind:"arc",start:{x:1000,y:0},center:{x:0,y:0},end:{x:1000,y:0},clockwise:true}),"degenerate arc");
 rejected(()=>consume({remaining:0}),"work budget");
 const arcSource={kind:"arc",start:{x:10000,y:0},center:{x:0,y:0},end:{x:0,y:10000},clockwise:true};
 for(const clockwise of [true,false]){
  const g={...arcSource,clockwise},s=compile(g,"arc");
  same(s.outer[0],g.start,"arc start");same(s.outer.at(-1),g.end,"arc end");check(!s.closed,"arc closed");
  const err=maxArcChordError(s.outer.map(tuple),[0,0],10000);
  check(err.radial<=5&&err.sagitta<=5,"arc error "+JSON.stringify(err));
  same(s,compile(g),"arc nondeterministic");cases.push({id:"arc-"+clockwise,shape:s});
 }
 const circle=compile({kind:"circle",center:{x:1000,y:2000},radius:10000},"circle");
 const err=maxArcChordError([...circle.outer,circle.outer[0]].map(tuple),[1000,2000],10000);
 check(err.radial<=5&&err.sagitta<=5,"circle tolerance "+JSON.stringify(err));
 cases.push({id:"circle",shape:circle});
 const paths=[
  {id:"quadratic",segment:{kind:"quadratic",control:{x:5000,y:9000},to:{x:10000,y:0}},at:t=>({x:10000*t,y:18000*t*(1-t)})},
  {id:"cubic",segment:{kind:"cubic",control1:{x:0,y:9000},control2:{x:10000,y:9000},to:{x:10000,y:0}},at:t=>({x:10000*(3*t*t-2*t*t*t),y:27000*t*(1-t)})}
 ];
 for(const f of paths){
  const g={kind:"path",start:{x:0,y:0},segments:[f.segment],closed:false},s=compile(g,f.id);
  same(s.outer[0],g.start,f.id+" start");same(s.outer.at(-1),f.segment.to,f.id+" end");
  check(sampleDeviation(s.outer,f.at)<=5,f.id+" sampled error > 5 mm");
  same(s,compile(g),f.id+" nondeterministic");cases.push({id:f.id,shape:s});
 }
 const a={x:0,y:0,width:100,height:100},b={x:100,y:0,width:100,height:100};
 check(boxesTouch(a,b)&&!boxesOverlap(a,b),"contact confused with positive area");
 return cases;
}
