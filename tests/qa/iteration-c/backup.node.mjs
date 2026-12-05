import test from "node:test";
import assert from "node:assert/strict";
import {importCharacterBytes} from "../../../src/domain/character/importer.ts";
import {initialCharacterSession,reduceCharacterSession} from "../../../src/domain/character/session.ts";
import {parseCharacterBackup,makeCharacterBackup} from "../../../src/data/character-store.ts";
import {nativeCharacter,nativeBytes,key,scope} from "./character-fixtures.mjs";
import {foundryActor} from "./foundry-fixtures.mjs";
const typed=e=>e?.name==="PackageError"&&Boolean(e.diagnostic?.path);
const n=await importCharacterBytes(nativeBytes(nativeCharacter("caster")));
const actor=foundryActor();actor.flags.qa={private:"QA_C_PRIVATE_SOURCE_901"};
const f=await importCharacterBytes(nativeBytes(actor),{id:"qa-foundry",revision:"r1",rules:"2024"});
const a=reduceCharacterSession(n,initialCharacterSession(n,scope),{kind:"hp",current:10,max:35,temp:7});
const b=initialCharacterSession(f,{id:"qa-foundry",revision:"r1",sessionId:"qa-session-b"});
const fixture=()=>structuredClone({format:"session-companion-character-backup",schemaVersion:1,records:[n,f],sessions:[a,b]});
test("C independent backup writer and actual parser, native+Foundry, exact provenance and state",async()=>{
 const raw=fixture(),staged=await parseCharacterBackup(nativeBytes(raw));
 assert.deepEqual(staged,{records:raw.records,sessions:raw.sessions});
 assert.deepEqual(await parseCharacterBackup(await makeCharacterBackup(staged.records,staged.sessions)),staged);
 assert.match(staged.records[1].original,/QA_C_PRIVATE_SOURCE_901/);
});
for(const [id,mutate] of [
 ["version",x=>x.schemaVersion=2],["extra-field",x=>x.script="alert(1)"],
 ["digest",x=>x.records[1].digest="0".repeat(64)],["normalized",x=>x.records[1].source.name="Tampered"],
 ["original",x=>x.records[1].original+=" "],["diagnostics",x=>x.records[1].diagnostics=[]],
 ["duplicate-revision",x=>x.records.push(x.records[0])],["orphan",x=>x.records.pop()],
 ["duplicate-session",x=>x.sessions.push(x.sessions[0])],["session-digest",x=>x.sessions[0].digest="0".repeat(64)],
 ["wrong-scope",x=>x.sessions[0].scope.revision="missing"],["hp-overflow",x=>x.sessions[0].hp.current=999],
 ["private-resource-visibility",x=>x.sessions[0].resources.find(r=>r.id==="secret-resource").visibility="player"],
 ["slot-max",x=>x.sessions[0].resources.find(r=>r.id==="slot-1").max++],["inventory-unknown",x=>x.sessions[0].inventory.unknown=2],
 ["session-byte-budget",x=>x.sessions[0].notes="x".repeat(65536)]
])test("C independent invalid backup "+id,async()=>{const x=fixture();mutate(x);await assert.rejects(parseCharacterBackup(nativeBytes(x)),typed);});
test("C #45 backup cannot admit unusable archive even without persisted sessions",async()=>{
 for(const bad of [{...nativeCharacter(),overrides:{hpMax:{value:1,reason:"Explicit test"}}},{...nativeCharacter(),notes:"x".repeat(65536)}]){
  let record;try{record=await importCharacterBytes(nativeBytes(bad));}catch(e){assert.ok(typed(e));continue;}
  const backup={format:"session-companion-character-backup",schemaVersion:1,records:[record],sessions:[]};
  await assert.rejects(parseCharacterBackup(nativeBytes(backup)),typed);
 }
});
test("C imported keys remain explicit, no hidden implicit revision change",()=>{
 assert.deepEqual({id:n.source.id,revision:n.source.revision},key);
 assert.notEqual(n.digest,f.digest);
});
