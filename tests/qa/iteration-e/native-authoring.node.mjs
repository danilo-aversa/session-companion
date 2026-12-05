import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp, mkdir, writeFile, readFile, rm, symlink, stat} from "node:fs/promises";
import {tmpdir} from "node:os";
import {dirname,join} from "node:path";
import {spawnSync} from "node:child_process";
import {validatePackageArchive} from "../../../src/domain/adventure/package.ts";
import {publicContent,createReaderIndex} from "../../../src/domain/adventure/reader.ts";
import {compileFloor} from "../../../src/domain/map/geometry.ts";
import {projectMap} from "../../../src/domain/map/projection.ts";
import {initialMapState,reduceMapState} from "../../../src/domain/map/state.ts";
import {REGISTRY,MATERIALS} from "../../../src/domain/map/registry.ts";
import {LAYERS,MAP_LIMITS} from "../../../src/domain/map/contracts.ts";
import {archive,sourceEntries,revisedEntries,hash,hashes,originalMap,identity,privateMarker,brief} from "./original-adventure.mjs";
const asJson=(files,path)=>JSON.parse(files.get(path).toString("utf8"));
const change=(files,path,fn)=>{const v=asJson(files,path);fn(v);files.set(path,Buffer.from(JSON.stringify(v)));};
const diagnostic=e=>e?.name==="PackageError"&&!!e.diagnostic?.code&&!!e.diagnostic?.path;
const valid=files=>validatePackageArchive(archive(files));
test("E independent brief -> original source -> actual A/B package, reader, map and disclosure engines",async()=>{
 assert.equal(brief.scenes.reduce((n,[,minutes])=>n+minutes,0),brief.minutes);
 const files=sourceEntries(),raw=archive(files),p=await validatePackageArchive(raw);
 assert.equal(p.digest,hash(raw));assert.deepEqual(Buffer.from(p.bytes),raw);assert.deepEqual(hashes(p.files),hashes(files));
 assert.equal(p.adventure.manifest.id,identity.id);assert.equal(p.adventure.chapters.length,2);
 assert.deepEqual(p.adventure.maps,[originalMap()]);
 const reader=createReaderIndex(p.adventure);assert.ok(reader.search("guarnizione").length>=1);assert.ok(reader.backlinks({type:"clue",id:"service-card"}).length>=1);
 const publicDto=JSON.stringify(publicContent(p.adventure));assert.ok(!publicDto.includes(privateMarker)&&!publicDto.includes("mapId"));
 const map=p.adventure.maps[0],floor=compileFloor(map,"ground");
 assert.equal(floor.regions.length,3);assert.ok(floor.elements.some(e=>e.id==="bench"));assert.ok(floor.elements.some(e=>e.id==="tank-room"));
 const initial=initialMapState({...identity,mapId:map.id,sessionId:"qa-e-session"},map);assert.equal(projectMap(map,initial).blackout,true);
 const revealed=reduceMapState(initial,map,{kind:"reveal",floorId:"ground",regionId:"pump"});
 const open=reduceMapState(revealed,map,{kind:"blackout",value:false});
 const sent=reduceMapState(open,map,{kind:"send",floorId:"ground",camera:null});
 const projection=projectMap(map,sent);
 assert.equal(projection.blackout,false);assert.deepEqual(projection.bounds,{x:0,y:0,width:8000,height:6000});assert.ok(projection.shapes.length>=3);
 assert.ok(!JSON.stringify(projection).includes(privateMarker));assert.ok(!projection.shapes.some(s=>s.kind==="door"),"Door connecting an unrevealed region must remain hidden");
 assert.equal(initial.revealed.length,0);
});
test("E surgical content revision preserves every unrelated source byte and original package",async()=>{
 const original=sourceEntries(),before=hashes(original),base=await valid(original),next=await valid(revisedEntries());
 assert.equal(next.adventure.manifest.revision,"r2");assert.equal(next.adventure.manifest.id,identity.id);assert.notEqual(next.digest,base.digest);
 assert.deepEqual(Object.keys(before).sort(),[...next.files.keys()].sort());
 assert.deepEqual(Object.keys(before).filter(path=>before[path]!==hash(next.files.get(path))).sort(),["chapters/repair.md","manifest.json"]);
 assert.deepEqual(hashes(original),before);assert.deepEqual(hashes(base.files),before);assert.deepEqual(next.adventure.maps,base.adventure.maps);
 assert.ok(createReaderIndex(next.adventure).search("sette minuti").length>0);
});
for(const [name,mutate] of [
 ["path traversal",f=>f.set("../escape",Buffer.from("synthetic"))],
 ["case-fold collision",f=>f.set("CHAPTERS/arrival.md",f.get("chapters/arrival.md"))],
 ["undeclared source",f=>f.set("plan.md",Buffer.from("outside package"))],
 ["active markup",f=>f.set("chapters/repair.md",Buffer.from("# Riparazione {#repair}\n\n<script>void 0</script>"))],
 ["invalid UTF8",f=>f.set("chapters/repair.md",Buffer.from([0xc3,0x28]))],
 ["missing reference",f=>f.delete("entities/service-card.json")],
 ["map dangling reference",f=>change(f,"maps/tideworks.json",m=>m.floors[0].regions[0].locationId="absent")],
 ["unregistered shape",f=>change(f,"maps/tideworks.json",m=>m.floors[0].elements[5].geometry={kind:"svg",markup:"<svg/>"})],
 ["wrong host offset",f=>change(f,"maps/tideworks.json",m=>m.floors[0].elements[4].host.end=3900)],
 ["overlapping regions",f=>change(f,"maps/tideworks.json",m=>m.floors[0].regions[1].geometry.outer[0].x=7000)],
 ["invalid asset",f=>f.set("assets/gauge.png",Buffer.from("not a PNG"))],
 ["schema drift",f=>change(f,"manifest.json",m=>m.brief=brief)]
])test("E native authority rejects "+name,async()=>{const f=sourceEntries();mutate(f);await assert.rejects(valid(f),diagnostic);});
function cli(...args){const result=spawnSync(process.execPath,["scripts/adventure.mjs",...args],{encoding:"utf8",timeout:30000});assert.ok(!result.error,"CLI launch failed");return {status:result.status,data:JSON.parse(result.status===0?result.stdout:result.stderr)};}
test("E actual CLI reproducible pack, validate, no overwrite and no symlink traversal",async()=>{
 const root=await mkdtemp(join(tmpdir(),"sc-qa-e-"));
 try{
  const source=join(root,"source");await mkdir(source);
  const files=sourceEntries();
  for(const [path,data] of files){const dest=join(source,path);await mkdir(dirname(dest),{recursive:true});await writeFile(dest,data);}
  const a=join(root,"a.scadventure"),b=join(root,"b.scadventure");
  const x=cli("pack",source,a),y=cli("pack",source,b);assert.equal(x.status,0,JSON.stringify(x.data));assert.equal(y.status,0,JSON.stringify(y.data));assert.equal(x.data.digest,y.data.digest);assert.deepEqual(await readFile(a),await readFile(b));
  const checked=cli("validate",a);assert.equal(checked.status,0);assert.equal(checked.data.digest,hash(await readFile(a)));
  const p=await validatePackageArchive(await readFile(a));assert.deepEqual(hashes(p.files),hashes(files));
  const overwrite=cli("pack",source,a);assert.notEqual(overwrite.status,0);assert.equal(hash(await readFile(a)),checked.data.digest);
  await symlink(a,join(source,"outside.scadventure"));const forbidden=join(root,"forbidden.scadventure");assert.notEqual(cli("pack",source,forbidden).status,0);await assert.rejects(stat(forbidden),e=>e.code==="ENOENT");
 }finally{await rm(root,{recursive:true,force:true});}
});
test("E documented spatial catalog matches exact runtime and schema limits (not generated-kit acceptance)",()=>{
 const expected={room:["rectangle","polygon","circle","path"],wall:["arc","path"],column:["circle","rectangle","polygon"],door:["path"],window:["path"],stairs:["rectangle","polygon"],ramp:["rectangle","polygon"],bridge:["rectangle","polygon"],lift:["rectangle","polygon"],shaft:["rectangle","polygon","circle"],"vertical-opening":["rectangle","polygon","circle","path"],table:["rectangle","circle","polygon"],crate:["rectangle","polygon"],bed:["rectangle"]};
 assert.deepEqual(Object.keys(REGISTRY).sort(),Object.keys(expected).sort());for(const [kind,shapes] of Object.entries(expected)){assert.deepEqual([...REGISTRY[kind].geometries].sort(),[...shapes].sort());assert.equal(REGISTRY[kind].layer,LAYERS[kind]);assert.equal(REGISTRY[kind].closed,!["wall","door","window"].includes(kind));}
 assert.deepEqual(MATERIALS,["stone","wood","metal","glass","neutral"]);assert.equal(MAP_LIMITS.coordinate,1000000);assert.equal(MAP_LIMITS.floors,16);assert.equal(MAP_LIMITS.elements,4096);assert.equal(MAP_LIMITS.points,65536);
});
