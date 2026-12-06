import {ABILITIES,SKILLS,type Ability,type Skill,type Proficiency,type Progression,type CharacterRecord,type CharacterSession,type DerivedCharacter,type CharacterSource} from "./contracts.ts";
import {arr,exact,id,invalid,choice,num,text,nullable,record,unique} from "./validate.ts";
export interface PublicSheetSummary{
 version:1;proficiency:number|null;xp:number|null;nextXp:number|null;
 abilityModifiers:Record<Ability,number|null>;saveTraining:Record<Ability,Proficiency|null>;skillTraining:Record<Skill,Proficiency|null>;
 passive:Record<"prc"|"ins"|"inv",number|null>;
 casting:{id:string;name:string;ability:Ability|null;progression:Progression;attack:number|null;dc:number|null}[];
 carrying:{visibleWeightLb:number|null;capacityLb:number|null};
}
const PASSIVE=["prc","ins","inv"] as const;
const p="sheet/summary";
const stat=(v:unknown,path:string)=>nullable(v,v=>num(v,path,-100000,1000010));
const count=(v:unknown,path:string)=>nullable(v,v=>num(v,path,0,1000000));
const training=(v:unknown,path:string):Proficiency|null=>{if(v===null||v===0||v===0.5||v===1||v===2)return v;return invalid(path,"Unsupported proficiency");};
export function validatePublicSummary(v:unknown):PublicSheetSummary{
 const o=exact(v,["version","proficiency","xp","nextXp","abilityModifiers","saveTraining","skillTraining","passive","casting","carrying"],p);
 if(o.version!==1)invalid(p,"Unsupported summary version");
 const carrying=exact(o.carrying,["visibleWeightLb","capacityLb"],p+"/carrying"),casting=unique(arr(o.casting,p+"/casting",20).map(v=>{const c=exact(v,["id","name","ability","progression","attack","dc"],p+"/casting");return {id:id(c.id,p),name:text(c.name,p),ability:nullable(c.ability,v=>choice(v,ABILITIES,p)),progression:choice(c.progression,["none","full","half","third","pact","unknown"] as const,p),attack:stat(c.attack,p),dc:stat(c.dc,p)};}),p);
 return {version:1,proficiency:count(o.proficiency,p),xp:count(o.xp,p),nextXp:count(o.nextXp,p),abilityModifiers:record(o.abilityModifiers,ABILITIES,p,stat),saveTraining:record(o.saveTraining,ABILITIES,p,training),skillTraining:record(o.skillTraining,Object.keys(SKILLS) as Skill[],p,training),passive:record(o.passive,PASSIVE,p,stat),casting,carrying:{visibleWeightLb:nullable(carrying.visibleWeightLb,v=>num(v,p,0,Number.MAX_SAFE_INTEGER,false)),capacityLb:nullable(carrying.capacityLb,v=>num(v,p,0,1000000,false))}};
}
/** Aggregate numbers only; no private item weight, hidden class identity, rule provenance or original. */
export function publicSummary(source:CharacterSource,state:CharacterSession,d:DerivedCharacter,hidden:ReadonlySet<string>):PublicSheetSummary{
 const items=source.items.filter(i=>i.visibility==="player"&&!hidden.has(i.id));
 const weight=items.some(i=>i.weightLb===null&&(state.inventory[i.id]??i.quantity)>0)?null:items.reduce((n,i)=>n+(i.weightLb??0)*(state.inventory[i.id]??i.quantity),0);
 return validatePublicSummary({version:1,proficiency:d.proficiency.value,xp:source.xp,nextXp:d.nextXp.value,
 abilityModifiers:Object.fromEntries(ABILITIES.map(k=>[k,d.abilities[k].value])),saveTraining:source.saves,skillTraining:source.skills,
 passive:Object.fromEntries(PASSIVE.map(k=>[k,d.skills[k].value===null?null:10+d.skills[k].value])),
 casting:d.spellcasting.filter(s=>!hidden.has(s.classId)).flatMap(s=>{const c=source.classes.find(c=>c.id===s.classId);return c?[{id:c.id,name:c.name,ability:c.ability,progression:c.progression,attack:s.attack.value,dc:s.dc.value}]:[];}),
 carrying:{visibleWeightLb:weight,capacityLb:d.capacityLb.value}});
}
