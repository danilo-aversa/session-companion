import {ABILITIES,type Ability,type CharacterSource,type CharacterSession,type DerivedCharacter} from "./contracts.ts";
import {arr,exact,id,invalid,nullable,num,choice} from "./validate.ts";
import {numericFormula} from "./numeric-formula.ts";
import {sourceNumericReferences,refsFor} from "./formula-pools.ts";
import {recordedSpellClass} from "./foundry-baselines.ts";
export interface ActivityStatRule {entryId:string;activityId:string;kind:"attack"|"dc";mode:"weapon"|"class"|"ability"|"flat"|"unknown";ability:Ability|null;classId:string|null;bonus:number|null}
export interface ActivityStatValue {entryId:string;activityId:string;kind:"attack"|"dc";value:number|null}
const p="character/activityStats";
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const read=(v:unknown,...keys:string[])=>keys.reduce<unknown>((a,k)=>obj(a)[k],v);
const rows=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const ability=(v:unknown):Ability|null=>ABILITIES.includes(v as Ability)?v as Ability:null;
export function validateActivityRules(raw:unknown):ActivityStatRule[]{
 const out=arr(raw,p,256).map((v):ActivityStatRule=>{const x=exact(v,["entryId","activityId","kind","mode","ability","classId","bonus"],p);
  return {entryId:id(x.entryId,p),activityId:id(x.activityId,p),kind:choice(x.kind,["attack","dc"] as const,p),mode:choice(x.mode,["weapon","class","ability","flat","unknown"] as const,p),ability:nullable(x.ability,v=>choice(v,ABILITIES,p)),classId:nullable(x.classId,v=>id(v,p)),bonus:nullable(x.bonus,v=>num(v,p,-10000,10000))};});
 if(new Set(out.map(r=>r.entryId+":"+r.activityId)).size!==out.length)invalid(p,"Duplicate activity statistic");return out;
}
export function validateActivityValues(raw:unknown):ActivityStatValue[]{
 const out=arr(raw,p,256).map((v):ActivityStatValue=>{const x=exact(v,["entryId","activityId","kind","value"],p);return {entryId:id(x.entryId,p),activityId:id(x.activityId,p),kind:choice(x.kind,["attack","dc"] as const,p),value:nullable(x.value,v=>num(v,p,-100000,1000000))};});
 if(new Set(out.map(r=>r.entryId+":"+r.activityId)).size!==out.length)invalid(p,"Duplicate activity statistic");return out;
}
/** Supported deterministic activity-specific modifiers. Never calculate target
 * resolution, damage, dice, or situational actor/module rules. */
export function buildActivityRules(raw:unknown,source:CharacterSource,castingV3=false):ActivityStatRule[]{
 const items=rows(read(raw,"items")),index=new Map(items.map(i=>[read(i,"_id"),i])),refs=sourceNumericReferences(source),out:ActivityStatRule[]=[];
 const n=(v:unknown)=>v==null||v===""?0:numericFormula(v,castingV3?refsFor(v,refs,items):refs);
 const casters=source.classes.filter(c=>c.progression!=="none"&&c.progression!=="unknown"&&c.ability!==null);
 function casting(entryId:string,item:unknown){const clsId=source.spells.find(s=>s.id===entryId)?.classId??recordedSpellClass(item,items,castingV3),cls=casters.find(c=>c.id===clsId),explicit=ability(read(item,"system","ability"));
  if(explicit)return {ability:explicit,classId:cls?.ability===explicit?cls.id:null};
  if(cls)return {ability:cls.ability,classId:cls.id};
  const actorAbility=ability(read(raw,"system","attributes","spellcasting"));if(actorAbility)return {ability:actorAbility,classId:null};
  if(casters.length===1)return {ability:casters[0]!.ability,classId:casters[0]!.id};
  return {ability:null,classId:null};
 }
 for(const entry of source.details?.entries??[]){
  const item=index.get(entry.id);
  for(const activity of entry.activities){if(out.length>=256)break;
   const a=Object.entries(obj(read(item,"system","activities"))).find(([key,v])=>(read(v,"_id")??key)===activity.id)?.[1];
   const kind=read(a,"type");if(kind!=="attack"&&kind!=="save")continue;
   let rule:ActivityStatRule={entryId:entry.id,activityId:activity.id,kind:kind==="attack"?"attack":"dc",mode:"unknown",ability:null,classId:null,bonus:null};
   if(kind==="save"){
    const dc=obj(read(a,"save","dc")),calc=castingV3&&(dc.calculation===undefined||dc.calculation==="initial")?(entry.kind==="spell"?"spellcasting":""):dc.calculation;
    if(calc===""&&dc.formula!=null&&dc.formula!=="")rule={...rule,mode:"flat",bonus:n(dc.formula)};
    else if(calc==="spellcasting"){const c=casting(entry.id,item);rule={...rule,...c,mode:c.classId?"class":c.ability?"ability":"unknown",bonus:0};}
    else if(ability(calc)){rule={...rule,mode:"ability",ability:ability(calc),bonus:0};}
   }else{
    const attack=obj(read(a,"attack")),explicit=ability(attack.ability),classification=read(attack,"type","classification"),timing=read(attack,"type","value");
    const local=n(attack.bonus);
    if(attack.flat===true)rule={...rule,mode:"flat",bonus:local};
    else {
     const weapon=source.attacks.find(a=>a.itemId===entry.id);
     const spell=entry.kind==="spell"||classification==="spell",code=timing==="melee"?(spell?"msak":"mwak"):timing==="ranged"?(spell?"rsak":"rwak"):null;
     const typed=code?n(read(raw,"system","rolls","attack",code,"bonus")):0,bonus=local===null||typed===null?null:local+typed;
     if(weapon&&!spell&&(!explicit||explicit===weapon.ability)&&attack.ability!=="none")rule={...rule,mode:"weapon",ability:weapon.ability,bonus};
     else if(spell&&attack.ability!=="none"&&(entry.kind==="spell"||read(item,"system","proficient")===1)){const c=casting(entry.id,item),chosen=explicit??c.ability,cls=chosen===c.ability?c.classId:null;rule={...rule,mode:cls?"class":chosen?"ability":"unknown",ability:chosen,classId:cls,bonus};}
    }
   }
   if(rule.bonus!==null&&Math.abs(rule.bonus)>10000)rule.bonus=null;out.push(rule);
  }
 }
 return validateActivityRules(out);
}
export function activityStatValues(source:CharacterSource,state:CharacterSession|undefined,derived:DerivedCharacter):ActivityStatValue[]{
 const exhaustion=(state?.play??source.play)?.exhaustion??0;
 return (source.gameplay?.statistics??[]).map(r=>{
  let base:number|null=null;
  if(r.mode==="flat")base=r.kind==="attack"?-2*exhaustion:0;
  else if(r.mode==="weapon"&&r.kind==="attack")base=derived.attacks.find(a=>a.id===r.entryId)?.bonus.value??null;
  else if(r.mode==="class"){const c=derived.spellcasting.find(c=>c.classId===r.classId);base=(r.kind==="attack"?c?.attack.value:c?.dc.value)??null;}
  else if(r.mode==="ability"&&r.ability!==null){const mod=derived.abilities[r.ability].value,prof=derived.proficiency.value,other=source.checks?(r.kind==="attack"?source.checks.attacks[r.ability]:source.checks.spellDc):0;
   if(mod!==null&&prof!==null&&other!==null)base=mod+prof+other+(r.kind==="dc"?8:-2*exhaustion);}
  const value=base===null||r.bonus===null?null:base+r.bonus;
  return {entryId:r.entryId,activityId:r.activityId,kind:r.kind,value:value!==null&&Number.isSafeInteger(value)&&value>=-100000&&value<=1000000&&(r.kind!=="dc"||value>=0)?value:null};
 });
}
