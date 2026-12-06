import {createCanonicalBinding,prepareCanonicalMutation,type CanonicalSheetAction} from "../../src/domain/character/canonical-live.ts";
import type {PlayerSnapshot} from "../../src/domain/live/contracts.ts";
import {planVitalEdit,optimisticVitals,replayVitalEdits,matchesVitalEdit,type VitalEdit} from "../../src/views/live/optimistic-vitals.ts";
import {readFileSync} from "node:fs";
import {describe,it,expect} from "vitest";
import {validateCharacter} from "../../src/domain/character/validate.ts";
import {deriveCharacter,abilityModifier,proficiencyBonus} from "../../src/domain/character/rules.ts";
import {importCharacterBytes,nativeBytes,originalBytes,parseCharacterJson,groupCharacterDiagnostics,resourceReviewDiagnostics} from "../../src/domain/character/importer.ts";
import {initialCharacterSession,reduceCharacterSession,previewRest,validateCharacterSession} from "../../src/domain/character/session.ts";
import {playerSheet} from "../../src/domain/character/player.ts";
import {readAssignedDetailPage,readPublicDetailPage} from "../../src/domain/character/detail-read.ts";
import {makeCharacterBackup,parseCharacterBackup} from "../../src/data/character-store.ts";
import type {CharacterSource} from "../../src/domain/character/contracts.ts";
const bytes=(name:string)=>new Uint8Array(readFileSync("fixtures/iteration-c/"+name+".json"));
const raw=(name:string)=>JSON.parse(new TextDecoder().decode(bytes(name)));
const encode=(value:unknown)=>new TextEncoder().encode(JSON.stringify(value));
const source=(name:string)=>validateCharacter(raw(name));
const foundryName="foundry-14.371-dnd5e-6.1.2.synthetic";
const options={id:"synthetic-foundry",revision:"r1",rules:"2024"} as const;
const scope={id:"brann",revision:"r1",sessionId:"session-a"};
describe("C-01 rule adapter",()=>{
 it("martial fixture: level, prof, AC, ability, expertise, attack and encumbrance",()=>{const d=deriveCharacter(source("martial"));expect([d.level.value,d.proficiency.value,d.abilities.str.value,d.abilities.cha.value,d.skills.ath.value,d.ac.value,d.attacks[0]?.bonus.value,d.capacityLb.value,d.weightLb.value,d.hpMax.value]).toEqual([5,3,4,-1,10,18,8,270,19,49]);});
 it("caster and explicit slot current",()=>{const d=deriveCharacter(source("caster"));expect(d.spellcasting.map(x=>[x.attack.value,x.dc.value])).toEqual([[7,15]]);expect(d.slots.map(x=>[x.max,x.current])).toEqual([[4,2],[3,1],[2,0]]);});
 it("multiclass half-up, full and separate pact slots",()=>{const d=deriveCharacter(source("multiclass"));expect([d.level.value,d.proficiency.value,d.ac.value,d.initiative.value,d.initiative.status,d.nextXp.value]).toEqual([8,3,18,7,"override",48000]);expect(d.slots.map(x=>[x.id,x.max,x.current])).toEqual([["slot-1",4,3],["slot-2",3,2],["slot-3",2,1],["pact-1",2,1]]);});
 it("ability and proficiency boundaries",()=>{expect([1,9,10,11,20,30].map(abilityModifier)).toEqual([-5,-1,0,0,5,10]);expect([1,4,5,8,9,12,13,16,17,20].map(proficiencyBonus)).toEqual([2,2,3,3,4,4,5,5,6,6]);});
 it("half proficiency rounds down; negative Dexterity is not clamped",()=>{const s=source("martial");s.skills.ath=.5;s.abilities.dex=8;s.armor={kind:"medium",base:14,abilities:["dex"],dexCap:2,shield:0,bonus:0};const d=deriveCharacter(s);expect([d.skills.ath.value,d.ac.value]).toEqual([5,13]);});
 it("missing and unsupported input remains explicit",()=>{const s=source("martial");s.abilities.str=null;s.classes[0]!.progression="unknown";const d=deriveCharacter(s);expect(d.skills.ath.status).toBe("missing");expect(d.capacityLb.value).toBeNull();expect(d.slots).toEqual([]);expect(d.diagnostics.length).toBeGreaterThan(0);});
 it("rejects malformed, dangling and reserved identities",()=>{for(const modify of [(s:CharacterSource)=>{s.abilities.str=31;},(s:CharacterSource)=>{s.resources[0]!.current=2;},(s:CharacterSource)=>{s.attacks[0]!.itemId="missing";},(s:CharacterSource)=>{s.resources[0]!.id="slot-1";}]){const s=source("martial");modify(s);expect(()=>validateCharacter(s)).toThrow();}});
 it("rejects invalid current slot against capacity",()=>{const s=source("caster");s.slotCurrent["slot-1"]=5;expect(()=>deriveCharacter(s)).toThrow();});
});
describe("C-01 import, privacy and state",()=>{
 it("native exact original bytes and normalized roundtrip",async()=>{const original=bytes("martial"),r=await importCharacterBytes(original);expect(originalBytes(r)).toEqual(original);expect((await importCharacterBytes(nativeBytes(r.source))).source).toEqual(r.source);});
 it("strict JSON rejects duplicate keys, unsafe keys, nonfinite and BOM",()=>{for(const s of ['{"a":1,"a":2}','{"__proto__":{}}','{"x":1e999}','\uFEFF{}'])expect(()=>parseCharacterJson(new TextEncoder().encode(s))).toThrow();});
 it("Foundry source shape and exact version",async()=>{const r=await importCharacterBytes(bytes(foundryName),options);expect(r.origin).toBe("foundry");expect(originalBytes(r)).toEqual(bytes(foundryName));expect(r.diagnostics.length).toBeGreaterThan(0);expect(r.source.name.length).toBeGreaterThan(0);const bad=raw(foundryName);bad._stats.coreVersion="14.370";await expect(importCharacterBytes(encode(bad),options)).rejects.toThrow();});
 it("G.1 persisted Foundry 6.1.2 equipment and movement, unknown HP/initiative, reviewed revision and original legacy backup",async()=>{
  const x=raw(foundryName);x.system.attributes.hp={max:null,value:23,temp:0};x.system.attributes.ac={calcs:["unarmored","armored"],flat:null,override:null};x.system.attributes.movement={speeds:{},units:"ft"};
  x.items.push({_id:"Armor01",name:"Synthetic heavy armor",type:"equipment",system:{quantity:1,weight:{value:40,units:"lb"},equipped:true,type:{value:"heavy"},armor:{value:18,magicalBonus:null},proficient:null},effects:[{changes:[{key:"system.attributes.ac.bonus",value:"@evil"}]}]},{_id:"Shield01",name:"Synthetic shield",type:"equipment",system:{quantity:1,weight:{value:6,units:"lb"},equipped:true,type:{value:"shield"},armor:{value:2},proficient:1}},{_id:"Feat01",name:"Synthetic feature",type:"feat",system:{uses:{max:"@prof",spent:1}}});
  const bytes=encode(x),r=await importCharacterBytes(bytes,options,"current"),derived=deriveCharacter(r.source),scope={id:options.id,revision:options.revision,sessionId:"session-a"};expect(originalBytes(r)).toEqual(bytes);expect(r.source.hp).toEqual({max:null,current:23,temp:0});expect(derived.ac.value).toBe(20);expect(derived.hpMax.value).toBeNull();expect(derived.initiative.value).toBeNull();expect(derived.speed.value).toBeNull();expect(r.source.resources.some(v=>v.id==="uses-Feat01")).toBe(false);expect(groupCharacterDiagnostics(r.diagnostics).flatMap(g=>g.warnings)).toHaveLength(r.diagnostics.length);
  const legacy=await importCharacterBytes(bytes,options,"legacy");expect(deriveCharacter(legacy.source).ac.value).toBeNull();expect(await parseCharacterBackup(await makeCharacterBackup([legacy],[initialCharacterSession(legacy,scope)]))).toEqual({records:[legacy],sessions:[initialCharacterSession(legacy,scope)]});
  const correction=await importCharacterBytes(nativeBytes({...r.source,revision:"reviewed",overrides:{...r.source.overrides,hpMax:{value:31,reason:"Reviewed sheet"},initiative:{value:2,reason:"Reviewed sheet"},speed:{value:30,reason:"Reviewed sheet"}}}));
  const state=initialCharacterSession(correction,{...scope,revision:"reviewed"});expect(state.hp).toEqual({max:31,current:23,temp:0});const updated=reduceCharacterSession(correction,state,{kind:"hp",max:31,current:22,temp:0});expect(playerSheet(correction,updated).hp.current).toBe(22);expect(playerSheet(correction,updated).ac).toBe(20);expect(playerSheet(correction,updated).speed).toBe(30);expect(r.source.hp.max).toBeNull();
  const missingTraining=structuredClone(x);missingTraining.items.find((item:{_id:string})=>item._id==="Shield01").system.proficient=null;const ambiguous=await importCharacterBytes(encode(missingTraining),options,"current");expect(ambiguous.source.armor.shield).toBeNull();expect(deriveCharacter(ambiguous.source).ac.value).toBeNull();
  x.system.attributes.movement.speeds.walk="30";expect(deriveCharacter((await importCharacterBytes(encode(x),options,"current")).source).speed.value).toBe(30);
  x.system.attributes.movement.speeds.walk="@evil";expect(deriveCharacter((await importCharacterBytes(encode(x),options,"current")).source).speed.value).toBeNull();
  x.items.push({_id:"SecondArmor",name:"Synthetic ambiguous armor",type:"equipment",system:{quantity:1,weight:{value:1,units:"lb"},equipped:true,type:{value:"heavy"},armor:{value:16,magicalBonus:"@evil"}}});expect(deriveCharacter((await importCharacterBytes(encode(x),options,"current")).source).ac.value).toBeNull();
 });
 it("G.1 malformed optional resource fields do not discard otherwise valid actor; bounded numeric counters and review candidates",async()=>{
 const x=raw(foundryName);x.items.push(
 {_id:"NumericPool",name:"Numeric pool",type:"feat",system:{uses:{max:"4",spent:"2",recovery:[{period:"sr",type:"recoverAll"}]}}},
 {_id:"OverSpent",name:"Invalid spent",type:"feat",system:{uses:{max:2,spent:3}}},
 {_id:"Overflow",name:"Overflow",type:"feat",system:{uses:{max:1000001,spent:0}}},
 {_id:"MissingSpent",name:"Missing spent",type:"feat",system:{uses:{max:2}}},
 {_id:"FormulaPool",name:"Formula pool",type:"feat",system:{uses:{max:"@prof",spent:1}}});
 x.system.resources={primary:{label:"Literal pool",max:"3",value:"1"},secondary:{label:"Unsupported",max:"@prof",value:0},tertiary:{label:"Invalid",max:2,value:3}};
 const r=await importCharacterBytes(encode(x),options,"current");expect(r.source.resources.find(v=>v.id==="uses-NumericPool")).toMatchObject({max:4,current:2,reset:"short"});expect(r.source.resources.find(v=>v.id==="resource-primary")).toMatchObject({max:3,current:1});expect(r.source.resources.some(v=>["uses-OverSpent","uses-Overflow","uses-MissingSpent","uses-FormulaPool","resource-secondary","resource-tertiary"].includes(v.id))).toBe(false);expect(resourceReviewDiagnostics(r).filter(d=>d.path.includes("/resources/"))).toHaveLength(2);expect(resourceReviewDiagnostics(r).filter(d=>d.path.includes("/uses/")).length).toBeGreaterThanOrEqual(4);
 expect(originalBytes(r)).toEqual(encode(x));
 const modern=await importCharacterBytes(encode(x),options);expect(modern.source.resources.find(v=>v.id==="uses-FormulaPool")).toMatchObject({max:3,current:2});expect(modern.source.resources.find(v=>v.id==="resource-secondary")).toMatchObject({max:3,current:0});expect(modern.source.resources.some(v=>["uses-OverSpent","uses-Overflow","uses-MissingSpent","resource-tertiary"].includes(v.id))).toBe(false);
 });
 it("#43 supported alternate skill ability and unsupported check formula",async()=>{const x=raw(foundryName);x.system.skills.ath={value:1,ability:"dex",bonuses:{check:""}};x.system.skills.acr={value:1,ability:"dex",bonuses:{check:"@evil"}};const r=await importCharacterBytes(encode(x),options),d=deriveCharacter(r.source);expect(d.skills.ath.value).toBe(5);expect(d.skills.acr.value).toBeNull();expect(r.diagnostics.some(x=>x.path.endsWith("/ath/ability"))).toBe(false);expect(r.diagnostics.some(x=>x.path.endsWith("/acr/bonuses/check"))).toBe(true);});
 it("#44 unsupported macro cannot normalize a player charge",async()=>{const x=raw(foundryName);x.items.push({_id:"macro-id",name:"PRIVATE_MACRO_CANARY",type:"macro",command:"globalThis.evil=true",system:{uses:{max:"1",spent:0,recovery:[]}}});const r=await importCharacterBytes(encode(x),options),s=initialCharacterSession(r,{id:options.id,revision:options.revision,sessionId:"session-a"});expect(r.original).toContain("PRIVATE_MACRO_CANARY");expect(JSON.stringify(r.source)).not.toContain("PRIVATE_MACRO_CANARY");expect(JSON.stringify(playerSheet(r,s))).not.toContain("PRIVATE_MACRO_CANARY");const old=await importCharacterBytes(encode(x),options,"complete-gameplay-v3");expect(JSON.stringify(old.source)).toContain("PRIVATE_MACRO_CANARY");expect(JSON.stringify(playerSheet(old,initialCharacterSession(old,s.scope)))).not.toContain("PRIVATE_MACRO_CANARY");expect(await parseCharacterBackup(await makeCharacterBackup([old],[]))).toEqual({records:[old],sessions:[]});expect(await parseCharacterBackup(await makeCharacterBackup([r],[]))).toEqual({records:[r],sessions:[]});});
 it("session state isolated and player projection allowlisted",async()=>{const r=await importCharacterBytes(bytes("martial")),s=initialCharacterSession(r,scope),n=reduceCharacterSession(r,s,{kind:"hp",max:49,current:20,temp:0});expect(n.hp.current).toBe(20);expect(s.hp.current).toBe(32);expect(r.source.hp.current).toBe(32);expect(initialCharacterSession(r,{...scope,sessionId:"session-b"}).hp.current).toBe(32);expect(JSON.stringify(playerSheet(r,s))).not.toContain("PRIVATE FIXTURE");expect(()=>validateCharacterSession(r,s,{...scope,sessionId:"session-b"})).toThrow();});
 it("confirmed rest and immutable derived capacity",async()=>{const r=await importCharacterBytes(bytes("martial")),s=initialCharacterSession(r,scope);expect(previewRest(r,s,"short").next.resources.find(x=>x.id==="surge")?.current).toBe(1);expect(s.resources.find(x=>x.id==="surge")?.current).toBe(0);expect(reduceCharacterSession(r,s,{kind:"rest",rest:"long",confirmed:true}).hp).toEqual({max:49,current:49,temp:0});expect(()=>reduceCharacterSession(r,s,{kind:"rest",rest:"long",confirmed:false} as never)).toThrow();const c=await importCharacterBytes(bytes("caster")),cs=initialCharacterSession(c,{id:"lyra",revision:"r1",sessionId:"session-a"});expect(()=>reduceCharacterSession(c,cs,{kind:"resource",id:"slot-1",current:1,max:10})).toThrow();});
 it("backup fidelity, digest validation and #45 preflight even without sessions",async()=>{const r=await importCharacterBytes(bytes("martial")),s=initialCharacterSession(r,scope),backup=await makeCharacterBackup([r],[s]);expect(await parseCharacterBackup(backup)).toEqual({records:[r],sessions:[s]});const corrupted=JSON.parse(new TextDecoder().decode(backup));corrupted.records[0].digest="invalid";await expect(parseCharacterBackup(encode(corrupted))).rejects.toThrow();const bad=source("martial");bad.overrides.hpMax={value:1,reason:"Explicit test"};const br=await importCharacterBytes(encode(bad));await expect(parseCharacterBackup(encode({format:"session-companion-character-backup",schemaVersion:1,records:[br],sessions:[]}))).rejects.toThrow();});
});

describe("Assigned Foundry character profile",()=>{
 it("exposes only the assigned character’s authored narrative and allowlisted identity fields",async()=>{
  const x=raw(foundryName);
  x.system.details.age="24";
  x.system.details.biography={value:"<p>Personal history.</p><section class=\"secret\"><p>GM_ONLY_CANARY</p></section>",public:"<p>Public history.</p>"};
  x.system.details.trait="A loyal companion.";
  const r=await importCharacterBytes(encode(x),options);
  const catalog={target:"catalog",part:"sections",offset:0};
  const description={target:"section",id:"biography",part:"description",offset:0};
  const fields={target:"section",id:"identity",part:"fields",offset:0};
  expect(readAssignedDetailPage(r,catalog).sections?.some(s=>s.id==="biography")).toBe(true);
  expect(readPublicDetailPage(r,catalog).sections?.some(s=>s.id==="biography")).toBe(false);
  expect(readAssignedDetailPage(r,description).description).toBe("Personal history.");
  expect(()=>readPublicDetailPage(r,description)).toThrow();
  expect(readAssignedDetailPage(r,fields).fields).toContainEqual({label:"Age",value:"24"});
  expect(readPublicDetailPage(r,fields).fields?.some(f=>f.label==="Age")).toBe(false);
  expect(readAssignedDetailPage(r,{...description,id:"trait"}).description).toBe("A loyal companion.");
  expect(()=>readAssignedDetailPage(r,{...description,id:"effects"})).toThrow();
  expect(JSON.stringify(playerSheet(r,initialCharacterSession(r,{id:options.id,revision:options.revision,sessionId:"session-a"})))).not.toContain("Personal history.");
 });
});


describe("Optimistic live character edits",()=>{
 it("queues HP and charge changes, follows canonical receipts and stops on a conflicting preimage",async()=>{
  const record=await importCharacterBytes(bytes(foundryName),options);
  const state=initialCharacterSession(record,{id:options.id,revision:options.revision,sessionId:"session-a"});
  const characterId=crypto.randomUUID(),sessionId=crypto.randomUUID();
  let canonical=createCanonicalBinding(record,state,characterId);
  let confirmed:PlayerSnapshot={id:sessionId,version:1,status:"active",capability:"player",character:{id:characterId,canonical:true,sheet:canonical.sheet}};
  const base=confirmed,charge=canonical.sheet.resources.find(r=>r.kind!=="slot"&&r.kind!=="pact"&&r.current>0);
  expect(charge).toBeDefined();
  const actions:CanonicalSheetAction[]=[{kind:"hp",characterId,current:15,temp:2},{kind:"hp",characterId,current:12,temp:2},{kind:"resource",characterId,resourceId:charge!.id,current:charge!.current-1},{kind:"condition",characterId,name:"Prone",active:true}];
  const edits:VitalEdit[]=[];
  for(const action of actions){const edit=planVitalEdit(optimisticVitals(base,edits),action);expect(edit).not.toBeNull();edits.push(edit!);}
  const preview=optimisticVitals(base,edits) as PlayerSnapshot;
  expect(preview.character!.sheet.hp.current).toBe(12);
  expect(preview.character!.sheet.resources.find(r=>r.id===charge!.id)?.current).toBe(charge!.current-1);
  expect(preview.version).toBe(1);expect(base.character!.sheet.hp.current).toBe(18);
  for(let i=0;i<actions.length;i++){
   const edit=edits[i]!;
   expect(matchesVitalEdit(confirmed,edit)).toBe(true);
   canonical=prepareCanonicalMutation(record,canonical.binding,canonical.sheet,actions[i]!,crypto.randomUUID());
   confirmed={...confirmed,version:confirmed.version+1,character:{id:characterId,canonical:true,sheet:canonical.sheet}};
   expect(matchesVitalEdit(confirmed,edit,"after")).toBe(true);
   expect(replayVitalEdits(confirmed,edits.slice(i)).complete).toBe(true);
  }
  expect(confirmed.character!.sheet.hp.current).toBe(12);
  expect(confirmed.character!.sheet.conditions).toContain("Prone");
  const conflict:PlayerSnapshot={...base,version:2,character:{...base.character!,sheet:{...base.character!.sheet,hp:{...base.character!.sheet.hp,current:17}}}};
  expect(replayVitalEdits(conflict,edits)).toEqual({snapshot:conflict,complete:false});
  expect(replayVitalEdits({...base,character:null},edits).complete).toBe(false);
 });
});
