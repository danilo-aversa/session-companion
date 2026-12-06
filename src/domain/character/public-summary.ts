import {validateActivityValues,type ActivityStatValue} from "./activity-stats.ts";
import {validateGameplayProfile,type GameplayProfile} from "./gameplay-profile.ts";
import {validateInitiativeProfile,type InitiativeProfile} from "./initiative-profile.ts";
import type {MovementSummary} from "./movement-profile.ts";
import {validateMovementSummary} from "./movement-validation.ts";
import {ABILITIES,SKILLS,type Ability,type Skill,type Proficiency,type Progression,type CharacterRecord,type CharacterSession,type DerivedCharacter,type CharacterSource} from "./contracts.ts";
import {arr,exact,id,invalid,choice,num,text,nullable,record,unique} from "./validate.ts";
const AC_LABELS=["Chosen base AC","STR modifier","DEX modifier","CON modifier","INT modifier","WIS modifier","CHA modifier","Shield","Explicit bonus","Equipment and ability","Supported transferred effects","Explicit override"] as const;
type AcLabel=typeof AC_LABELS[number];
export interface PublicSheetSummary{
 acBreakdown?:{label:AcLabel;value:number}[];
 version:1;gameplay?:GameplayProfile;activityStats?:ActivityStatValue[];movement?:MovementSummary;initiative?:InitiativeProfile;proficiency:number|null;xp:number|null;nextXp:number|null;
 abilityModifiers:Record<Ability,number|null>;saveTraining:Record<Ability,Proficiency|null>;skillTraining:Record<Skill,Proficiency|null>;
 passive:Record<"prc"|"ins"|"inv",number|null>;
 checks?:{abilities:Record<Ability,number|null>;skillAbilities:Record<Skill,Ability|null>;tools:{id:string;ability:Ability|null;training:Proficiency|null;total:number|null}[];concentration:number|null};
 casting:{id:string;name:string;ability:Ability|null;progression:Progression;attack:number|null;dc:number|null}[];
 carrying:{visibleWeightLb:number|null;capacityLb:number|null};
}
const PASSIVE=["prc","ins","inv"] as const;
const p="sheet/summary";
const stat=(v:unknown,path:string)=>nullable(v,v=>num(v,path,-100000,1000010));
const count=(v:unknown,path:string)=>nullable(v,v=>num(v,path,0,1000000));
const training=(v:unknown,path:string):Proficiency|null=>{if(v===null||v===0||v===0.5||v===1||v===2)return v;return invalid(path,"Unsupported proficiency");};
export function validatePublicSummary(v:unknown):PublicSheetSummary{
 const o=exact(v,["version","proficiency","xp","nextXp","abilityModifiers","saveTraining","skillTraining","passive","casting","carrying"],p,["checks","movement","initiative","gameplay","activityStats","acBreakdown"]);
 if(o.version!==1)invalid(p,"Unsupported summary version");
 const carrying=exact(o.carrying,["visibleWeightLb","capacityLb"],p+"/carrying"),casting=unique(arr(o.casting,p+"/casting",20).map(v=>{const c=exact(v,["id","name","ability","progression","attack","dc"],p+"/casting");return {id:id(c.id,p),name:text(c.name,p),ability:nullable(c.ability,v=>choice(v,ABILITIES,p)),progression:choice(c.progression,["none","full","half","third","pact","unknown"] as const,p),attack:stat(c.attack,p),dc:stat(c.dc,p)};}),p);
 const checks=Object.hasOwn(o,"checks")?validateChecks(o.checks):undefined;
 const acBreakdown=Object.hasOwn(o,"acBreakdown")?arr(o.acBreakdown,p+"/acBreakdown",16).map(v=>{const t=exact(v,["label","value"],p+"/acBreakdown");return {label:choice(t.label,AC_LABELS,p+"/acBreakdown/label"),value:num(t.value,p+"/acBreakdown/value",-1000000,1000000)};}):undefined;
 if(acBreakdown&&(!acBreakdown.length||new Set(acBreakdown.map(t=>t.label)).size!==acBreakdown.length))invalid(p,"Invalid AC breakdown");
 return {version:1,...(acBreakdown?{acBreakdown}:{}),...(Object.hasOwn(o,"activityStats")?{activityStats:validateActivityValues(o.activityStats)}:{}),...(Object.hasOwn(o,"gameplay")?{gameplay:validateGameplayProfile(o.gameplay)}:{}),...(Object.hasOwn(o,"initiative")?{initiative:validateInitiativeProfile(o.initiative)}:{}),...(Object.hasOwn(o,"movement")?{movement:validateMovementSummary(o.movement)}:{}),...(checks?{checks}:{}),proficiency:count(o.proficiency,p),xp:count(o.xp,p),nextXp:count(o.nextXp,p),abilityModifiers:record(o.abilityModifiers,ABILITIES,p,stat),saveTraining:record(o.saveTraining,ABILITIES,p,training),skillTraining:record(o.skillTraining,Object.keys(SKILLS) as Skill[],p,training),passive:record(o.passive,PASSIVE,p,stat),casting,carrying:{visibleWeightLb:nullable(carrying.visibleWeightLb,v=>num(v,p,0,Number.MAX_SAFE_INTEGER,false)),capacityLb:nullable(carrying.capacityLb,v=>num(v,p,0,1000000,false))}};
}
function validateChecks(v:unknown):NonNullable<PublicSheetSummary["checks"]>{
 const x=exact(v,["abilities","skillAbilities","tools","concentration"],p+"/checks"),ability=(v:unknown)=>nullable(v,v=>choice(v,ABILITIES,p));
 return {abilities:record(x.abilities,ABILITIES,p,stat),skillAbilities:record(x.skillAbilities,Object.keys(SKILLS) as Skill[],p,ability),tools:unique(arr(x.tools,p+"/tools",128).map(v=>{const t=exact(v,["id","ability","training","total"],p+"/tool");return {id:id(t.id,p),ability:ability(t.ability),training:training(t.training,p),total:stat(t.total,p)};}),p),concentration:stat(x.concentration,p)};
}
/** Optional V5 AC calculation exposes only known generic numeric components, never source labels or reasons. */
function publicAcBreakdown(source:CharacterSource,state:CharacterSession,d:DerivedCharacter,hidden:ReadonlySet<string>){
 if(d.ac.value===null||hidden.size||source.items.some(i=>i.visibility!=="player")||state.conditions.some(c=>c.visibility!=="player"))return undefined;
 if(d.ac.status==="override")return [{label:"Explicit override" as const,value:d.ac.value}];
 if(d.ac.status!=="derived"||!d.ac.terms.length||d.ac.terms.length>16||d.ac.terms.some(t=>!AC_LABELS.includes(t.label as AcLabel)||t.label==="Explicit override"||!Number.isSafeInteger(t.value)||Math.abs(t.value)>1000000))return undefined;
 const terms=new Map<AcLabel,number>();for(const t of d.ac.terms){const label=t.label as AcLabel;terms.set(label,(terms.get(label)??0)+t.value);}
 const rows=[...terms].map(([label,value])=>({label,value}));return rows.every(t=>Math.abs(t.value)<=1000000)&&rows.reduce((n,t)=>n+t.value,0)===d.ac.value?rows:undefined;
}
/** Aggregate numbers only; no private item weight, hidden class identity or original. */
export function publicSummary(source:CharacterSource,state:CharacterSession,d:DerivedCharacter,hidden:ReadonlySet<string>,includeAc=false):PublicSheetSummary{
 const items=source.items.filter(i=>i.visibility==="player"&&!hidden.has(i.id));
 const weight=items.some(i=>i.weightLb===null&&(state.inventory[i.id]??i.quantity)>0)?null:items.reduce((n,i)=>n+(i.weightLb??0)*(state.inventory[i.id]??i.quantity),0);
 const checks=source.checks&&d.checks?{abilities:Object.fromEntries(ABILITIES.map(k=>[k,d.checks!.abilities[k].value])),skillAbilities:Object.fromEntries((Object.keys(SKILLS) as Skill[]).map(k=>[k,source.checks!.skills[k].ability])),tools:d.checks.tools.map(t=>({id:t.id,ability:t.ability,training:t.training,total:t.stat.value})),concentration:d.checks.concentration.value}:undefined;
 const acBreakdown=includeAc?publicAcBreakdown(source,state,d,hidden):undefined;
 return validatePublicSummary({version:1,...(acBreakdown?{acBreakdown}:{}),...(source.initiativeProfile?{initiative:source.initiativeProfile}:{}),...(d.movement?{movement:d.movement}:{}),proficiency:d.proficiency.value,xp:source.xp,nextXp:d.nextXp.value,
 abilityModifiers:Object.fromEntries(ABILITIES.map(k=>[k,d.abilities[k].value])),saveTraining:source.checks?Object.fromEntries(ABILITIES.map(k=>[k,source.checks!.saves[k].training])):source.saves,skillTraining:source.checks?Object.fromEntries((Object.keys(SKILLS) as Skill[]).map(k=>[k,source.checks!.skills[k].training])):source.skills,
 ...(checks?{checks}:{}),
 passive:Object.fromEntries(PASSIVE.map(k=>[k,d.checks?d.checks.passive[k].value:d.skills[k].value===null?null:10+d.skills[k].value])),
 casting:d.spellcasting.filter(s=>!hidden.has(s.classId)).flatMap(s=>{const c=source.classes.find(c=>c.id===s.classId);return c?[{id:c.id,name:c.name,ability:c.ability,progression:c.progression,attack:s.attack.value,dc:s.dc.value}]:[];}),
 carrying:{visibleWeightLb:weight,capacityLb:d.capacityLb.value}});
}
