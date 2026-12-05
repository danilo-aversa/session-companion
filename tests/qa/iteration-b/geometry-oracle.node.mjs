import test from "node:test";
import assert from "node:assert/strict";
import {orient,area2,polygonArea2,segmentRelation,rectBooleanArea2,ringBounds,maxArcChordError,canonicalRing,assertNoPrivateFields,rect} from "./geometry-oracle.mjs";
import {booleanCases,segments,polygons,privacyMarkers} from "./geometry-fixtures.mjs";
for(const c of booleanCases)test("Independent rectangle area: "+c.id,()=>{
 const actual=["union","intersection","difference","xor"].map(op=>rectBooleanArea2(c.a,c.b,op));
 assert.deepEqual(actual,c.expected);
 assert.equal(actual[0]+actual[1],2n*BigInt(c.a.w*c.a.h+c.b.w*c.b.h));
 assert.equal(actual[2]+actual[1],2n*BigInt(c.a.w*c.a.h));
});
for(const c of segments)test("Independent exact segment relation: "+c.id,()=>assert.equal(segmentRelation(...c.points),c.expected));
for(const [id,p] of Object.entries(polygons))test("Independent area: "+id,()=>assert.equal(polygonArea2(p),p.area2));
test("screen-y-down orientation and canonical fixture ring",()=>{
 const a=rect(-1000000,-1000000,2000000,2000000);
 assert.equal(area2(a),8000000000000n);assert.equal(orient(a[0],a[1],a[2]),1);
 assert.deepEqual(canonicalRing(a),canonicalRing([...a.slice(2),...a.slice(0,2)].reverse()));
 assert.deepEqual(ringBounds([a]),[-1000000,-1000000,1000000,1000000]);
});
test("analytic circular chord oracle distinguishes coarse and fine tessellation",()=>{
 const radius=10000,points=n=>Array.from({length:n+1},(_,i)=>[Math.round(radius*Math.cos(i*Math.PI/2/n)),Math.round(radius*Math.sin(i*Math.PI/2/n))]);
 const coarse=maxArcChordError(points(2),[0,0],radius),fine=maxArcChordError(points(128),[0,0],radius);
 assert.ok(coarse.sagitta>500);assert.ok(fine.sagitta<1.5);assert.ok(fine.radial<1);
});
test("privacy oracle detects all canaries even in property names",()=>{
 assert.doesNotThrow(()=>assertNoPrivateFields({scene:[{label:"Public hall"}]},privacyMarkers));
 for(const marker of privacyMarkers){
  assert.throws(()=>assertNoPrivateFields({scene:[{label:marker}]},privacyMarkers),/Private marker leaked/);
  assert.throws(()=>assertNoPrivateFields({scene:{[marker]:true}},privacyMarkers),/Private key leaked/);
 }
});
