import type {Ability,ClassInput,Progression,SessionResource,CharacterDiagnostic} from "./contracts.ts";
/** Explicit reviewed source pool; null is unknown, not full or empty. */
export interface SlotPool {kind:"slot"|"pact";level:number;max:number|null;current:number|null;origin:"progression"|"override"|"review"}
export interface SlotProfile {version:1;pools:SlotPool[]}
const TABLE=[[],[2],[3],[4,2],[4,3],[4,3,2],[4,3,3],[4,3,3,1],[4,3,3,2],[4,3,3,3,1],[4,3,3,3,2],[4,3,3,3,2,1],[4,3,3,3,2,1],[4,3,3,3,2,1,1],[4,3,3,3,2,1,1],[4,3,3,3,2,1,1,1],[4,3,3,3,2,1,1,1],[4,3,3,3,2,1,1,1,1],[4,3,3,3,3,1,1,1,1],[4,3,3,3,3,2,1,1,1],[4,3,3,3,3,2,2,1,1]];
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const read=(v:unknown,...keys:string[])=>keys.reduce<unknown>((a,k)=>obj(a)[k],v);
const array=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const number=(v:unknown):number|null=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0&&v<=1000000?v:null;
const abilities=["str","dex","con","int","wis","cha"] as const;
const progress=(v:unknown):Progression=>v==="half"||v==="half-up"||v==="artificer"?"half":v==="full"||v==="third"||v==="pact"||v==="none"?v:"unknown";
const ability=(v:unknown):Ability|null=>abilities.includes(v as Ability)?v as Ability:null;
export const slotId=(p:Pick<SlotPool,"kind"|"level">)=>p.kind+"-"+p.level;
/** Subclass replaces class progression only when the stored identifier unambiguously
 * associates them. Unknown custom progression stays unknown.
 */
export function effectiveFoundryClasses(raw:unknown,classes:readonly ClassInput[]):ClassInput[]{
 const items=array(read(raw,"items"));
 return classes.map(c=>{
  const cls=items.find(i=>read(i,"type")==="class"&&read(i,"_id")===c.id);
  if(!cls)return c;
  const identifier=read(cls,"system","identifier"),subs=typeof identifier==="string"&&identifier?items.filter(i=>read(i,"type")==="subclass"&&read(i,"system","classIdentifier")===identifier):[];
  if(subs.length>1)return {...c,progression:"unknown",ability:null};
  const base=obj(read(cls,"system","spellcasting")),sub=obj(read(subs[0],"system","spellcasting"));
  const chosen=subs.length===1&&sub.progression!==undefined&&sub.progression!==null&&sub.progression!==""&&sub.progression!=="none"?sub:base;
  return {...c,progression:progress(chosen.progression),ability:ability(chosen.ability)};
 });
}
/** D&D 2024: full + ceil(half) + floor(third) for multiclass spellcasting;
 * single one-third caster starts at class level 3 and then rounds up.
 * Pact is a separate pool. Unsupported progression cannot create inferred pools.
 */
export function progressionSlots(classes:readonly ClassInput[]):Map<string,{kind:"slot"|"pact";level:number;max:number}>{
 const result=new Map<string,{kind:"slot"|"pact";level:number;max:number}>();
 const casters=classes.filter(c=>c.progression==="full"||c.progression==="half"||c.progression==="third");
 if(!classes.some(c=>c.progression==="unknown")){
  const level=casters.reduce((n,c)=>n+(c.progression==="full"?c.level:c.progression==="half"?Math.ceil(c.level/2):casters.length===1&&c.level>=3?Math.ceil(c.level/3):Math.floor(c.level/3)),0);
  for(const [i,max] of (TABLE[level]??[]).entries())if(max)result.set("slot-"+(i+1),{kind:"slot",level:i+1,max});
 }
 const pact=classes.filter(c=>c.progression==="pact");
 if(pact.length===1){const l=pact[0]!.level,level=Math.min(5,Math.ceil(l/2));result.set("pact-"+level,{kind:"pact",level,max:l===1?1:l<=10?2:l<=16?3:4});}
 return result;
}
export function buildFoundrySlots(raw:unknown,classes:readonly ClassInput[],diagnostics:CharacterDiagnostic[]):SlotProfile{
 const stored=obj(read(raw,"system","spells")),baseline=progressionSlots(classes),pools:SlotPool[]=[];
 const warn=(key:string,message:string)=>{if(diagnostics.length<512)diagnostics.push({severity:"warning",code:"FOUNDRY_SLOT_REVIEW",path:"foundry/system/spells/"+key,message});};
 function add(kind:"slot"|"pact",level:number,rawKey:string){
  const pool=baseline.get(kind+"-"+level),row=obj(stored[rawKey]),override=row.override,explicit=override!==undefined&&override!==null;
  const max=explicit?number(override):pool?.max??null,current=number(row.value);
  if(max===0&&(current===null||current===0))return;
  if(max===null&&!pool&&!explicit&&(current===null||current===0))return;
  if(max===null)warn(rawKey,"Slot capacity unavailable; review the stored maximum before play.");
  if(current===null||max!==null&&current>max)warn(rawKey,"Current slot count absent or outside capacity; no full/empty count inferred.");
  pools.push({kind,level,max,current:max!==null&&current!==null&&current<=max?current:null,origin:explicit?"override":"progression"});
 }
 for(let level=1;level<=9;level++)add("slot",level,"spell"+level);
 const pact=[...baseline.values()].find(p=>p.kind==="pact"),pactRow=obj(stored.pact),explicitLevel=number(pactRow.level);
 if(pact)add("pact",pact.level,"pact");
 else if((number(pactRow.override)??0)>0||(number(pactRow.value)??0)>0){
  if(explicitLevel!==null&&explicitLevel>=1&&explicitLevel<=5)add("pact",explicitLevel,"pact");
  else warn("pact","Pact slot level unavailable; use reviewed slot correction.");
 }
 return {version:1,pools};
}
export function sessionSlots(profile:SlotProfile):SessionResource[]{
 return profile.pools.flatMap(p=>p.max!==null&&p.current!==null?[{id:slotId(p),name:(p.kind==="pact"?"Pact slot ":"Spell slot ")+p.level,kind:p.kind,level:p.level,max:p.max,current:p.current,reset:p.kind==="pact"?"short" as const:"long" as const,visibility:"player" as const}]:[]);
}
