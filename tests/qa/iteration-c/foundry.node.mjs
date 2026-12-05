import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {importCharacterBytes} from "../../../src/domain/character/importer.ts";
import {deriveCharacter} from "../../../src/domain/character/rules.ts";
import {initialCharacterSession} from "../../../src/domain/character/session.ts";
import {playerSheet} from "../../../src/domain/character/player.ts";
import {foundryActor,foundryMutations} from "./foundry-fixtures.mjs";
import {key,scope,nativeBytes} from "./character-fixtures.mjs";
import {privateMarkers} from "./rule-oracles.mjs";
const options={...key,rules:"2024"};
const load=a=>importCharacterBytes(nativeBytes(a),options);
const typed=e=>e?.name==="PackageError"&&Boolean(e.diagnostic?.path);
const dto=r=>playerSheet(r,initialCharacterSession(r,scope));
const sanitized=r=>{const normalized=JSON.stringify(r.source),published=JSON.stringify(dto(r));for(const m of privateMarkers){assert.ok(!normalized.includes(m),m+" normalized");assert.ok(!published.includes(m),m+" player");}assert.ok(!normalized.includes("https://qa.invalid")&&!published.includes("https://qa.invalid"));assert.equal(globalThis.__qaExecuted,undefined);};
for(const kind of ["martial","caster","multiclass"])test("C synthetic Foundry 14.371/dnd5e 6.1.2: "+kind,async()=>{
 const actor=foundryActor(kind),bytes=nativeBytes(actor),r=await load(actor),d=deriveCharacter(r.source);
 assert.equal(r.origin,"foundry");assert.equal(r.digest,createHash("sha256").update(bytes).digest("hex"));assert.deepEqual(JSON.parse(r.original),actor);
 assert.equal(r.source.id,key.id);assert.equal(r.source.revision,key.revision);
 assert.equal(d.level.value,5);assert.equal(d.proficiency.value,3);assert.equal(r.source.name,actor.name);
 assert.deepEqual(r.source.hp,{max:35,current:23,temp:4});assert.equal(r.source.speedFt,30);
 assert.equal(r.source.items[0].id,"QAItem0000000001");assert.equal(r.source.items[0].quantity,3);assert.equal(r.source.items[0].weightLb,0.5);
 assert.equal(r.source.resources.find(x=>x.id==="resource-primary").current,1);
 assert.ok(r.diagnostics.length>0&&r.diagnostics.every(x=>x.severity==="warning"&&x.path));
 assert.deepEqual(d.slots.map(x=>[x.level,x.max,x.current]),kind==="martial"?[]:kind==="caster"?[[1,4,2],[2,3,1],[3,2,2]]:[[1,4,2],[2,3,1]]);
 sanitized(r);
});
test("C explicit Foundry identity/version/rules required",async()=>{
 const a=foundryActor();await assert.rejects(importCharacterBytes(nativeBytes(a)),typed);
 await assert.rejects(importCharacterBytes(nativeBytes(a),{...options,rules:"2014"}),typed);
 a._stats.coreVersion="13.999";await assert.rejects(load(a),typed);
});
const blocking=new Set(["wrong-system","unsupported-version","npc","bad-ability","fractional-level","negative-quantity","duplicate-item-id","hp-overflow"]);
for(const {id,actor} of foundryMutations()){
 if(blocking.has(id))test("C Foundry invalid "+id,async()=>assert.rejects(load(actor),typed));
 else if(id==="nonfinite")test("C Foundry raw nonfinite number",async()=>{
  const raw=JSON.stringify(actor).replace('"str":{"value":null','"str":{"value":1e309');
  assert.match(raw,/1e309/);await assert.rejects(importCharacterBytes(new TextEncoder().encode(raw),options),typed);
 });
 else if(id==="macro-item")test("C Foundry unsupported macro fails closed",async()=>{
  try{const r=await load(actor);sanitized(r);assert.match(r.original,/QA_C_MACRO_903/);}catch(e){assert.ok(typed(e),String(e));}
 });
 else test("C Foundry inert private original "+id,async()=>{
  const r=await load(actor);assert.deepEqual(JSON.parse(r.original),actor);sanitized(r);assert.ok(r.diagnostics.length);
 });
}
test("C #43 noncanonical skill ability never silently produces standard total",async()=>{
 const actor=foundryActor();actor.system.skills.ath.ability="dex";const r=await load(actor),d=deriveCharacter(r.source).skills.ath;
 if(d.value===4){assert.ok(["derived","override","imported"].includes(d.status));}
 else{assert.equal(d.value,null);assert.ok(["missing","unsupported"].includes(d.status));assert.ok(r.diagnostics.some(x=>x.path.includes("skills/ath/ability")));}
 assert.equal(JSON.parse(r.original).system.skills.ath.ability,"dex");
});
test("C #44 unsupported macro-shaped uses never enters normalized or player DTO",async()=>{
 const actor=foundryActor();actor.items.push({_id:"QAMacro000000001",type:"macro",name:"QA_C_MACRO_903",command:"globalThis.__qaExecuted=true",system:{uses:{max:"1",spent:0,recovery:[]}}});
 let record;try{record=await load(actor);}catch(e){assert.ok(typed(e),String(e));return;}
 sanitized(record);assert.match(record.original,/QA_C_MACRO_903/);assert.ok(record.diagnostics.some(x=>x.path.includes("items/2")));
});
