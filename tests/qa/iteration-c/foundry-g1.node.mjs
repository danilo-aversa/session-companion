import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {importCharacterBytes,nativeBytes,originalBytes,groupCharacterDiagnostics} from "../../../src/domain/character/importer.ts";
import {deriveCharacter} from "../../../src/domain/character/rules.ts";
import {initialCharacterSession,reduceCharacterSession,validateCharacterSession} from "../../../src/domain/character/session.ts";
import {playerSheet} from "../../../src/domain/character/player.ts";
import {makeCharacterBackup,parseCharacterBackup} from "../../../src/data/character-store.ts";
import {actorBytes,incompleteActor,options,identity,corrections,markers} from "./foundry-g1-fixture.mjs";
const hash=b=>createHash("sha256").update(b).digest("hex");
function privateFree(value){const s=JSON.stringify(value);for(const marker of markers)assert.ok(!s.includes(marker),"private marker in public DTO");for(const token of ["@prof","@abilities","@flags","original","diagnostics","overrides","effects","activities"])assert.ok(!s.includes(token),"unexpected private/source field "+token);}
const scope={...identity,sessionId:"qa-g1"};
test("G1 Foundry preserves incomplete stored actor without inventing HP or movement, resolves explicit numeric armor and pools",async()=>{
 const raw=actorBytes(),r=await importCharacterBytes(raw,options),d=deriveCharacter(r.source),state=initialCharacterSession(r,scope);
 assert.equal(r.origin,"foundry");assert.equal(r.digest,hash(raw));assert.deepEqual(Buffer.from(originalBytes(r)),Buffer.from(raw));
 assert.deepEqual(r.source.hp,{max:null,current:23,temp:4});assert.deepEqual(state.hp,r.source.hp);assert.equal(d.hpMax.value,null);assert.equal(d.speed.value,null);assert.equal(d.initiative.value,null);
 // Explicit heavy armor, trained shield and zero numerical bonuses: deterministic base 20, no effect evaluation.
 assert.equal(r.source.armor.kind,"heavy");assert.equal(r.source.armor.base,18);assert.equal(r.source.armor.shield,2);assert.equal(d.ac.value,20);
 assert.ok(r.source.resources.some(x=>x.id==="uses-qa-g1-numeric"&&x.max===3&&x.current===2&&x.reset==="short"));
 assert.ok(!r.source.resources.some(x=>x.id==="uses-qa-g1-formula"));assert.ok(r.diagnostics.some(x=>x.path.includes("uses/max")&&/formula/i.test(x.message)));assert.ok(r.diagnostics.some(x=>x.path.includes("effects")&&/not interpreted|not executed/i.test(x.message)));
 assert.ok(r.diagnostics.some(x=>x.path.includes("hp/max")));assert.ok(r.diagnostics.some(x=>x.path.includes("movement")));
 privateFree(playerSheet(r,state));assert.equal(playerSheet(r,state).hp.max,null);
});
test("G1 untrained/unknown shield does not create unsupported AC",async()=>{
 const r=await importCharacterBytes(actorBytes(incompleteActor({numericBonus:false,trainedShield:false})),options);
 assert.equal(r.source.armor.shield,null);assert.equal(deriveCharacter(r.source).ac.value,null);privateFree(playerSheet(r,initialCharacterSession(r,scope)));
});
test("G1 explicit reviewed native revision, session HP mutation, backup/reopen and original preservation",async()=>{
 const bytes=actorBytes(),r=await importCharacterBytes(bytes,options);
 const corrected={...r.source,revision:"r2",overrides:{...r.source.overrides,...corrections},resources:[...r.source.resources,{id:"reviewed-formula-pool",name:"QA reviewed private pool",kind:"custom",max:4,current:3,reset:"long",visibility:"private"}]};
 const native=await importCharacterBytes(nativeBytes(corrected)),s={...identity,revision:"r2",sessionId:scope.sessionId},d=deriveCharacter(native.source);
 assert.equal(native.origin,"native");assert.equal(d.hpMax.value,41);assert.equal(d.ac.value,20);assert.equal(d.initiative.value,2);assert.equal(d.speed.value,30);
 const initial=initialCharacterSession(native,s);assert.deepEqual(initial.hp,{max:41,current:23,temp:4});const changed=reduceCharacterSession(native,initial,{kind:"hp",current:22,max:41,temp:4});assert.equal(changed.version,1);assert.deepEqual(changed.hp,{max:41,current:22,temp:4});
 const originalSession=initialCharacterSession(r,scope);const restored=await parseCharacterBackup(await makeCharacterBackup([r,native],[originalSession,changed]));
 const archived=restored.records.find(x=>x.source.revision==="r1"),fixed=restored.records.find(x=>x.source.revision==="r2"),reopened=restored.sessions.find(x=>x.scope.revision==="r2");
 assert.deepEqual(Buffer.from(originalBytes(archived)),Buffer.from(bytes));assert.equal(archived.digest,hash(bytes));assert.deepEqual(archived.source.hp,{max:null,current:23,temp:4});assert.deepEqual(validateCharacterSession(fixed,reopened,s),changed);
 const dto=playerSheet(fixed,reopened);assert.deepEqual(dto.hp,{max:41,current:22,temp:4});assert.equal(dto.ac,20);assert.equal(dto.initiative,2);assert.equal(dto.speed,30);privateFree(dto);assert.ok(dto.resources.every(x=>x.name!=="Synthetic formula feature"&&x.name!=="QA reviewed private pool"));assert.ok(reopened.resources.some(x=>x.id==="reviewed-formula-pool"&&x.max===4&&x.current===3));assert.equal(r.source.revision,"r1");
});

test("G1 grouped diagnostics partition warnings, legacy backup retained without reinterpretation",async()=>{
 const raw=actorBytes(),current=await importCharacterBytes(raw,options),groups=groupCharacterDiagnostics(current.diagnostics);
 assert.ok(groups.some(g=>g.id==="vitals"));assert.ok(groups.some(g=>g.id==="resources"));
 assert.equal(groups.flatMap(g=>g.warnings).length,current.diagnostics.length);
 assert.deepEqual(groups.flatMap(g=>g.warnings).map(x=>JSON.stringify(x)).sort(),current.diagnostics.map(x=>JSON.stringify(x)).sort());
 assert.ok(groups.every(g=>g.label&&g.action));
 const legacy=await importCharacterBytes(raw,options,"legacy");assert.equal(deriveCharacter(legacy.source).ac.value,null);assert.equal(legacy.digest,current.digest);assert.notDeepEqual(legacy.source,current.source);
 const state=initialCharacterSession(legacy,scope),back=await parseCharacterBackup(await makeCharacterBackup([legacy],[state]));
 assert.deepEqual(back.records[0],legacy);assert.deepEqual(back.sessions[0],state);
 const forged=JSON.parse(new TextDecoder().decode(await makeCharacterBackup([legacy],[state])));forged.records[0].source.hp.max=999;
 await assert.rejects(parseCharacterBackup(new TextEncoder().encode(JSON.stringify(forged))),e=>e?.name==="PackageError");
});
