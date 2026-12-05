import test from "node:test";
import assert from "node:assert/strict";
import {abilities,levels,checks,armor,spellAttacks,carrying,casters} from "./rule-oracles.mjs";
test("C independent expected fixtures have unique, bounded scenario identities",()=>{
 for(const a of [armor,casters])assert.equal(new Set(a.map(x=>x.id)).size,a.length);
 assert.equal(abilities[0][0],1);assert.equal(abilities.at(-1)[0],30);
 assert.deepEqual(levels.filter(x=>[1,5,9,13,17].includes(x[0])).map(x=>x[1]),[2,3,4,5,6]);
 for(const x of casters){assert.equal(x.classes.reduce((n,c)=>n+c[1],0),x.level);assert.ok(x.slots.length<=9);assert.ok(x.slots.every(n=>n>0));}
});
test("C scenario controls distinguish common off-by-one and wrong-edition results",()=>{
 assert.equal(abilities.find(x=>x[0]===9)[1],-1);
 assert.equal(checks.find(x=>x.score===9&&x.proficiency===0.5).expected,0);
 assert.equal(armor.find(x=>x.id==="medium-negative").expected,12);
 assert.equal(armor.find(x=>x.id==="medium-cap").expected,19);
 assert.equal(spellAttacks.find(x=>x.level===5).dc,14);
 assert.equal(carrying.find(x=>x.size==="tiny").expected,67.5);
 assert.deepEqual(casters.find(x=>x.id==="paladin-3-wizard-2").slots,[4,3]);
 assert.deepEqual(casters.find(x=>x.id==="wizard-5-warlock-3").pact,{level:2,count:2});
});
