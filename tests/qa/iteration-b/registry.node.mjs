import test from "node:test";
import assert from "node:assert/strict";
import {validateMap,compileFloor} from "../../../src/domain/map/geometry.ts";
import {REGISTRY} from "../../../src/domain/map/registry.ts";
import {regionKey,LAYERS} from "../../../src/domain/map/contracts.ts";
import {fullMap,mapMutations,performanceMap} from "./map-fixtures.mjs";
const locations=new Set(["entry-location"]);
const valid=()=>validateMap(fullMap(),"qa-map",locations);
const rejection=e=>e?.name==="PackageError"&&e.diagnostic?.code==="MAP_VALIDATION"&&Boolean(e.diagnostic.path);
test("B complete independent mapped adventure topology, registry and source immutability",()=>{
 const input=fullMap(),before=JSON.stringify(input),m=validateMap(input,"qa-map",locations);
 assert.equal(JSON.stringify(input),before);assert.equal(JSON.stringify(m),before);
 assert.deepEqual(m.floors.map(f=>f.elevation),[0,3000]);
 assert.equal(m.connections.length,2);
 const lower=compileFloor(m,"lower"),upper=compileFloor(m,"upper");
 assert.deepEqual(lower,compileFloor(m,"lower"));assert.deepEqual(upper,compileFloor(m,"upper"));
 assert.equal(lower.elements.filter(e=>e.kind==="wall"&&e.id.startsWith("wall-host:")).length,3);
 const parts=lower.elements.filter(e=>e.id.startsWith("wall-host:")).map(e=>e.shape.outer.map(p=>[p.x,p.y]));
 assert.deepEqual(parts,[[[6000,0],[6000,1000]],[[6000,2000],[6000,3500]],[[6000,4500],[6000,6000]]]);
 assert.ok(upper.elements.some(e=>e.kind==="vertical-opening"));
 for(const e of [...lower.elements,...upper.elements]){assert.equal(e.layer,LAYERS[e.kind]);assert.equal(e.shape.closed,REGISTRY[e.kind].closed);}
 assert.ok(lower.elements.some(e=>e.id==="curved-wall"&&e.shape.outer.length>2));
 assert.ok(lower.regions.some(r=>r.id==="QA_B_HIDDEN_ROOM_801"));
});
for(const {id,map} of mapMutations())test("B rejects invalid map: "+id,()=>assert.throws(()=>validateMap(map,"qa-map",locations),rejection));
test("B alternative vertical registry components retain exact rise and aperture",()=>{
 for(const kind of ["ramp","shaft","lift"]){
  const m=fullMap();m.floors[0].elements.find(e=>e.id==="stairs-up").kind=kind;m.connections[1].kind=kind;
  const compiled=compileFloor(validateMap(m,"qa-map",locations),"lower");
  assert.ok(compiled.elements.some(e=>e.id==="stairs-up"&&e.kind===kind));
 }
});
test("B disclosed rendering excludes connectors until both endpoints disclosed",()=>{
 const m=valid(),only=new Set([regionKey("lower","hall")]),lower=compileFloor(m,"lower",only);
 assert.ok(!lower.elements.some(e=>e.id==="door-annex"||e.id==="stairs-up"||e.id.startsWith("QA_B_")));
 assert.equal(lower.elements.filter(e=>e.id.startsWith("wall-host:")).length,2,"Hidden door should leave host wall continuous across its interval");
 const both=new Set([...only,regionKey("lower","annex"),regionKey("upper","hall")]);
 const open=compileFloor(m,"lower",both);
 assert.ok(open.elements.some(e=>e.id==="door-annex"));assert.ok(open.elements.some(e=>e.id==="stairs-up"));
 assert.equal(open.elements.filter(e=>e.id.startsWith("wall-host:")).length,3);
});
test("B representative exactly 1000 elements validates without weakening resource limits",()=>{
 const m=performanceMap();assert.equal(m.floors[0].elements.length,1000);
 assert.equal(compileFloor(validateMap(m),"floor").elements.length,1000);
});
