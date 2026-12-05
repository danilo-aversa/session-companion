import test from "node:test";
import assert from "node:assert/strict";
import {scope,stateMap,stateActions,visibleBounds} from "./map-fixtures.mjs";
import {initialMapState,reduceMapState,validateMapState} from "../../../src/domain/map/state.ts";
import {regionKey,scopeKey} from "../../../src/domain/map/contracts.ts";
const map=stateMap(),init=()=>initialMapState(scope,map);
const rejected=fn=>assert.throws(fn,e=>e?.name==="PackageError"&&e.diagnostic?.code==="MAP_VALIDATION"&&Boolean(e.diagnostic.path));
test("B initial state is black and contains no revealed regions",()=>{
 assert.deepEqual(init(),{scope,version:0,selectedFloorId:"lower",revealed:[],blackout:true,projectedFloorId:"lower",camera:null});
});
test("B selection, reveal, send and blackout are independent state changes",()=>{
 const original=init(),state=stateActions.reduce((s,a)=>reduceMapState(s,map,a),original);
 assert.equal(state.version,3);assert.equal(state.blackout,false);assert.deepEqual(state.revealed,[regionKey("lower","hall")]);
 const selected=reduceMapState(state,map,{kind:"select-floor",floorId:"upper"});
 assert.equal(selected.selectedFloorId,"upper");assert.equal(selected.projectedFloorId,"lower");assert.equal(selected.camera,null);
 const upper=reduceMapState(selected,map,{kind:"reveal",floorId:"upper",regionId:"hall"});
 assert.equal(upper.revealed.length,2);
 const hidden=reduceMapState(upper,map,{kind:"hide",floorId:"lower",regionId:"hall"});
 assert.deepEqual(hidden.revealed,[regionKey("upper","hall")]);
 const send=reduceMapState(hidden,map,{kind:"send",floorId:"upper",camera:{bounds:visibleBounds}});
 assert.equal(send.projectedFloorId,"upper");assert.deepEqual(send.camera,{bounds:visibleBounds});
 assert.deepEqual(original,init(),"Source state mutated");
 const reset=reduceMapState(send,map,{kind:"reset"});
 assert.deepEqual(reset.revealed,[]);assert.equal(reset.blackout,true);assert.equal(reset.camera,null);
});
test("B scope collision resistance and invalid persisted state fail closed",()=>{
 const s=init();
 for(const k of ["id","revision","mapId","sessionId"]){
  const different={...scope,[k]:"other"};assert.notEqual(scopeKey(scope),scopeKey(different));
  rejected(()=>validateMapState(s,different,map));
 }
 assert.notEqual(regionKey("lower","hall"),regionKey("upper","hall"));
 for(const bad of [{...s,extra:true},{...s,version:-1},{...s,version:NaN},{...s,selectedFloorId:"absent"},{...s,projectedFloorId:"absent"},{...s,revealed:["hall"]},{...s,revealed:[regionKey("lower","hall"),regionKey("lower","hall")]},{...s,blackout:0},{...s,camera:{bounds:{x:29000,y:19000,width:1000,height:1000}}}])rejected(()=>validateMapState(bad,scope,map));
});
test("B hostile actions fail closed without modifying source",()=>{
 const s=init(),before=JSON.stringify(s);
 for(const a of [{kind:"select-floor",floorId:"missing"},{kind:"reveal",floorId:"upper",regionId:"missing"},{kind:"reveal",floorId:"lower",regionId:"hall",private:true},{kind:"blackout",value:"false"},{kind:"send",floorId:"lower",camera:{bounds:{x:30000,y:20000,width:100,height:100}}},{kind:"send",floorId:"lower",camera:{bounds:{x:0.5,y:0,width:100,height:100}}},{kind:"reset",value:true},{kind:"execute"}])rejected(()=>reduceMapState(s,map,a));
 assert.equal(JSON.stringify(s),before);
});
