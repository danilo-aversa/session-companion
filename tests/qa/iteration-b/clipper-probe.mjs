// Dependency-specific independent probe; imported only on a candidate with
// the pinned package installed. Browser runner can call the same pure function.
import * as C from "clipper2-ts";
import {booleanCases,polygons} from "./geometry-fixtures.mjs";
import {area2,rect} from "./geometry-oracle.mjs";
const abs=n=>n<0n?-n:n;
const point=([x,y])=>({x,y});
const ring=p=>p.map(point);
const asRing=p=>p.map(q=>[q.x,q.y]);
const asRect=r=>ring(rect(r.x,r.y,r.w,r.h));
const area=paths=>abs(paths.reduce((s,p)=>s+area2(asRing(p)),0n));
function check(v,m){if(!v)throw Error(m);}
function integerOutput(paths,id){
 for(const path of paths){
  check(path.length>=3,id+" degenerate output");
  for(const p of path)check(Number.isSafeInteger(p.x)&&Number.isSafeInteger(p.y),id+" noninteger output");
 }
}
export function independentClipperProbe(){
 const cases=[],rule=C.FillRule.NonZero;
 for(const f of booleanCases){
  const a=asRect(f.a),b=asRect(f.b),original=JSON.stringify([a,b]);
  const operations=[()=>C.union([a,b],rule),()=>C.intersect([a],[b],rule),()=>C.difference([a],[b],rule),()=>C.xor([a],[b],rule)];
  const output=operations.map(run=>run());
  output.forEach((v,i)=>{integerOutput(v,f.id);check(area(v)===f.expected[i],f.id+" operation "+i+" expected "+f.expected[i]+" got "+area(v));check(JSON.stringify(v)===JSON.stringify(operations[i]()),f.id+" nondeterministic serialization");});
  check(JSON.stringify([a,b])===original,f.id+" input mutated");
  cases.push({id:f.id,area2:output.map(v=>String(area(v))),output});
 }
 const h=polygons.hole,holed=[ring(h.outer),...h.holes.map(ring)];
 const clean=C.union(holed,rule);
 check(area(clean)===h.area2,"hole lost or filled");
 integerOutput(clean,"hole");
 const l=polygons.concave,concave=C.union([ring(l.outer)],rule);
 check(area(concave)===l.area2,"concave area altered");
 const base=ring(rect(0,0,1000,1000));
 const offset=(d)=>C.inflatePaths([base],d,C.JoinType.Miter,C.EndType.Polygon);
 for(const [d,expected] of [[100,2880000n],[-100,1280000n],[-500,0n]]){
  const result=offset(d);integerOutput(result,"offset "+d);check(area(result)===expected,"offset "+d+" incorrect area "+area(result));
  cases.push({id:"offset-"+d,area2:String(area(result)),output:result});
 }
 cases.push({id:"hole",area2:String(area(clean)),output:clean},{id:"concave",area2:String(area(concave)),output:concave});
 return cases;
}
