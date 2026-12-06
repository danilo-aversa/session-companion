import type {CharacterSource,CharacterSession,Stat} from "./contracts.ts";
import {ABILITIES,SKILLS} from "./contracts.ts";
import {numericFormula} from "./numeric-formula.ts";
import {sourceNumericReferences} from "./formula-pools.ts";
import {MOVEMENT_MODES} from "./movement-profile.ts";
import {arr,exact,id,invalid,text,bool,num,unique} from "./validate.ts";
export type ModifierPredicate={kind:"condition";name:string;active:boolean}|{kind:"gear";id:string;field:"equipped"|"attuned";active:boolean}|{kind:"concentration";active:boolean}|{kind:"exhaustion";minimum:number};
export interface ReviewedModifier{id:string;label:string;target:string;formula:string;enabled:boolean;when:ModifierPredicate[]}
export interface ReviewedModifiers{version:1;rules:ReviewedModifier[]}
export function modifierTargets(c:CharacterSource):string[]{
 return ["ac","initiative","proficiency","capacityLb",...(c.movementProfile?MOVEMENT_MODES.map(k=>"movement:"+k):["speed"]),...ABILITIES.flatMap(k=>["ability:"+k,"save:"+k]),...Object.keys(SKILLS).map(k=>"skill:"+k),...c.attacks.map(a=>"attack:"+a.id),...c.classes.filter(c=>c.progression!=="none").flatMap(c=>["spellAttack:"+c.id,"spellDC:"+c.id]),...(c.checks?[...ABILITIES.map(k=>"check:"+k),...c.checks.tools.map(t=>"tool:"+t.id),"concentration",...["prc","ins","inv"].map(k=>"passive:"+k)]:[])];
}
const p="character/reviewedModifiers";
export function validateReviewedModifiers(value:unknown,source:CharacterSource):ReviewedModifiers{
 const raw=exact(value,["version","rules"],p);if(raw.version!==1)invalid(p,"Unsupported reviewed modifiers");
 const allowed=new Set(modifierTargets(source)),refs=sourceNumericReferences(source);
 const rules=unique(arr(raw.rules,p,128).map(v=>{
  const r=exact(v,["id","label","target","formula","enabled","when"],p),target=text(r.target,p,256),formula=text(r.formula,p,256);
  if(!allowed.has(target))invalid(p,"Unknown or unsupported statistic target");
  const amount=numericFormula(formula,refs);if(amount===null||Math.abs(amount)>10000)invalid(p,"Formula must resolve to a bounded whole number using known source references");
  const when=arr(r.when,p,4).map((v):ModifierPredicate=>{
   const o=exactPredicate(v);
   if(o.kind==="condition"){const x=exact(o,["kind","name","active"],p);return {kind:"condition",name:text(x.name,p,256).trim(),active:bool(x.active,p)};}
   if(o.kind==="gear"){const x=exact(o,["kind","id","field","active"],p),key=id(x.id,p),field=x.field;if(field!=="equipped"&&field!=="attuned")invalid(p,"Unsupported gear predicate");if(!source.items.some(i=>i.id===key)||!source.play?.gear.some(g=>g.id===key&&g[field]!==null))invalid(p,"Unknown gear state");return {kind:"gear",id:key,field,active:bool(x.active,p)};}
   if(o.kind==="concentration"){const x=exact(o,["kind","active"],p);if(!source.play)invalid(p,"Play extension required");return {kind:"concentration",active:bool(x.active,p)};}
   if(o.kind==="exhaustion"){const x=exact(o,["kind","minimum"],p);if(!source.play)invalid(p,"Play extension required");return {kind:"exhaustion",minimum:num(x.minimum,p,1,6)};}
   return invalid(p,"Unknown condition predicate");
  });
  return {id:id(r.id,p),label:text(r.label,p,256),target,formula,enabled:bool(r.enabled,p),when};
 }),p);
 return {version:1,rules};
}
function exactPredicate(v:unknown):Record<string,unknown>{if(!v||typeof v!=="object"||Array.isArray(v))invalid(p,"Expected predicate");return v as Record<string,unknown>;}
/** Explicit review predicates refer only to confirmed sheet state. Missing state
 * produces an unresolved statistic, never a silently inactive effect. */
export function reviewedTerms(source:CharacterSource,session?:CharacterSession){
 const rules=source.reviewedModifiers?.rules??[],refs=sourceNumericReferences(source),play=session?.play??source.play,conditions=session?.conditions??source.conditions,gear=new Map((play?.gear??[]).map(g=>[g.id,g]));
 const values=new Map<string,{terms:Stat["terms"];unknown:boolean}>();
 const normalize=(s:string)=>s.trim().toLowerCase();
 function test(t:ModifierPredicate):boolean|null{
  if(t.kind==="condition")return conditions.some(c=>normalize(c.name)===normalize(t.name)||normalize(c.id)==="status-"+normalize(t.name))===t.active;
  if(t.kind==="concentration")return play?.concentration==null?null:play.concentration===t.active;
  if(t.kind==="exhaustion")return play?.exhaustion==null?null:play.exhaustion>=t.minimum;
  const quantity=session?.inventory[t.id]??source.items.find(i=>i.id===t.id)?.quantity;
  if(quantity===undefined)return null;if(quantity===0)return !t.active;
  const v=gear.get(t.id)?.[t.field];return v==null?null:v===t.active;
 }
 for(const r of rules){if(!r.enabled)continue;const states=r.when.map(test);if(states.includes(false))continue;
  const value=numericFormula(r.formula,refs),row=values.get(r.target)??{terms:[],unknown:false};
  if(value===null||states.includes(null))row.unknown=true;else row.terms.push({label:r.label,value});values.set(r.target,row);
 }
 return values;
}
