import test from "node:test";
import assert from "node:assert/strict";
import {importCharacterBytes} from "../../../src/domain/character/importer.ts";
import {initialCharacterSession,reduceCharacterSession,previewRest,validateCharacterSession} from "../../../src/domain/character/session.ts";
import {playerSheet} from "../../../src/domain/character/player.ts";
import {deriveCharacter} from "../../../src/domain/character/rules.ts";
import {nativeCharacter,nativeBytes,scope} from "./character-fixtures.mjs";
import {privateMarkers} from "./rule-oracles.mjs";
const record=await importCharacterBytes(nativeBytes(nativeCharacter("caster")));
const init=()=>initialCharacterSession(record,scope),act=(s,a)=>reduceCharacterSession(record,s,a),resource=(s,id)=>s.resources.find(r=>r.id===id);
const typed=e=>e?.name==="PackageError"&&e.diagnostic?.code==="CHARACTER_VALIDATION";
test("C manual operations preserve archive and other session copy",()=>{
 const before=JSON.stringify(record),original=init();let s=act(original,{kind:"hp",current:10,max:40,temp:7});
 s=act(s,{kind:"resource",id:"focus",current:2,max:4});s=act(s,{kind:"resource",id:"slot-1",current:0});s=act(s,{kind:"inventory",id:"flask",quantity:7});
 s=act(s,{kind:"condition",condition:{id:"new",name:"Manual status",visibility:"player"},active:true});s=act(s,{kind:"notes",text:"QA_C_PRIVATE_NOTE_902 changed"});
 assert.equal(s.version,6);assert.deepEqual(s.hp,{max:40,current:10,temp:7});assert.equal(resource(s,"focus").max,4);assert.equal(resource(s,"focus").current,2);assert.equal(resource(s,"slot-1").max,4);assert.equal(resource(s,"slot-1").current,0);assert.equal(s.inventory.flask,7);
 assert.equal(deriveCharacter(record.source,s).weightLb.value,5.5);assert.ok(s.conditions.some(c=>c.id==="new"));
 assert.deepEqual(original,init());assert.deepEqual(initialCharacterSession(record,{...scope,sessionId:"qa-other"}).hp,original.hp);
 assert.equal(JSON.stringify(record),before);
});
test("C explicit rest preview/commit, no auto-adjudication",()=>{
 let s=init();s=act(s,{kind:"resource",id:"slot-1",current:0});const old=JSON.stringify(s);
 const short=previewRest(record,s,"short");assert.equal(JSON.stringify(s),old);assert.equal(resource(short.next,"focus").current,3);assert.equal(resource(short.next,"daily").current,0);assert.equal(resource(short.next,"slot-1").current,0);assert.deepEqual(short.next.hp,s.hp);assert.ok(short.warnings.length);assert.ok(short.changes.length);
 const shortCommitted=act(s,{kind:"rest",rest:"short",confirmed:true});assert.deepEqual(shortCommitted,short.next);
 const long=previewRest(record,shortCommitted,"long");assert.deepEqual(long.next.hp,{max:35,current:35,temp:0});assert.equal(resource(long.next,"daily").current,2);assert.equal(resource(long.next,"slot-1").current,4);assert.equal(resource(long.next,"secret-resource").current,1);assert.deepEqual(long.next.conditions,shortCommitted.conditions);
 assert.deepEqual(act(shortCommitted,{kind:"rest",rest:"long",confirmed:true}),long.next);
 const zero=act(s,{kind:"hp",current:0,max:35,temp:0});assert.throws(()=>previewRest(record,zero,"long"),typed);
});
for(const [id,a] of [
 ["hp-overflow",{kind:"hp",current:36,max:35,temp:0}],["hp-negative",{kind:"hp",current:-1,max:35,temp:0}],
 ["resource-overflow",{kind:"resource",id:"focus",current:4}],["unknown-resource",{kind:"resource",id:"absent",current:1}],
 ["slot-max",{kind:"resource",id:"slot-1",current:0,max:5}],["inventory-negative",{kind:"inventory",id:"flask",quantity:-1}],
 ["unknown-item",{kind:"inventory",id:"absent",quantity:0}],["condition-id-reuse",{kind:"condition",condition:{id:"manual",name:"Different",visibility:"player"},active:true}],
 ["unconfirmed-rest",{kind:"rest",rest:"long",confirmed:false}],["active-notes",{kind:"notes",text:"<script>alert(1)</script>"}],["unknown-action",{kind:"roll"}]
])test("C session rejects "+id,()=>{const s=init(),old=JSON.stringify(s);assert.throws(()=>act(s,a),typed);assert.equal(JSON.stringify(s),old);});
test("C invalid persisted session metadata, digest, scope and slot capacities fail closed",()=>{
 const original=init();
 for(const mutate of [s=>s.digest="0".repeat(64),s=>s.scope.revision="r2",s=>s.resources[0].visibility="private",s=>s.resources[0].max++,s=>s.resources.pop(),s=>s.inventory.extra=1,s=>s.version=-1]){
  const s=structuredClone(original);mutate(s);assert.throws(()=>validateCharacterSession(record,s,scope),typed);
 }
});
test("C player allowlist excludes private original, notes, identifiers, reasons, linked private attack",async()=>{
 const source=nativeCharacter("caster");source.overrides.ac={value:22,reason:"QA_C_PRIVATE_SOURCE_901"};
 source.attacks.push({id:"secret-linked",name:"QA_C_MACRO_903",ability:"str",proficient:true,bonus:0,itemId:"secret-item",visibility:"player"});
 const r=await importCharacterBytes(nativeBytes(source)),s=initialCharacterSession(r,scope),d=playerSheet(r,s);
 assert.deepEqual(Object.keys(d).sort(),["schemaVersion","name","level","hp","ac","initiative","speed","abilities","saves","skills","resources","conditions","inventory","attacks","spells"].sort());
 assert.equal(d.ac,22);assert.equal(d.inventory.length,1);assert.equal(d.attacks.length,1);assert.equal(d.spells.length,1);assert.equal(d.conditions.length,1);
 assert.ok(d.resources.some(x=>x.name==="Focus"));assert.equal(d.resources.some(x=>x.name.includes("QA_C_")),false);
 for(const m of privateMarkers)assert.ok(!JSON.stringify(d).includes(m),m);
 assert.ok(!JSON.stringify(d).includes("secret-item")&&!JSON.stringify(d).includes(r.digest));
});
