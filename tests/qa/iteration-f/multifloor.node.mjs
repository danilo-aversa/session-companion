import test from "node:test";
import assert from "node:assert/strict";
import {validatePackageArchive} from "../../../src/domain/adventure/package.ts";
import {publicContent} from "../../../src/domain/adventure/reader.ts";
import {initialMapState,reduceMapState} from "../../../src/domain/map/state.ts";
import {projectMap} from "../../../src/domain/map/projection.ts";
import {normalizedContext,initialToolSession,validateCommand,transition,disclosureView} from "../../../src/domain/session-tools/engine.ts";
import {importCharacterBytes} from "../../../src/domain/character/importer.ts";
import {initialCharacterSession,reduceCharacterSession} from "../../../src/domain/character/session.ts";
import {playerSheet} from "../../../src/domain/character/player.ts";
import {nativeCharacter} from "../iteration-c/character-fixtures.mjs";
import {towerBytes,towerSource,archive,hash,key,privateMarkers} from "./multifloor-fixture.mjs";
const json=x=>Buffer.from(JSON.stringify(x,null,2)+"\n");
const noLeak=x=>{const s=JSON.stringify(x);for(const marker of privateMarkers)assert.ok(!s.includes(marker),"private marker leaked");};
test("G1 practical v3 tower: two floors, irregular geometry, stair disclosure, character and manual signal",async()=>{
 const bytes=towerBytes(),p=await validatePackageArchive(bytes),a=p.adventure,m=a.maps[0],scope={...key,mapId:m.id,sessionId:"local"};
 assert.equal(p.digest,hash(bytes));assert.equal(m.floors.length,2);assert.equal(m.connections.length,2);assert.equal(m.floors.flatMap(f=>f.elements).length,15);
 assert.ok(a.chapters.find(c=>c.id==="repair").sections.some(s=>s.id==="loft"));noLeak(publicContent(a));
 let state=initialMapState(scope,m);assert.equal(projectMap(m,state).blackout,true);
 const act=x=>{state=reduceMapState(state,m,x);return projectMap(m,state);};
 act({kind:"reveal",floorId:"ground",regionId:"pump"});act({kind:"send",floorId:"ground",camera:null});let lower=act({kind:"blackout",value:false});
 assert.ok(!lower.blackout&&!lower.shapes.some(x=>x.kind==="stairs"||x.kind==="door"));noLeak(lower);
 let changed=act({kind:"select-floor",floorId:"loft"});assert.deepEqual(changed.shapes,lower.shapes);
 changed=act({kind:"reveal",floorId:"loft",regionId:"signal-room"});assert.ok(changed.shapes.some(x=>x.kind==="stairs"),"Both endpoints disclosed, stair visible on previously sent floor");assert.deepEqual(changed.bounds,lower.bounds);
 const upper=act({kind:"send",floorId:"loft",camera:null});assert.equal(upper.bounds.width,8500);assert.ok(upper.shapes.some(x=>x.kind==="room"&&x.shape.holes.length===1));assert.ok(upper.shapes.some(x=>x.kind==="vertical-opening"));assert.ok(upper.shapes.some(x=>x.kind==="wall"&&x.shape.outer.length===3));noLeak(upper);
 assert.equal(act({kind:"hide",floorId:"loft",regionId:"signal-room"}).blackout,true);
 const context=normalizedContext({adventure:a,sourceDigest:p.digest,sessionId:"local"});let tools=initialToolSession(context),undo=null;
 const run=action=>{const command=validateCommand({schemaVersion:1,requestId:crypto.randomUUID(),expectedVersion:tools.version,action},a),r=transition(context,tools,command,undo,1700000000000);if(r.kind==="applied"){tools=r.state;undo=r.undo;}return r;};
 const trigger=actionId=>run({kind:"trigger",actionId,override:false});
 assert.equal(trigger("signal").kind,"condition-failed");assert.equal(tools.values["signal-sent"],false);
 for(const id of ["prime","prime","unlock","bypass","restore","signal"])assert.equal(trigger(id).kind,"applied");
 assert.equal(tools.values["signal-sent"],true);assert.deepEqual(disclosureView(a,tools),{handouts:[],clocks:[]});assert.deepEqual(tools.history.at(-1).requests,["evacuation"]);
 assert.equal(run({kind:"handout-publish",handoutId:"evacuation",assetIds:[]}).kind,"applied");assert.equal(disclosureView(a,tools).handouts.length,1);noLeak(disclosureView(a,tools));
 const record=await importCharacterBytes(json(nativeCharacter("caster"))),characterScope={id:record.source.id,revision:record.source.revision,sessionId:scope.sessionId},hp=initialCharacterSession(record,characterScope);
 const newHP=reduceCharacterSession(record,hp,{kind:"hp",current:22,max:35,temp:4});assert.equal(playerSheet(record,newHP).hp.current,22);assert.equal(hp.hp.current,23);noLeak(playerSheet(record,newHP));
});
for(const [name,mutate] of [
 ["missing upper aperture",m=>{m.floors[1].elements=m.floors[1].elements.filter(e=>e.id!=="loft-aperture");}],
 ["hole is not walkable furniture",m=>{m.floors[1].elements.find(e=>e.id==="signal-bench").geometry={kind:"rectangle",bounds:{x:1200,y:3700,width:900,height:900}};}],
 ["unregistered technical pipe",m=>{m.floors[1].elements.find(e=>e.id==="loft-wall").kind="pipe";}]
])test("G1 practical invalid geometry "+name,async()=>{
 const files=towerSource(),map=JSON.parse(files.get("maps/tideworks.json"));mutate(map);files.set("maps/tideworks.json",json(map));await assert.rejects(validatePackageArchive(archive(files)),e=>e?.name==="PackageError"&&!!e.diagnostic?.path);
});
