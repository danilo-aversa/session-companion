import {intersect,union,inflatePaths,FillRule,JoinType,EndType} from "clipper2-ts";
import {Point,Segment,Polygon} from "@flatten-js/core";
import RBush from "rbush";
import {orient2d} from "robust-predicates";
const rect=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const area=p=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a.x*b.y-a.y*b.x;},0))/2;
const check=(v,m)=>{if(!v)throw Error(m);};
export function qualify(){
 const a=rect(0,0,100,100),b=rect(50,0,100,100),c=intersect([a],[b],FillRule.NonZero);
 check(c.reduce((s,p)=>s+area(p),0)===5000,"intersection area");
 check(union([a,b],FillRule.NonZero).reduce((s,p)=>s+area(p),0)===15000,"union area");
 check(intersect([a],[rect(100,0,10,10)],FillRule.NonZero).length===0,"touch-only");
 const offsets=inflatePaths([a],10,JoinType.Miter,EndType.Polygon);check(offsets.reduce((s,p)=>s+area(p),0)===14400,"offset");
 const s=new Segment(new Point(0,0),new Point(100,100)),t=new Segment(new Point(0,100),new Point(100,0));const pts=s.intersect(t);check(pts.length===1&&pts[0].x===50&&pts[0].y===50,"segment");
 const poly=new Polygon(a.map(p=>new Point(p.x,p.y)));check(poly.contains(new Point(50,50))&&!poly.contains(new Point(150,50)),"containment");
 const tree=new RBush();tree.load(Array.from({length:1000},(_,i)=>({minX:i*10,minY:0,maxX:i*10+5,maxY:5,id:i})));check(tree.search({minX:100,minY:0,maxX:105,maxY:5}).length===1,"index");
 check(orient2d(0,0,1,1,2,2)===0&&orient2d(0,0,1,0,0,1)!==0,"orientation");
 const timings=[];for(let i=0;i<5;i++){const start=performance.now();for(let j=0;j<1000;j++)intersect([a],[b],FillRule.NonZero);timings.push(performance.now()-start);}
 return {area:5000,union:15000,offset:14400,segment:[50,50],index:1,timings};
}
