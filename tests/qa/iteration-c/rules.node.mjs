import test from "node:test";
import assert from "node:assert/strict";
import {validateCharacter} from "../../../src/domain/character/validate.ts";
import {deriveCharacter} from "../../../src/domain/character/rules.ts";
import {nativeCharacter} from "./character-fixtures.mjs";
import {abilities,levels,checks,armor,spellAttacks,carrying,casters} from "./rule-oracles.mjs";
const derive=s=>deriveCharacter(validateCharacter(s));
const stat=(s,n)=>{assert.equal(s.value,n);assert.equal(s.status,"derived");assert.ok(Array.isArray(s.terms));};
const source=()=>nativeCharacter();
for(const [score,expected] of abilities)test("C ability modifier "+score,()=>{const s=source();s.abilities.str=score;stat(derive(s).abilities.str,expected);});
for(const [level,pb,xp,next] of levels)test("C level and proficiency "+level,()=>{
 const s=source();s.classes[0].level=level;s.xp=xp;const d=derive(s);stat(d.level,level);stat(d.proficiency,pb);assert.equal(d.nextXp.value,next);
});
for(const f of checks)test("C skill proficiency "+JSON.stringify(f),()=>{
 const s=source();s.classes[0].level=f.level;s.abilities.str=f.score;s.skills.ath=f.proficiency;stat(derive(s).skills.ath,f.expected);
});
for(const f of armor)test("C AC "+f.id,()=>{
 const s=source();s.abilities.dex=f.dex;
 s.armor={kind:f.kind==="none"?"unarmored":f.kind,base:f.base,abilities:f.kind==="heavy"?[]:["dex"],dexCap:f.kind==="medium"?2:null,shield:f.shield?2:0,bonus:0};
 stat(derive(s).ac,f.expected);
});
for(const f of spellAttacks)test("C spell attack/DC "+JSON.stringify(f),()=>{
 const s=nativeCharacter("caster");s.classes[0].level=f.level;s.abilities.int=f.score;const d=derive(s);stat(d.spellcasting[0].attack,f.attack);stat(d.spellcasting[0].dc,f.dc);
});
for(const f of carrying)test("C carrying "+f.size,()=>{const s=source();s.abilities.str=f.strength;s.size=f.size;stat(derive(s).capacityLb,f.expected);});
for(const f of casters)test("C spell capacity "+f.id,()=>{
 const s=source();s.classes=f.classes.map(([id,level,progression])=>({id,name:id,level,progression,ability:progression==="none"?null:"int"}));const d=derive(s);
 stat(d.level,f.level);const ordinary=d.slots.filter(r=>r.kind==="slot").sort((a,b)=>a.level-b.level);
 assert.deepEqual(ordinary.map(r=>r.max),f.slots);assert.deepEqual(ordinary.map(r=>r.level),f.slots.map((_,i)=>i+1));
 const pact=d.slots.filter(r=>r.kind==="pact");assert.deepEqual(pact.map(r=>({level:r.level,count:r.max})),f.pact?[f.pact]:[]);
});
test("C deterministic source and numeric provenance, explicit override priority",()=>{
 const s=source(),before=JSON.stringify(s),a=derive(s);assert.deepEqual(a,derive(s));assert.equal(JSON.stringify(s),before);
 stat(a.initiative,1);stat(a.attacks.find(x=>x.id==="attack").bonus,7);stat(a.saves.str,7);stat(a.saves.dex,1);
 stat(a.weightLb,3.5);
 s.overrides.ac={value:23,reason:"Manual approved correction"};const d=derive(s);assert.equal(d.ac.value,23);assert.equal(d.ac.status,"override");assert.match(JSON.stringify(d.ac),/Manual approved correction/);
});
test("C missing data is not zero and unsupported progression is explicit",()=>{
 const s=source();s.abilities.str=null;s.skills.ath=null;s.initiativeBonus=null;s.speedFt=null;s.size=null;s.items[0].weightLb=null;s.armor={kind:"unknown",base:null,abilities:[],dexCap:null,shield:null,bonus:0};s.classes[0].progression="unknown";
 const d=derive(s);
 for(const x of [d.abilities.str,d.skills.ath,d.saves.str,d.speed,d.capacityLb,d.weightLb,d.ac]){assert.equal(x.value,null);assert.ok(["missing","unsupported"].includes(x.status));}
 assert.ok(d.diagnostics.length>0,"Unsupported progression must be explained");
});
