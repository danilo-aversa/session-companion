import {MAP_LIMITS,type Point,type Geometry,type CurveSegment,type CompiledShape} from "./contracts.ts";
import {obj,array,point,bounds,integer,bool,fail,envelope} from "./values.ts";
import {equal,signedArea2,segmentIntersections,containsPoint,containsLine,boxesTouch,consume,type WorkBudget} from "./kernel.ts";
const MAX_RING=4096,FLATNESS=3,TAU=2*Math.PI;
const q=(p:Point):Point=>({x:Math.round(p.x),y:Math.round(p.y)});
const lerp=(a:Point,b:Point,t:number):Point=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
function distanceToSegment(p:Point,a:Point,b:Point){const dx=b.x-a.x,dy=b.y-a.y,d=dx*dx+dy*dy,t=d?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/d)):0;return distance(p,lerp(a,b,t));}
function push(out:Point[],p:Point,path:string){const v=q(p);if(Math.abs(v.x)>MAP_LIMITS.coordinate||Math.abs(v.y)>MAP_LIMITS.coordinate)fail(path,"Derived coordinate outside bounds");if(out.length>=MAX_RING)fail(path,"Curve tessellation exceeds vertex cap");if(out.length&&equal(out.at(-1)!,v))fail(path,"Zero-length quantized segment");out.push(v);}
function arc(out:Point[],start:Point,center:Point,end:Point,clockwise:boolean,p:string){const r=distance(start,center),r2=distance(end,center);if(r<10||Math.abs(r-r2)>1||equal(start,end))fail(p,"Arc radius mismatch, too small or degenerate endpoints");const a=Math.atan2(start.y-center.y,start.x-center.x),b=Math.atan2(end.y-center.y,end.x-center.x);let sweep=((b-a)%TAU+TAU)%TAU;if(!clockwise)sweep-=TAU;const step=Math.min(Math.PI/8,2*Math.acos(1-FLATNESS/r)),n=Math.ceil(Math.abs(sweep)/step);if(!n||n>MAX_RING)fail(p,"Arc tessellation cap");for(let i=1;i<=n;i++){const t=a+sweep*i/n;push(out,i===n?end:{x:center.x+r*Math.cos(t),y:center.y+r*Math.sin(t)},p);}}
function bezier(out:Point[],pts:Point[],path:string,depth=0){const a=pts[0]!,b=pts.at(-1)!;if(pts.slice(1,-1).every(p=>distanceToSegment(p,a,b)<=FLATNESS)){push(out,b,path);return;}if(depth>=16)fail(path,"Curve subdivision cap");const left=[a],right=[b];let level=pts;while(level.length>1){level=level.slice(0,-1).map((p,i)=>lerp(p,level[i+1]!,0.5));left.push(level[0]!);right.unshift(level.at(-1)!);}bezier(out,left,path,depth+1);bezier(out,right,path,depth+1);}
function segmentValue(v:unknown,p:string):CurveSegment{const k=(v as {kind?:unknown}|null)?.kind;if(k==="line"){const o=obj(v,["kind","to"],p);return {kind:k,to:point(o.to,p+"/to")};}if(k==="quadratic"){const o=obj(v,["kind","control","to"],p);return {kind:k,control:point(o.control,p+"/control"),to:point(o.to,p+"/to")};}if(k==="cubic"){const o=obj(v,["kind","control1","control2","to"],p);return {kind:k,control1:point(o.control1,p+"/control1"),control2:point(o.control2,p+"/control2"),to:point(o.to,p+"/to")};}if(k==="arc"){const o=obj(v,["kind","center","to","clockwise"],p);return {kind:k,center:point(o.center,p+"/center"),to:point(o.to,p+"/to"),clockwise:bool(o.clockwise,p+"/clockwise")};}return fail(p,"Unknown curve segment");}
export function geometryValue(v:unknown,p:string):Geometry{
 const k=(v as {kind?:unknown}|null)?.kind;
 const ring=(x:unknown,path:string)=>array(x,path,MAP_LIMITS.ring,3).map((v,i)=>point(v,path+"/"+i));
 switch(k){
 case "rectangle":{const o=obj(v,["kind","bounds"],p);return {kind:k,bounds:bounds(o.bounds,p+"/bounds")};}
 case "polygon":{const o=obj(v,["kind","outer","holes"],p);return {kind:k,outer:ring(o.outer,p+"/outer"),holes:array(o.holes,p+"/holes",MAP_LIMITS.holes).map((v,i)=>ring(v,p+"/holes/"+i))};}
 case "circle":{const o=obj(v,["kind","center","radius"],p);return {kind:k,center:point(o.center,p+"/center"),radius:integer(o.radius,p+"/radius",10,MAP_LIMITS.coordinate)};}
 case "arc":{const o=obj(v,["kind","start","center","end","clockwise"],p);return {kind:k,start:point(o.start,p+"/start"),center:point(o.center,p+"/center"),end:point(o.end,p+"/end"),clockwise:bool(o.clockwise,p+"/clockwise")};}
 case "path":{const o=obj(v,["kind","start","segments","closed"],p);return {kind:k,start:point(o.start,p+"/start"),segments:array(o.segments,p+"/segments",MAP_LIMITS.segments,1).map((v,i)=>segmentValue(v,p+"/segments/"+i)),closed:bool(o.closed,p+"/closed")};}
 default:return fail(p,"Unknown geometry primitive");
 }
}
function simple(points:Point[],closed:boolean,p:string,budget:WorkBudget){
 if(points.length<(closed?3:2))fail(p,"Too few points");
 const count=closed?points.length:points.length-1,edges=Array.from({length:count},(_,i)=>{const a=points[i]!,b=points[(i+1)%points.length]!;if(equal(a,b))fail(p,"Zero length edge");return {i,a,b,box:envelope([a,b])};}).sort((a,b)=>a.box.x-b.box.x||a.i-b.i);
 for(let i=0;i<edges.length;i++){const a=edges[i]!;for(let j=i+1;j<edges.length;j++){const b=edges[j]!;consume(budget);if(b.box.x>a.box.x+a.box.width)break;if(!boxesTouch(a.box,b.box))continue;const adjacent=Math.abs(a.i-b.i)===1||closed&&Math.abs(a.i-b.i)===count-1;const hits=segmentIntersections(a.a,a.b,b.a,b.b);if(adjacent){if(hits.length!==1)fail(p,"Adjacent edges overlap or disconnect");}else if(hits.length)fail(p,"Self-intersecting or touching nonadjacent edges");}}
}
function shape(points:Point[],holes:Point[][],closed:boolean,p:string,budget:WorkBudget):CompiledShape{
 simple(points,closed,p,budget);if(closed&&signedArea2(points)<=0)fail(p,"Outer ring must be clockwise in screen coordinates and nondegenerate");
 const s={closed,outer:points,holes,bounds:envelope(points)};
 const outerOnly={...s,holes:[]};
 for(let i=0;i<holes.length;i++){const h=holes[i]!;simple(h,true,p+"/holes/"+i,budget);if(signedArea2(h)>=0)fail(p,"Hole must have opposite orientation");for(let j=0;j<h.length;j++){const a=h[j]!,b=h[(j+1)%h.length]!;consume(budget,points.length);if(!containsLine(outerOnly,a,b))fail(p,"Hole outside outer ring");for(let k=0;k<points.length;k++){consume(budget);if(segmentIntersections(a,b,points[k]!,points[(k+1)%points.length]!).length)fail(p,"Hole touches outer boundary");}}
  for(let j=0;j<i;j++){const other=holes[j]!,otherShape={closed:true,outer:[...other].reverse(),holes:[],bounds:envelope(other)},holeShape={closed:true,outer:[...h].reverse(),holes:[],bounds:envelope(h)};if(containsPoint(otherShape,h[0]!)||containsPoint(holeShape,other[0]!))fail(p,"Nested or overlapping holes");for(let a=0;a<h.length;a++)for(let b=0;b<other.length;b++){consume(budget);if(segmentIntersections(h[a]!,h[(a+1)%h.length]!,other[b]!,other[(b+1)%other.length]!).length)fail(p,"Intersecting holes");}}
 }
 return s;
}
export function compileGeometry(g:Geometry,p:string,budget:WorkBudget):CompiledShape{
 const out:Point[]=[];let holes:Point[][]=[],closed=true;
 switch(g.kind){
 case "rectangle":{const {x,y,width:w,height:h}=g.bounds;out.push({x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h});break;}
 case "polygon":out.push(...g.outer);holes=g.holes;break;
 case "circle":{const r=g.radius,n=Math.max(16,Math.ceil(TAU/Math.min(Math.PI/8,2*Math.acos(1-FLATNESS/r))));if(n>MAX_RING)fail(p,"Circle tessellation cap");for(let i=0;i<n;i++){const t=i*TAU/n;push(out,{x:g.center.x+r*Math.cos(t),y:g.center.y+r*Math.sin(t)},p);}break;}
 case "arc":closed=false;out.push(g.start);arc(out,g.start,g.center,g.end,g.clockwise,p);break;
 case "path":{closed=g.closed;out.push(g.start);let prev=g.start;for(const s of g.segments){if(s.kind==="line")push(out,s.to,p);else if(s.kind==="arc")arc(out,prev,s.center,s.to,s.clockwise,p);else bezier(out,s.kind==="quadratic"?[prev,s.control,s.to]:[prev,s.control1,s.control2,s.to],p);prev=s.to;}if(closed){if(!equal(out[0]!,out.at(-1)!))fail(p,"Closed path must return to its explicit start");out.pop();}else if(equal(out[0]!,out.at(-1)!))fail(p,"Open path cannot close on itself");break;}
 }
 return shape(out,holes,closed,p,budget);
}
export function authoredPoints(g:Geometry):number{switch(g.kind){case "rectangle":return 4;case "polygon":return g.outer.length+g.holes.reduce((n,h)=>n+h.length,0);case "circle":return 1;case "arc":return 3;case "path":return 1+g.segments.reduce((n,s)=>n+(s.kind==="cubic"?3:s.kind==="line"?1:2),0);}}
export const derivedPoints=(g:CompiledShape)=>g.outer.length+g.holes.reduce((n,h)=>n+h.length,0);
