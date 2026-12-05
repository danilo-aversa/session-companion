// Original synthetic characters; no production fixture imports.
const abilityKeys=["str","dex","con","int","wis","cha"];
const skillKeys=["acr","ani","arc","ath","dec","his","ins","itm","inv","med","nat","prc","prf","per","rel","slt","ste","sur"];
const record=(keys,value)=>Object.fromEntries(keys.map(k=>[k,value]));
export const key={id:"qa-character",revision:"r1"};
export const scope={...key,sessionId:"qa-session-a"};
export const nativeBytes=s=>new TextEncoder().encode(JSON.stringify(s));
export function nativeCharacter(kind="martial"){
 const caster=kind==="caster",mixed=kind==="multiclass";
 const values=caster?[8,14,14,18,12,10]:mixed?[14,12,14,16,10,16]:[18,12,16,8,10,10];
 const cls=(id,name,level,progression,ability)=>({id,name,level,progression,ability});
 const classes=mixed?[cls("paladin","Paladin",3,"half","cha"),cls("wizard","Wizard",2,"full","int")]:[cls(caster?"wizard":"fighter",caster?"Wizard":"Fighter",5,caster?"full":"none",caster?"int":null)];
 return {format:"session-companion-character",schemaVersion:1,system:"dnd-2024",...key,name:"QA "+kind,classes,
 abilities:Object.fromEntries(abilityKeys.map((k,i)=>[k,values[i]])),saves:{...record(abilityKeys,0),[caster?"int":"str"]:1,[caster?"wis":"con"]:1},
 skills:{...record(skillKeys,0),ath:1,arc:caster?2:0,prc:0.5},
 armor:caster?{kind:"unarmored",base:10,abilities:["dex"],dexCap:null,shield:0,bonus:0}:{kind:"heavy",base:16,abilities:[],dexCap:null,shield:2,bonus:0},
 initiativeBonus:0,speedFt:30,size:"medium",xp:6500,hp:{max:35,current:23,temp:4},
 items:[{id:"flask",name:"Copper flask",quantity:3,weightLb:0.5,visibility:"player"},{id:"secret-item",name:"QA_C_DM_ONLY_906",quantity:1,weightLb:2,visibility:"private"}],
 attacks:[{id:"attack",name:"Training weapon",ability:"str",proficient:true,bonus:0,itemId:null,visibility:"player"},{id:"secret-attack",name:"QA_C_PRIVATE_SOURCE_901",ability:"str",proficient:true,bonus:0,itemId:null,visibility:"private"}],
 spells:caster||mixed?[{id:"spell",name:"Synthetic spell",level:1,classId:"wizard",visibility:"player"},{id:"secret-spell",name:"QA_C_UNSUPPORTED_905",level:1,classId:"wizard",visibility:"private"}]:[],
 resources:[{id:"focus",name:"Focus",kind:"charge",max:3,current:1,reset:"short",visibility:"player"},{id:"daily",name:"Daily reserve",kind:"custom",max:2,current:0,reset:"long",visibility:"player"},{id:"secret-resource",name:"QA_C_PRIVATE_SOURCE_901",kind:"custom",max:2,current:1,reset:"none",visibility:"private"}],
 conditions:[{id:"manual",name:"Manual condition",visibility:"player"},{id:"secret-condition",name:"QA_C_DM_ONLY_906",visibility:"private"}],
 slotCurrent:{},overrides:{},notes:"QA_C_PRIVATE_NOTE_902"};
}
export function nativeMutations(){
 const cases=[
 ["unknown-version",s=>s.schemaVersion=2],["unknown-adapter",s=>s.system="other"],["unknown-field",s=>s.script="alert(1)"],
 ["bad-id",s=>s.id="../escape"],["bad-revision",s=>s.revision="a/b"],["blank-name",s=>s.name=" "],
 ["missing-ability",s=>delete s.abilities.str],["ability-string",s=>s.abilities.str="18"],["ability-fraction",s=>s.abilities.str=10.5],
 ["ability-too-high",s=>s.abilities.str=31],["proficiency-invalid",s=>s.skills.ath=1.5],["unknown-skill",s=>s.skills.custom=1],
 ["class-duplicate",s=>s.classes.push({...s.classes[0]})],["class-fraction",s=>s.classes[0].level=1.5],
 ["class-overflow",s=>s.classes[0].level=21],["total-level-overflow",s=>s.classes.push({id:"wizard",name:"Wizard",level:20,progression:"full",ability:"int"})],
 ["class-bad-progression",s=>s.classes[0].progression="formula"],["hp-over-max",s=>s.hp.current=36],["negative-temp",s=>s.hp.temp=-1],
 ["duplicate-resource",s=>s.resources.push({...s.resources[0]})],["resource-over-max",s=>s.resources[0].current=4],
 ["unknown-reset",s=>s.resources[0].reset="event"],["negative-quantity",s=>s.items[0].quantity=-1],
 ["invalid-weight",s=>s.items[0].weightLb=-1],["duplicate-item",s=>s.items.push({...s.items[0]})],
 ["unknown-item-reference",s=>s.attacks[0].itemId="absent"],["unknown-spell-class",s=>s.spells.push({id:"x",name:"Spell",level:1,classId:"absent",visibility:"player"})],
 ["spell-level-overflow",s=>s.spells.push({id:"x",name:"Spell",level:10,classId:null,visibility:"player"})],
 ["visibility-invalid",s=>s.items[0].visibility="global"],["unsupported-size",s=>s.size="colossal"],
 ["override-empty-reason",s=>s.overrides.ac={value:20,reason:""}],["nonfinite",s=>s.abilities.str=Infinity],
 ["oversize-notes",s=>s.notes="x".repeat(65537)],["array-bound",s=>s.items=Array.from({length:513},(_,i)=>({...s.items[0],id:"i-"+i}))]
 ];
 return cases.map(([id,mutate])=>{const source=nativeCharacter();mutate(source);return {id,source};});
}
export function hostileJson(){
 const raw=JSON.stringify(nativeCharacter());
 return [
 {id:"duplicate-key",bytes:new TextEncoder().encode(raw.replace('"schemaVersion":1','"schemaVersion":1,"schemaVersion":1'))},
 {id:"prototype",bytes:new TextEncoder().encode(raw.replace('"schemaVersion":1','"__proto__":{"qaPolluted":true},"schemaVersion":1'))},
 {id:"constructor",bytes:new TextEncoder().encode(raw.replace('"schemaVersion":1','"constructor":{"prototype":{"qaPolluted":true}},"schemaVersion":1'))},
 {id:"depth",bytes:new TextEncoder().encode("[".repeat(128)+"0"+"]".repeat(128))},
 {id:"trailing",bytes:new TextEncoder().encode(raw+"{}")},
 {id:"invalid-utf8",bytes:new Uint8Array([0x7b,0x22,0xc3,0x28,0x22,0x3a,0x31,0x7d])},
 {id:"oversize",bytes:new Uint8Array(2*1024*1024+1)}
 ];
}
