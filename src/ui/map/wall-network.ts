import type {Point,ProjectionShape} from "../../domain/map/contracts";
import {resolveWallVariant} from "../../domain/map/variants";

type Vec={x:number;y:number};
type Edge={a:Vec;b:Vec;variant:ReturnType<typeof resolveWallVariant>;ts:number[];cuts:[number,number][];opening?:true};
type Arm={u:Vec};
type Node={p:Vec;arms:Arm[]};
const EPS=1e-7;
const add=(a:Vec,b:Vec):Vec=>({x:a.x+b.x,y:a.y+b.y});
const sub=(a:Vec,b:Vec):Vec=>({x:a.x-b.x,y:a.y-b.y});
const mul=(a:Vec,k:number):Vec=>({x:a.x*k,y:a.y*k});
const cross=(a:Vec,b:Vec)=>a.x*b.y-a.y*b.x;
const dot=(a:Vec,b:Vec)=>a.x*b.x+a.y*b.y;
const length=(a:Vec)=>Math.hypot(a.x,a.y);
const normal=(a:Vec):Vec=>({x:-a.y,y:a.x});
const round=(n:number)=>Math.round(n*1e4)/1e4;
const key=(p:Vec)=>round(p.x)+","+round(p.y);
const coord=(p:Vec)=>round(p.x)+" "+round(p.y);
function polygon(points:Vec[]):string{
 let area=0;for(let i=0;i<points.length;i++)area+=cross(points[i]!,points[(i+1)%points.length]!);
 if(Math.abs(area)<EPS)return "";
 return "M"+(area>0?points:[...points].reverse()).map(coord).join("L")+"Z";
}
function segment(a:Vec,b:Vec){return "M"+coord(a)+"L"+coord(b);}
function unit(a:Vec,b:Vec){const d=sub(b,a);return mul(d,1/length(d));}
function pushSplit(e:Edge,t:number){if(t>EPS&&t<1-EPS)e.ts.push(t);}
function split(a:Edge,b:Edge){
 const u=sub(a.b,a.a),v=sub(b.b,b.a),w=sub(b.a,a.a),den=cross(u,v);
 if(Math.abs(den)>EPS){const t=cross(w,v)/den,k=cross(w,u)/den;if(t>=-EPS&&t<=1+EPS&&k>=-EPS&&k<=1+EPS){pushSplit(a,t);pushSplit(b,k);}return;}
 if(Math.abs(cross(w,u))>EPS*Math.max(1,length(u)))return;
 for(const [e,f] of [[a,b],[b,a]] as const){const d=sub(e.b,e.a),n=dot(d,d);for(const q of [f.a,f.b])pushSplit(e,dot(sub(q,e.a),d)/n);}
}
function edgesFrom(items:readonly ProjectionShape[]):Edge[]{
 const source:Edge[]=[];
 for(const item of items)if(item.kind==="wall"){
  const variant=resolveWallVariant(item.variant,item.material);
  for(let i=1;i<item.shape.outer.length;i++){const a=item.shape.outer[i-1]!,b=item.shape.outer[i]!;if(length(sub(b,a))>EPS)source.push({a,b,variant,ts:[0,1],cuts:[]});}
 }
 // Bounded sweep for T/X junctions and collinear duplicates. Dense pathological
 // scenes keep their endpoint joins rather than unbounded quadratic work.
 const openingEdges:Edge[]=items.filter(i=>i.kind==="door"||i.kind==="window").flatMap(i=>i.shape.outer.slice(1).flatMap((b,n)=>{const a=i.shape.outer[n]!;return length(sub(b,a))>EPS?[{a,b,variant:"masonry" as const,ts:[],cuts:[],opening:true as const}]:[]}));
 const candidates=[...source,...openingEdges];
 const extent=(e:Edge,axis:"x"|"y")=>[Math.min(e.a[axis],e.b[axis]),Math.max(e.a[axis],e.b[axis])] as const;
 const density=(axis:"x"|"y")=>{let min=Infinity,max=-Infinity,sum=0;for(const e of candidates){const [lo,hi]=extent(e,axis);min=Math.min(min,lo);max=Math.max(max,hi);sum+=Math.max(1,hi-lo);}return sum/Math.max(1,max-min);};
 const axis=density("x")<=density("y")?"x":"y",other=axis==="x"?"y":"x";
 const edgeKey=(e:Edge)=>[key(e.a),key(e.b)].sort().join("|");
 const sorted=candidates.sort((a,b)=>extent(a,axis)[0]-extent(b,axis)[0]||extent(a,axis)[1]-extent(b,axis)[1]||extent(a,other)[0]-extent(b,other)[0]||extent(a,other)[1]-extent(b,other)[1]||(edgeKey(a)<edgeKey(b)?-1:edgeKey(a)>edgeKey(b)?1:0)||Number(!!a.opening)-Number(!!b.opening)||(a.variant<b.variant?-1:a.variant>b.variant?1:0));
 let checks=0,splitCount=0;
 outer:for(let i=0;i<sorted.length;i++){const a=sorted[i]!;for(let j=i+1;j<sorted.length;j++){const b=sorted[j]!;if(extent(b,axis)[0]>extent(a,axis)[1]+1)break;if(++checks>250000)break outer;
 if(extent(a,other)[1]+1<extent(b,other)[0]||extent(b,other)[1]+1<extent(a,other)[0])continue;
 if(a.opening&&b.opening)continue;
 if(a.opening||b.opening){
  const wall=a.opening?b:a,opening=a.opening?a:b,u=sub(wall.b,wall.a),len=length(u);
  // Only collinear spans, including duplicate walls on a shared boundary.
  // One millimetre allows the compiler's integer endpoint rounding.
  if(Math.abs(cross(sub(opening.a,wall.a),u))/len<=1&&Math.abs(cross(sub(opening.b,wall.a),u))/len<=1){
   const t=dot(sub(opening.a,wall.a),u)/(len*len),k=dot(sub(opening.b,wall.a),u)/(len*len);
   const lo=Math.max(0,Math.min(t,k)),hi=Math.min(1,Math.max(t,k));
   if(hi-lo>EPS&&splitCount<32768){wall.cuts.push([lo,hi]);wall.ts.push(lo,hi);splitCount+=2;}
  }
 }else if(splitCount<32768){const before=a.ts.length+b.ts.length;split(a,b);splitCount+=a.ts.length+b.ts.length-before;}
 }}
 const result=new Map<string,Edge>();
 for(const e of source){const d=sub(e.b,e.a),ts=e.ts.sort((a,b)=>a-b).filter((t,i,arr)=>i===0||t-arr[i-1]!>EPS);
  for(let i=1;i<ts.length;i++){const middle=(ts[i-1]!+ts[i]!)/2;if(e.cuts.some(([lo,hi])=>middle>lo-EPS&&middle<hi+EPS))continue;const a=add(e.a,mul(d,ts[i-1]!)),b=add(e.a,mul(d,ts[i]!));if(length(sub(b,a))<=EPS)continue;
   const ka=key(a),kb=key(b),id=ka<kb?ka+"|"+kb:kb+"|"+ka;const old=result.get(id);
   // Stable precedence on coincident geometry, independent of authoring order.
   if(!old||e.variant<old.variant)result.set(id,{a:ka<kb?a:b,b:ka<kb?b:a,variant:e.variant,ts:[],cuts:[]});
  }}
 return [...result.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([,edge])=>edge);
}
function nodesFrom(edges:readonly Edge[]){
 const nodes=new Map<string,Node>();
 for(const e of edges){const u=unit(e.a,e.b);for(const [p,dir] of [[e.a,u],[e.b,mul(u,-1)]] as const){const k=key(p),n=nodes.get(k)??{p,arms:[]};if(!n.arms.some(a=>dot(a.u,dir)>1-1e-10))n.arms.push({u:dir});nodes.set(k,n);}}
 return nodes;
}
function footprint(edges:readonly Edge[],nodes:ReadonlyMap<string,Node>,width:number,inset:number){
 const paths:string[]=[];const h=width/2;
 for(const e of edges){const u=unit(e.a,e.b),n=mul(normal(u),h),end=Math.min(inset,length(sub(e.b,e.a))/3);
  const a=nodes.get(key(e.a))!.arms.length===1?add(e.a,mul(u,end)):e.a;
  const b=nodes.get(key(e.b))!.arms.length===1?sub(e.b,mul(u,end)):e.b;
  paths.push(polygon([add(a,n),add(b,n),sub(b,n),sub(a,n)]));
 }
 for(const {p,arms} of nodes.values()){if(arms.length<2)continue;
  const sorted=[...arms].sort((a,b)=>Math.atan2(a.u.y,a.u.x)-Math.atan2(b.u.y,b.u.x));
  for(let i=0;i<sorted.length;i++){const a=sorted[i]!.u,b=sorted[(i+1)%sorted.length]!.u,v=mul(normal(a),h),w=mul(normal(b),-h),den=cross(a,b);
   // Bounded miter, bevel for acute angles. No internal strokes.
   const tip=Math.abs(den)>EPS?add(v,mul(a,cross(sub(w,v),b)/den)):null;
   paths.push(polygon([p,add(p,v),...(tip&&length(tip)<=2.4*h?[add(p,tip)]:[]),add(p,w)]));
  }
 }
 return paths.join("");
}
export const WALL_SECTION={widthInGrid:1/3,borderRatio:0.2} as const;
export function wallSection(gridMm:number){return {width:gridMm*WALL_SECTION.widthInGrid,border:gridMm*WALL_SECTION.widthInGrid*WALL_SECTION.borderRatio};}
export interface WallNetwork {outer:string;core:string;details:Record<"brick"|"rock"|"metal"|"fence",string>;}
/** Paint-only derived geometry; identical positive-winding footprints for every variant.
 * Nonzero compound fill joins the entire network before internal motifs are painted.
 * Source shapes and hit/disclosure coordinates are never modified. */
export function buildWallNetwork(items:readonly ProjectionShape[],width:number,border:number,detail:boolean):WallNetwork{
 const edges=edgesFrom(items),nodes=nodesFrom(edges);
 const outer=footprint(edges,nodes,width,0),core=footprint(edges,nodes,width-2*border,border);
 const details={brick:"",rock:"",metal:"",fence:""};let marks=0;
 if(detail)for(const e of edges){if(e.variant==="masonry"||marks>=12000)continue;
  const u=unit(e.a,e.b),n=normal(u),len=length(sub(e.b,e.a)),h=(width-2*border)/2;
  const clearance=(q:Point)=>nodes.get(key(q))!.arms.length>1?width*1.4:border+width*.1;
  const a=clearance(e.a),b=len-clearance(e.b);if(b<=a)continue;
  const at=(x:number,y:number)=>add(e.a,add(mul(u,x),mul(n,y)));
  const line=(x:number,y:number,X:number,Y:number)=>segment(at(x,y),at(X,Y));
  let d="";
  if(e.variant==="rock"){let prev=at(a,0);for(let k=a+width*.5;k<b&&marks<12000;k+=width*.6){const next=at(k,Math.sin(k/width*12)*h*.48);d+=segment(prev,next);prev=next;marks++;}d+=segment(prev,at(b,0));}
  else {if(e.variant!=="brick")d+=line(a,0,b,0);const step=width*(e.variant==="metal"?3:e.variant==="fence"?1.9:1.6);for(let k=a+step*.5;k<b&&marks<12000;k+=step){d+=line(k,-h*.86,k,h*.86);marks++;}}
  details[e.variant]+=d;
 }
 return {outer,core,details};
}
