// Synthetic projection of observed source schema at dnd5e release-6.1.2.
// Not an actual export; no compendium content, macros or proprietary text.
export const actorId="QACharacter00001";
const abilities=(values,proficient=[])=>Object.fromEntries(["str","dex","con","int","wis","cha"].map((id,i)=>[id,{value:values[i],proficient:proficient.includes(id)?1:0,bonuses:{check:"",save:""}}]));
export function foundryActor(kind="martial"){
 const caster=kind==="caster",mixed=kind==="multiclass";
 const values=caster?[8,14,14,18,12,10]:mixed?[14,12,14,16,10,16]:[18,12,16,8,10,10];
 const cls=(id,identifier,levels,progression,ability)=>({_id:id,name:identifier,type:"class",system:{identifier,levels,hd:{denomination:"d8",spent:0},spellcasting:{progression,ability}}});
 const items=mixed?[cls("QAClass000000001","paladin",3,"half","cha"),cls("QAClass000000002","wizard",2,"full","int")]:[cls("QAClass000000001",caster?"wizard":"fighter",5,caster?"full":"none",caster?"int":"")];
 items.push({_id:"QAItem0000000001",name:"Copper flask",type:"loot",system:{quantity:3,weight:{value:0.5,units:"lb"},description:{value:"A synthetic flask.",chat:""}}});
 return {_id:actorId,name:"QA "+kind,type:"character",img:"icons/svg/mystery-man.svg",_stats:{coreVersion:"14.371",systemId:"dnd5e",systemVersion:"6.1.2"},system:{abilities:abilities(values,caster?["int","wis"]:["str","con"]),attributes:{hp:{value:23,max:35,temp:4,tempmax:0},ac:{flat:null,override:null,calcs:["default"]},movement:{walk:30,units:"ft"},spellcasting:caster?"int":mixed?"cha":""},details:{xp:{value:6500},biography:{value:"Original synthetic biography.",public:""}},traits:{size:"med"},skills:{ath:{value:1,ability:"str",bonuses:{check:"",passive:""}},arc:{value:caster?2:0,ability:"int",bonuses:{check:"",passive:""}}},spells:{spell1:{value:2,override:null},spell2:{value:1,override:null},pact:{value:0,override:null}},resources:{primary:{value:1,max:3,sr:true,lr:true,label:"Focus"}}},items,effects:[],flags:{}};
}
export function foundryMutations(){
 const cases=[
 ["wrong-system",a=>a._stats.systemId="other"],
 ["unsupported-version",a=>a._stats.systemVersion="0.0.0"],
 ["npc",a=>a.type="npc"],
 ["bad-ability",a=>a.system.abilities.str.value="18"],
 ["nonfinite",a=>a.system.abilities.str.value=Infinity],
 ["fractional-level",a=>a.items[0].system.levels=2.5],
 ["negative-quantity",a=>a.items[1].system.quantity=-1],
 ["duplicate-item-id",a=>a.items[1]._id=a.items[0]._id],
 ["hp-overflow",a=>a.system.attributes.hp.value=999999],
 ["formula",a=>a.system.abilities.str.bonuses.save="QA_C_EFFECT_904+@abilities.str.mod"],
 ["remote-image",a=>a.img="https://qa.invalid/actor.png"],
 ["active-html",a=>a.system.details.biography.value='<img src="https://qa.invalid/pixel" onerror="alert(1)">QA_C_PRIVATE_SOURCE_901'],
 ["active-effect",a=>a.effects=[{_id:"QAEffect00000001",name:"QA_C_EFFECT_904",changes:[{key:"system.abilities.str.value",mode:2,value:"@foo+1"}]}]],
 ["macro-item",a=>a.items.push({_id:"QAMacro000000001",type:"macro",name:"QA_C_MACRO_903",command:"globalThis.__qaExecuted=true"})],
 ["unsupported-field",a=>a.flags.qa={private:"QA_C_UNSUPPORTED_905"}]
 ];
 return cases.map(([id,mutate])=>{const actor=foundryActor();mutate(actor);return {id,actor};});
}
