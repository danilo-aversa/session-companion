import test from "node:test";
import assert from "node:assert/strict";
import {validateMap} from "../../../src/domain/map/geometry.ts";
import {projectMap,validateProjectionDTO} from "../../../src/domain/map/projection.ts";
import {initialMapState,reduceMapState} from "../../../src/domain/map/state.ts";
import {scope,fullMap,visibleBounds,stateActions} from "./map-fixtures.mjs";
import {privacyMarkers} from "./geometry-fixtures.mjs";
import {assertNoPrivateFields} from "./geometry-oracle.mjs";
const map=validateMap(fullMap(),"qa-map",new Set(["entry-location"]));
const act=(s,a)=>reduceMapState(s,map,a);
const init=()=>initialMapState(scope,map);
const black=d=>{assert.equal(d.blackout,true);assert.equal(d.bounds,null);assert.deepEqual(d.shapes,[]);assert.equal(d.gridMm,1000);};
test("B projection contains disclosed shapes only, no source metadata or unrevealed extent",()=>{
 black(projectMap(map,init()));
 const s=stateActions.reduce(act,init()),d=projectMap(map,s);
 assert.equal(d.blackout,false);assert.deepEqual(d.bounds,visibleBounds);
 assert.deepEqual(Object.keys(d).sort(),["blackout","bounds","gridMm","schemaVersion","shapes","version"]);
 for(const shape of d.shapes){
  assert.deepEqual(Object.keys(shape).sort(),["kind","layer","material","shape",...(shape.outline===false?["outline"]:[]),...(shape.variant?["variant"]:[])].sort());
  if(shape.outline===false)assert.equal(shape.kind,"room");
  assert.ok(shape.shape.outer.every(p=>p.x>=0&&p.x<=6000&&p.y>=0&&p.y<=6000));
 }
 assertNoPrivateFields(d,privacyMarkers);
 assert.ok(!d.shapes.some(x=>x.kind==="door"||x.kind==="stairs"));
 assert.deepEqual(validateProjectionDTO(d),d);
 const next=act(s,{kind:"select-floor",floorId:"upper"}),preview=projectMap(map,next);
 assert.deepEqual({...preview,version:d.version},d,"Local floor switch changed projection");
 const hidden=act(next,{kind:"hide",floorId:"lower",regionId:"hall"});black(projectMap(map,hidden));
});
test("B explicit publication and camera clamp do not disclose hidden geometry",()=>{
 let s=stateActions.reduce(act,init());
 s=act(s,{kind:"send",floorId:"lower",camera:{bounds:map.floors[0].bounds}});
 assert.deepEqual(projectMap(map,s).bounds,visibleBounds);
 s=act(s,{kind:"send",floorId:"lower",camera:{bounds:{x:18000,y:12000,width:5000,height:5000}}});black(projectMap(map,s));
 s=act(s,{kind:"reveal",floorId:"upper",regionId:"hall"});
 s=act(s,{kind:"send",floorId:"upper",camera:null});
 const upper=projectMap(map,s);assert.equal(upper.blackout,false);assert.deepEqual(upper.bounds,visibleBounds);assertNoPrivateFields(upper,privacyMarkers);
 black(projectMap(map,act(s,{kind:"reset"})));
});
