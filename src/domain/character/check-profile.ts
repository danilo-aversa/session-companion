import {numericFormula,type NumericReferences} from "./numeric-formula.ts";
import {ABILITIES,SKILLS,type Ability,type Skill,type Proficiency} from "./contracts.ts";
/** Bounded inputs for numeric checks; arbitrary or context-dependent expressions
 * stay null, never evaluated. Modern D&D only, not a Foundry runtime.
 */
export interface CheckTerm {ability:Ability|null;training:Proficiency|null;bonus:number|null}
export interface SkillTerm extends CheckTerm {passiveBonus:number|null}
export interface ToolTerm extends CheckTerm {id:string}
export interface CheckProfile {version:1;abilities:Record<Ability,CheckTerm>;saves:Record<Ability,CheckTerm>;skills:Record<Skill,SkillTerm>;tools:ToolTerm[];attacks:Record<Ability,number|null>;spellDc:number|null;concentration:{ability:Ability|null;bonus:number|null};unresolved:boolean}
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const read=(v:unknown,...keys:string[])=>keys.reduce<unknown>((a,k)=>obj(a)[k],v);
const ability=(v:unknown):Ability|null=>ABILITIES.includes(v as Ability)?v as Ability:null;
const proficiency=(v:unknown):Proficiency|null=>v===0||v===0.5||v===1||v===2?v:null;
function literal(v:unknown):number|null{
 if(v===undefined||v===null||v==="")return 0;
 const n=typeof v==="string"&&/^-?(0|[1-9][0-9]{0,3})$/.test(v.trim())?Number(v):v;
 return typeof n==="number"&&Number.isSafeInteger(n)&&n>=-1000&&n<=1000?n:null;
}
function sum(...values:unknown[]):number|null{const terms=values.map(literal);if(terms.some(n=>n===null))return null;const n=(terms as number[]).reduce((a,b)=>a+b,0);return Math.abs(n)<=10000?n:null;}
function raise(base:Proficiency|null,...values:unknown[]):Proficiency|null{
 if(base===null)return null;let n=base;for(const value of values){if(value===null||value===undefined)continue;const term=proficiency(value);if(term===null)return null;n=Math.max(n,term) as Proficiency;}return n;
}
export function buildCheckProfile(raw:unknown,references?:NumericReferences):CheckProfile{
 const parse=(v:unknown)=>{const n=literal(v);if(n!==null||!references)return n;const value=numericFormula(v,references);return value!==null&&Math.abs(value)<=1000?value:null;};
 const combine=(...values:unknown[])=>{if(!references)return sum(...values);const terms=values.map(parse);if(terms.some(n=>n===null))return null;const n=(terms as number[]).reduce((a,b)=>a+b,0);return Math.abs(n)<=10000?n:null;};
 const root=obj(raw),s=obj(root.system),flags=obj(read(root,"flags","dnd5e")),rolls=obj(s.rolls),global=obj(rolls.ability),attrs=obj(s.attributes);
 const globalCheck=read(global,"check","bonus"),globalSkill=read(global,"skill","bonus"),globalTool=read(global,"tool","bonus"),globalSave=read(global,"save","bonus"),globalAttack=read(rolls,"attack","bonus");
 const checkProf=read(global,"check","proficiency"),skillProf=read(global,"skill","proficiency"),toolProf=read(global,"tool","proficiency"),saveProf=read(global,"save","proficiency");
 const checks={} as Record<Ability,CheckTerm>,saves={} as Record<Ability,CheckTerm>,attacks={} as Record<Ability,number|null>,skills={} as Record<Skill,SkillTerm>,tools:ToolTerm[]=[];
 const transformed=!!flags.originalActor;let unresolved=transformed||flags.remarkableAthlete===true||flags.observantFeat===true;
 const checkBonus=(k:Ability|null)=>k===null?null:read(s,"abilities",k,"check","roll","bonus");
 // Missing actor ability is not replaced with the default score.
 for(const k of ABILITIES){
  const a=obj(read(s,"abilities",k)),known=Object.hasOwn(a,"value");
  checks[k]={ability:known?k:null,training:transformed?null:raise(0,checkProf),bonus:combine(globalCheck,checkBonus(k))};
  saves[k]={ability:known?k:null,training:transformed?null:raise(proficiency(a.proficient),saveProf,flags.diamondSoul===true?1:undefined),bonus:combine(globalSave,read(a,"save","roll","bonus"))};
  attacks[k]=combine(globalAttack,read(a,"attack","roll","bonus"));
 }
 function selected(v:unknown,fallback:Ability|null){return v===undefined||v===null||v===""?fallback:ability(v);}
 function legacyBonus(roll:unknown,legacy:unknown):unknown{
  // Both populated is ambiguous across migrations; do not double count.
  const nonempty=(v:unknown)=>v!==undefined&&v!==null&&v!=="";
  return nonempty(roll)&&nonempty(legacy)?false:nonempty(roll)?roll:legacy;
 }
 for(const k of Object.keys(SKILLS) as Skill[]){
  const row=obj(read(s,"skills",k)),a=selected(row.ability,SKILLS[k]),base=raise(proficiency(row.value),checkProf,skillProf);
  const training=transformed?null:base!==null&&base<1&&flags.jackOfAllTrades===true?0.5:base;
  skills[k]={ability:a,training,bonus:a===null?null:combine(globalCheck,globalSkill,checkBonus(a),legacyBonus(read(row,"roll","bonus"),read(row,"bonuses","check"))),passiveBonus:flags.observantFeat===true?null:parse(read(row,"bonuses","passive"))};
 }
 for(const [key,value] of Object.entries(obj(s.tools)).slice(0,128)){
  if(!/^[A-Za-z0-9_-]{1,128}$/.test(key)||["__proto__","prototype","constructor"].includes(key)){unresolved=true;continue;}
  const t=obj(value),a=selected(t.ability,"int"),base=raise(proficiency(t.value),toolProf,checkProf),training=transformed?null:base===1&&flags.toolExpertise===true?2:base;
  tools.push({id:key,ability:a,training,bonus:a===null?null:combine(globalCheck,globalTool,checkBonus(a),read(t,"roll","bonus"))});
 }
 const concentration={ability:selected(read(attrs,"concentration","ability"),"con"),bonus:parse(read(attrs,"concentration","roll","bonus"))};
 const spellDc=parse(read(s,"bonuses","spell","dc"));
 // Other applied rules and conditional effects are retained in the source;
 // only known numeric terms are counted here. The combat profile owns supported
 // transferred global save modifiers, so these must not be added again here.
 const rows=[...Object.values(checks),...Object.values(saves),...Object.values(skills),...tools];
 unresolved||=rows.some(r=>r.ability===null||r.training===null||r.bonus===null)||Object.values(skills).some(r=>r.passiveBonus===null)||Object.values(attacks).some(x=>x===null)||spellDc===null||concentration.ability===null||concentration.bonus===null;
 return {version:1,abilities:checks,saves,skills,tools,attacks,spellDc,concentration,unresolved};
}
