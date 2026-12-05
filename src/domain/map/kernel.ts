/** Narrow kernel adapter. No library objects cross the canonical boundary. */
import {intersect,difference,FillRule} from "clipper2-ts";
import {Point as FPoint,Segment,Polygon} from "@flatten-js/core";
import {MAP_LIMITS,type Point,type CompiledShape,type Bounds} from "./contracts.ts";
import {fail} from "./values.ts";
export interface WorkBudget {remaining:number}
export const newBudget=():WorkBudget=>({remaining:MAP_LIMITS.comparisons});
export function consume(b:WorkBudget,n=1){b.remaining-=n;if(b.remaining<0)fail("geometry","Geometry comparison budget exceeded");}
export const equal=(a:Point,b:Point)=>a.x===b.x&&a.y===b.y;
export function signedArea2(points:Point[]):number{let a=0;for(let i=0;i<points.length;i++){const p=points[i]!,q=points[(i+1)%points.length]!;a+=p.x*q.y-q.x*p.y;}if(!Number.isSafeInteger(a))fail("geometry","Area arithmetic outside exact integer range");return a;}
const fp=(p:Point)=>new FPoint(p.x,p.y);
const segment=(a:Point,b:Point)=>new Segment(fp(a),fp(b));
export function segmentIntersections(a:Point,b:Point,c:Point,d:Point):Point[]{return segment(a,b).intersect(segment(c,d)).map(p=>({x:p.x,y:p.y}));}
export function pointOnSegment(p:Point,a:Point,b:Point):boolean{return segment(a,b).contains(fp(p));}
const polygons=new WeakMap<CompiledShape,Polygon>();
export function polygonOf(s:CompiledShape):Polygon{const old=polygons.get(s);if(old)return old;const p=new Polygon(s.outer.map(fp));for(const hole of s.holes)p.addFace(hole.map(fp));polygons.set(s,p);return p;}
export function containsPoint(s:CompiledShape,p:Point):boolean{return s.closed&&polygonOf(s).contains(fp(p));}
export function containsLine(s:CompiledShape,a:Point,b:Point):boolean{return s.closed&&polygonOf(s).contains(segment(a,b));}
const rings=(s:CompiledShape)=>[s.outer,...s.holes];
export function filledArea2(s:CompiledShape):number{return signedArea2(s.outer)+s.holes.reduce((n,h)=>n+signedArea2(h),0);}
function checkedResult(paths:Point[][]):Point[][]{let n=0;for(const p of paths){n+=p.length;if(n>MAP_LIMITS.derived||p.some(x=>!Number.isSafeInteger(x.x)||!Number.isSafeInteger(x.y)||Math.abs(x.x)>MAP_LIMITS.coordinate||Math.abs(x.y)>MAP_LIMITS.coordinate))fail("geometry","Kernel result outside bounded integer domain");}return paths;}
function areaOf(paths:Point[][]):number{return Math.abs(checkedResult(paths).reduce((n,p)=>n+signedArea2(p),0));}
export function overlapArea2(a:CompiledShape,b:CompiledShape,budget:WorkBudget):number{consume(budget,a.outer.length+b.outer.length+a.holes.reduce((n,h)=>n+h.length,0)+b.holes.reduce((n,h)=>n+h.length,0));return areaOf(intersect(rings(a),rings(b),FillRule.NonZero));}
export function outsideArea2(a:CompiledShape,b:CompiledShape,budget:WorkBudget):number{consume(budget,a.outer.length+b.outer.length+a.holes.reduce((n,h)=>n+h.length,0)+b.holes.reduce((n,h)=>n+h.length,0));return areaOf(difference(rings(a),rings(b),FillRule.NonZero));}
export function boxesTouch(a:Bounds,b:Bounds):boolean{return a.x<=b.x+b.width&&b.x<=a.x+a.width&&a.y<=b.y+b.height&&b.y<=a.y+a.height;}
export function boxesOverlap(a:Bounds,b:Bounds):boolean{return a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height;}
