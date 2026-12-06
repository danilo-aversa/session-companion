/** Bounded read-time reference projection. Never changes the archived character,
 * runs Foundry code, rolls dice, or exposes a private item's data. */
import type {CharacterRecord,CharacterSession,CharacterSource} from "./contracts.ts";
import type {PublicDetailField} from "./detail-contracts.ts";
import {characterViewSource} from "./importer.ts";
import {deriveCharacter} from "./rules.ts";
import {privateDetailIds} from "./public-details.ts";
import {evaluateCombat} from "./combat-profile.ts";
import type {CombatProfile} from "./combat-profile.ts";
import {numericFormula} from "./numeric-formula.ts";
import {sourceNumericReferences,refsFor} from "./formula-pools.ts";
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const read=(v:unknown,...keys:string[])=>keys.reduce<unknown>((a,k)=>obj(a)[k],v);
const rows=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const empty=(v:unknown)=>v==null||v===""||v==="{}"||typeof v==="object"&&!Array.isArray(v)&&Object.keys(obj(v)).length===0;
const signed=(n:number)=>n<0?" − "+Math.abs(n):n>0?" + "+n:"";
const types=new Set(["acid","bludgeoning","cold","fire","force","lightning","necrotic","piercing","poison","psychic","radiant","slashing","thunder","healing","temphp"]);
const diceTypes=(raw:unknown)=>raw==null?"":Array.isArray(raw)&&raw.length<=types.size&&raw.every(t=>typeof t==="string"&&types.has(t))?[...new Set(raw)].join(" / "):null;
export function damageExpression(raw:unknown,refs:Readonly<Record<string,number|null>>,extra=0):string|null{
 const p=obj(raw);if(!Number.isSafeInteger(extra)||p.modifiers!=null&&(!Array.isArray(p.modifiers)||p.modifiers.length>0))return null;
 let n=p.number,d=p.denomination,bonusInput=p.bonus;
 if(read(p,"custom","enabled")===true){const rawFormula=read(p,"custom","formula");if(typeof rawFormula!=="string"||rawFormula.length>256)return null;
  const match=/^\s*(\d{1,3})d(\d{1,3})(?:\s*([+-])\s*(.+))?\s*$/i.exec(rawFormula);
  if(match){n=Number(match[1]);d=Number(match[2]);bonusInput=match[3]==="-"?"-("+match[4]+")":match[4]??"";}
  else{n=null;d=null;bonusInput=rawFormula;}
 }
 const hasDice=n!=null&&n!==0;if(hasDice&&(!integer(n,1,100)||!integer(d,2,100)))return null;
 if(!hasDice&&(n!=null&&n!==0||bonusInput==null||bonusInput===""))return null;
 const formula=typeof bonusInput==="string"&&refs["@mod"]!=null?bonusInput.replace(/@mod(?![A-Za-z0-9_.])/g,"("+String(refs["@mod"])+")"):bonusInput;
 const bonus=bonusInput==null||bonusInput===""?0:numericFormula(formula,refs),type=diceTypes(p.types);
 if(bonus===null||type===null||Math.abs(bonus+extra)>1000000)return null;
 return (hasDice?String(n)+"d"+String(d)+signed(bonus+extra):String(bonus+extra))+(type?" "+type:"");
}
function currentCombat(source:CharacterSource,state:CharacterSession):CombatProfile|undefined{const profile=source.combat;if(!profile)return undefined;const has=(conditions:CharacterSource["conditions"])=>conditions.some(c=>c.id==="status-antimagic"||c.name.trim().toLowerCase()==="antimagic");return source.gameplay?{...profile,antimagic:has(state.conditions)||profile.antimagic&&!has(source.conditions)}:profile;}
function sourceContext(record:CharacterRecord,state:CharacterSession){
 const source=characterViewSource(record),derived=deriveCharacter(source,state);
 const refs=sourceNumericReferences(source);
 for(const k of Object.keys(source.abilities) as (keyof CharacterSource["abilities"])[])refs["@abilities."+k+".mod"]=derived.abilities[k].value;
 refs["@prof"]=derived.proficiency.value;
 return {source,derived,refs};
}
/** Weapon base damage uses exactly the normalized attack ability and current
 * supported enchantment; no conditional/on-hit effects or scaling are guessed. */
export function liveDamageFields(record:CharacterRecord,state:CharacterSession,raw:unknown,id:string,activityId?:string):PublicDetailField[]{
 const {source,derived,refs}=sourceContext(record,state),items=rows(read(raw,"items")),item=items.find(i=>read(i,"_id")===id),entry=source.details?.entries.find(e=>e.id===id&&e.visibility==="player");
 if(!item||!entry)return [];
 const out:PublicDetailField[]=[],add=(label:string,value:string|null)=>{out.push({label,value:value??"Review required"});};
 const s=obj(read(item,"system")),attack=source.attacks.find(a=>a.itemId===id&&a.visibility==="player");
 const a=activityId===undefined?null:Object.entries(obj(s.activities)).find(([k,v])=>(read(v,"_id")??k)===activityId)?.[1];
 if(activityId!==undefined&&!entry.activities.some(x=>x.id===activityId&&x.visibility==="player"))return [];
 if(entry.kind==="weapon"&&(activityId===undefined||read(a,"damage","includeBase")===true)){
  const explicit=read(a,"attack","ability"),ability=attack?.ability,mod=ability?derived.abilities[ability].value:null;
  const profile=currentCombat(source,state),combat=profile?evaluateCombat(profile,state.play?.gear??source.play?.gear??[],state.inventory,derived.abilities.dex.value):null;
  const magic=combat?.attackBonuses.has(id)?combat.attackBonuses.get(id):attack?.bonus;
  const actorRoll=read(a,"attack","type","value"),weaponType=read(s,"type","value");
  const typed=actorRoll==="melee"?"mwak":actorRoll==="ranged"?"rwak":weaponType==="simpleM"||weaponType==="martialM"?"mwak":weaponType==="simpleR"||weaponType==="martialR"?"rwak":null;
  const modern=typed?read(raw,"system","rolls","damage",typed,"bonus"):undefined,legacy=typed?read(raw,"system","bonuses",typed,"damage"):undefined;
  const rollBonus=modern??legacy,actorBonus=empty(rollBonus)?0:numericFormula(rollBonus,refsFor(rollBonus,refs,items)),itemBonus=empty(read(s,"damage","bonus"))?0:numericFormula(read(s,"damage","bonus"),refsFor(read(s,"damage","bonus"),refs,items));
  const unresolved=mod==null||magic==null||typed===null||explicit!=null&&explicit!==""&&explicit!=="none"&&explicit!==ability||explicit==="none"||actorBonus===null||itemBonus===null||read(a,"attack","type","classification")==="spell";
  const basePart=obj(read(s,"damage","base"));
  for(const [k,label] of [["base","Base damage formula"],["versatile","Versatile damage formula"]] as const){
   let part=obj(read(s,"damage",k));if(k==="versatile"){if(!rows(s.properties).includes("ver"))continue;const d=basePart.denomination,step=typeof d==="number"?[4,6,8,10,12].indexOf(d):-1;part={...part,number:part.number||basePart.number,denomination:part.denomination||(step>=0?[4,6,8,10,12][Math.min(4,step+1)]:undefined),types:basePart.types};}
   if(!Object.keys(part).length)continue;
   const custom=read(part,"custom","enabled")===true,expression=custom?read(part,"custom","formula"):part.bonus;
   const includesMod=typeof expression==="string"&&/@mod(?![A-Za-z0-9_.])/.test(expression),hasDice=custom?typeof expression==="string"&&/^\s*\d+d\d+/i.test(expression):typeof part.number==="number"&&part.number>0;
   const extra=unresolved?null:(hasDice&&!includesMod?mod!:0)+magic!+actorBonus!+itemBonus!;
   add(label,extra===null?null:damageExpression(part,refsFor(expression,{...refs,"@mod":mod},items),extra));
  }
 }
 if(a){
  const parts=rows(read(a,"damage","parts")),rule=source.gameplay?.statistics.find(r=>r.entryId===id&&r.activityId===activityId);
  const cls=source.classes.find(c=>c.id===rule?.classId),ability=rule?.ability??cls?.ability??null,mod=ability?derived.abilities[ability].value:null;
  for(const [i,part] of parts.slice(0,12).entries()){const expression=read(part,"custom","enabled")===true?read(part,"custom","formula"):read(part,"bonus");add("Damage formula "+(i+1),damageExpression(part,refsFor(expression,{...refs,"@mod":mod},items)));}
  if(parts.some(p=>!empty(read(p,"scaling","mode"))))add("Scaling","Base formula only — choose scaling at the table");
 }
 if(out.length)out.push({label:"Damage scope",value:"Supported base or additional damage part; situational bonuses, scaling, critical hits and target defenses require review."});
 return out;
}
/** Only disclose names of visible, identified item effects. The aggregate
 * evaluated modifiers include no private rule provenance or actor effect names. */
export function liveEffectFields(record:CharacterRecord,state:CharacterSession,raw:unknown):PublicDetailField[]{
 const {source,derived}=sourceContext(record,state),out:PublicDetailField[]=[];
 const profile=currentCombat(source,state);
 if(profile){
  const result=evaluateCombat(profile,state.play?.gear??source.play?.gear??[],state.inventory,derived.abilities.dex.value);
  out.push({label:"Supported AC modifier",value:String(result.acBonus)},{label:"Supported saving throw modifier",value:String(result.saveBonus)});
  if(result.unresolved)out.push({label:"Other effects",value:"Review required — unsupported rules not applied"});
 }
 if(derived.movement){const walk=derived.movement.speeds.walk,baseline=derived.movement.baseline.walk;if(walk!==null&&baseline!==null&&derived.movement.unit)out.push({label:"Effective walking speed",value:walk+" "+derived.movement.unit},{label:"Stored walking speed",value:baseline+" "+derived.movement.unit});if(derived.movement.unresolved)out.push({label:"Movement effects",value:"Review required"});}
 if(profile?.antimagic)out.push({label:"Antimagic",value:"Supported magical bonuses suppressed"});
 const hidden=privateDetailIds(record),visible=new Set(source.details?.entries.filter(e=>e.visibility==="player"&&!hidden.has(e.id)).map(e=>e.id));
 const gear=new Map((state.play?.gear??source.play?.gear??[]).map(g=>[g.id,g]));
 for(const item of rows(read(raw,"items"))){const id=read(item,"_id");if(typeof id!=="string"||!visible.has(id))continue;
  const stored=source.details?.entries.find(e=>e.id===id);if(!stored)continue;
  for(const e of rows(read(item,"effects"))){
   if(out.length>=60)break;
   // Foundry effects can themselves be secret even on visible items. Only
   // standard, visible status/enchantment references are summarized, no names.
   if(read(e,"visibility")!=="player"&&read(e,"system","visibility")!=="player"||read(e,"hidden")===true||read(e,"visibility")==="private"||read(e,"system","visibility")==="private"||read(e,"flags","dnd5e","hidden")===true)continue;
   const g=gear.get(id),s=obj(read(item,"system")),physical=source.items.some(i=>i.id===id);
   let status="Review required";
   if(read(e,"disabled")===true||read(e,"duration","expired")===true)status="Disabled / expired";
   else if(physical&&(state.inventory[id]??0)===0)status="Item unavailable";
   else if(physical&&(g?.equipped??s.equipped)===false)status="Not equipped";
   else if(physical&&s.attunement==="required"&&(g?.attuned??s.attuned)!==true)status="Not attuned";
   else if(read(e,"type")==="enchantment")status="Enchantment — supported numeric upgrades only";
   else if(read(e,"transfer")!==true)status="Activity effect — not automatically active";
   else status="Transferred effect — supported rules only";
   out.push({label:stored.name,value:status});
  }
 }
 return out;
}
