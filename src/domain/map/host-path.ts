/** Directed canonical host measurement in integer-millimetre tessellation.
 * A curved station may resolve only to an exact lattice point or a vertex whose
 * cumulative length rounds to the explicitly requested millimetre. */
import type {CompiledShape,Point,Geometry} from "./contracts.ts";
import {equal,consume,type WorkBudget} from "./kernel.ts";
import {fail} from "./values.ts";
type Station={point:Point;distance:number;index:number};
export function measureHostPath(shape:CompiledShape,path:string,budget:WorkBudget){
 if(shape.closed||shape.outer.length<2)fail(path,"Host must be an open directed path");
 const points=shape.outer,stations:number[]=[0];
 for(let i=1;i<points.length;i++){consume(budget);const a=points[i-1]!,b=points[i]!,len=Math.hypot(b.x-a.x,b.y-a.y);if(len<=0)fail(path,"Degenerate host segment");stations.push(stations[i-1]!+len);}
 const length=stations.at(-1)!,straight=points.length===2,limit=straight?Math.floor(length):Math.round(length);
 const first:Station={point:points[0]!,distance:0,index:0},last:Station={point:points.at(-1)!,distance:length,index:points.length-1};
 function at(mm:number):Station{
  if(!Number.isSafeInteger(mm)||mm<0||mm>limit)fail(path,"Host station outside measured span 0.."+limit);
  if(mm===0)return first;
  if(straight){const a=points[0]!,b=points[1]!;return {point:{x:Math.round(a.x+(b.x-a.x)*mm/length),y:Math.round(a.y+(b.y-a.y)*mm/length)},distance:mm,index:mm===length?1:0};}
  let lo=0,hi=stations.length-1;while(lo+1<hi){consume(budget);const mid=(lo+hi)>>1;if(stations[mid]!<=mm)lo=mid;else hi=mid;}
  const matches=[lo,hi].filter(i=>Math.round(stations[i]!)===mm);if(matches.length>1)fail(path,"Ambiguous rounded host station "+mm);if(matches.length===1){const i=matches[0]!;return {point:points[i]!,distance:stations[i]!,index:i};}
  const a=points[lo]!,b=points[hi]!,dx=b.x-a.x,dy=b.y-a.y,t=(mm-stations[lo]!)/(stations[hi]!-stations[lo]!),q={x:Math.round(a.x+t*dx),y:Math.round(a.y+t*dy)};
  if(dx*(q.y-a.y)!==dy*(q.x-a.x)||Math.abs(stations[lo]!+Math.hypot(q.x-a.x,q.y-a.y)-mm)>.5000001)
   fail(path,"Station "+mm+" cannot be represented exactly on host; adjacent vertex stations "+Math.round(stations[lo]!)+" and "+Math.round(stations[hi]!));
  return {point:q,distance:stations[lo]!+Math.hypot(q.x-a.x,q.y-a.y),index:lo};
 }
 function slice(a:Station,b:Station):Point[]{
  if(b.distance<a.distance)fail(path,"Reversed host interval");
  const out=[a.point];for(let i=a.index+1;i<points.length&&stations[i]!<b.distance;i++){consume(budget);if(!equal(out.at(-1)!,points[i]!))out.push(points[i]!);}
  if(!equal(out.at(-1)!,b.point))out.push(b.point);return out;
 }
 return {lengthMm:length,limit,straight,first,last,at,slice,vertexStations:stations.map(Math.round)};
}
export function hostedGeometry(points:Point[],reverse=false):Geometry{
 const p=reverse?[...points].reverse():points;return {kind:"path",start:p[0]!,segments:p.slice(1).map(to=>({kind:"line",to})),closed:false};
}
export function openingConnectionPoint(points:Point[]):Point{
 if(points.length<2)throw Error("Opening is degenerate");
 if(points.length===2){let [a,b]=points as [Point,Point];if(a.x>b.x||a.x===b.x&&a.y>b.y)[a,b]=[b,a];const dx=b.x-a.x,dy=b.y-a.y;let x=Math.abs(dx),y=Math.abs(dy);while(y){const t=x%y;x=y;y=t;}if(!x)return a;const n=Math.floor(x/2);return {x:a.x+dx/x*n,y:a.y+dy/x*n};}
 // The interior vertex closest to half the measured span is a real shared
 // integer point, not the midpoint of the rigid rendered chord.
 const canonical=points[0]!.x>points.at(-1)!.x||points[0]!.x===points.at(-1)!.x&&points[0]!.y>points.at(-1)!.y?[...points].reverse():points;
 const stations=[0];for(let i=1;i<canonical.length;i++){const a=canonical[i-1]!,b=canonical[i]!;stations.push(stations[i-1]!+Math.hypot(b.x-a.x,b.y-a.y));}
 let best=1;for(let i=2;i<canonical.length-1;i++)if(Math.abs(stations[i]!-stations.at(-1)!/2)<Math.abs(stations[best]!-stations.at(-1)!/2))best=i;
 return canonical[best]!;
}
