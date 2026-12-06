// Synthetic structural equivalent of incomplete v14.371/dnd5e 6.1.2 stored actor.
// No user actor, copied compendium content, names, IDs, biography, formulas or effects.
import {foundryActor} from "./foundry-fixtures.mjs";
export const identity={id:"qa-foundry-incomplete",revision:"r1"};
export const options={...identity,rules:"2024"};
export const markers=["QA_G1_PRIVATE_BIO","QA_G1_PRIVATE_EFFECT","QA_G1_PRIVATE_FLAG","QA_G1_PRIVATE_FORMULA","QA_G1_PRIVATE_ACTIVITY","QA_G1_MANUAL_REVIEW"];
export function incompleteActor({numericBonus=true,trainedShield=true}={}){
 const a=foundryActor("martial");a.name="QA synthetic guard";
 const s=a.system;s.attributes.hp={value:23,max:null,temp:4,tempmax:0};s.attributes.ac={flat:null,override:null,calcs:["unarmored","armored"]};s.attributes.movement={speeds:[],units:"ft"};s.details.biography.value=markers[0];a.flags.qa={private:markers[2]};
 a.effects=[{_id:"QAEffectG1000001",name:markers[1],disabled:false,changes:[{key:"system.attributes.ac.bonus",mode:2,value:"@abilities.dex.mod"}]}];
 a.items.push(
 {_id:"qa-g1-heavy",name:"Synthetic plate",type:"equipment",system:{quantity:1,weight:{value:40,units:"lb"},equipped:true,proficient:1,type:{value:"heavy"},armor:{value:18,magicalBonus:numericBonus?0:""},activities:{}},effects:[{_id:"QAEffectG1000002",name:markers[1],changes:[{key:"system.attributes.ac.bonus",value:"@flags.qa.conditional",mode:2}]}]},
 {_id:"qa-g1-shield",name:"Synthetic shield",type:"equipment",system:{quantity:1,weight:{value:6,units:"lb"},equipped:true,proficient:trainedShield?1:null,type:{value:"shield"},armor:{value:2,magicalBonus:numericBonus?0:""}}},
 {_id:"qa-g1-formula",name:"Synthetic formula feature",type:"feat",system:{uses:{max:"@prof + @flags.qa."+markers[3],spent:1,recovery:[{period:"lr",type:"recoverAll"}]},activities:{synthetic:{name:markers[4],formula:"@prof"}}}},
 {_id:"qa-g1-numeric",name:"Synthetic manual pool",type:"feat",system:{uses:{max:"3",spent:1,recovery:[{period:"sr",type:"recoverAll"}]}}}
 );
 return a;
}
export function actorBytes(o=incompleteActor()){return new TextEncoder().encode(JSON.stringify(o,null,2)+"\n");}
export const corrections={hpMax:{value:41,reason:markers[5]},ac:{value:20,reason:markers[5]},initiative:{value:2,reason:markers[5]},speed:{value:30,reason:markers[5]}};
