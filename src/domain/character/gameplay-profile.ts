import {foundryHealth} from "./foundry-health.ts";
import {foundrySpellMethod} from "./foundry-casting.ts";
import {buildActivityRules,validateActivityRules,type ActivityStatRule} from "./activity-stats.ts";
import type {CharacterSource,PlayerSheetDTO} from "./contracts.ts";
import {activityResourceId} from "./foundry-details.ts";
import {numericFormula} from "./numeric-formula.ts";
import {sourceNumericReferences,refsFor} from "./formula-pools.ts";
import {arr,exact,id,invalid,nullable,num,bool,choice,unique} from "./validate.ts";
export const SPELL_METHODS=["spell","pact","atwill","innate","ritual","unknown"] as const;
export type SpellMethod=typeof SPELL_METHODS[number];
export interface GameplayCost {kind:"pool"|"item";id:string;amount:number}
export interface ActivityCost {entryId:string;activityId:string;costs:GameplayCost[];unresolved:boolean;slot:"required"|"none"|"unknown"}
export type RestAmount=number|"all"|null;
export interface ResourceRecovery {poolId:string;short:RestAmount;long:RestAmount}
interface GameplayBase {attunementMax:number|null;hpBaseMax:number|null;methods:{id:string;method:SpellMethod}[];activities:ActivityCost[];depletion:{itemId:string;poolId:string}[];statistics:ActivityStatRule[]}
export type GameplayProfile=GameplayBase&({version:1;recovery?:never}|{version:2|3;recovery:ResourceRecovery[]});
const p="character/gameplay";
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const read=(v:unknown,...keys:string[])=>keys.reduce<unknown>((a,k)=>obj(a)[k],v);
const rows=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
export function validateGameplayProfile(raw:unknown):GameplayProfile{
 const x=exact(raw,["version","attunementMax","hpBaseMax","methods","activities","depletion","statistics"],p,["recovery"]);if(x.version!==1&&x.version!==2&&x.version!==3||Object.hasOwn(x,"recovery")!==(x.version===2||x.version===3))invalid(p,"Unsupported gameplay profile");
 const amount=(v:unknown):RestAmount=>v==="all"?v:nullable(v,v=>num(v,p,1,1000000));
 const recovery=x.version===2||x.version===3?arr(x.recovery,p,512).map((v):ResourceRecovery=>{const r=exact(v,["poolId","short","long"],p),short=amount(r.short),long=amount(r.long);if(short===null&&long===null)invalid(p,"Empty recovery rule");return {poolId:id(r.poolId,p),short,long};}):undefined;
 if(recovery&&new Set(recovery.map(r=>r.poolId)).size!==recovery.length)invalid(p,"Duplicate resource recovery");
 const methods=unique(arr(x.methods,p,512).map(v=>{const r=exact(v,["id","method"],p);return {id:id(r.id,p),method:choice(r.method,SPELL_METHODS,p)};}),p);
 const activities=arr(x.activities,p,256).map((v):ActivityCost=>{const r=exact(v,["entryId","activityId","costs","unresolved","slot"],p),costs=arr(r.costs,p,16).map((v):GameplayCost=>{const c=exact(v,["kind","id","amount"],p);return {kind:choice(c.kind,["pool","item"] as const,p),id:id(c.id,p),amount:num(c.amount,p,1,1000000)};});
  if(new Set(costs.map(c=>c.kind+":"+c.id)).size!==costs.length)invalid(p,"Duplicate linked cost");return {entryId:id(r.entryId,p),activityId:id(r.activityId,p),costs,unresolved:bool(r.unresolved,p),slot:choice(r.slot,["required","none","unknown"] as const,p)};});
 if(new Set(activities.map(a=>a.entryId+":"+a.activityId)).size!==activities.length)invalid(p,"Duplicate activity costs");
 const depletion=arr(x.depletion,p,512).map(v=>{const r=exact(v,["itemId","poolId"],p),itemId=id(r.itemId,p),poolId=id(r.poolId,p);if(poolId!=="uses-"+itemId)invalid(p,"Depletion pool must belong to item");return {itemId,poolId};});
 if(new Set(depletion.map(d=>d.itemId)).size!==depletion.length)invalid(p,"Duplicate depletion item");
 return {...(recovery?{version:x.version===3?3 as const:2 as const,recovery}:{version:1 as const}),attunementMax:nullable(x.attunementMax,v=>num(v,p,0,100)),hpBaseMax:nullable(x.hpBaseMax,v=>num(v,p,0,1000000)),methods,activities,depletion,statistics:validateActivityRules(x.statistics)};
}
export function validateSourceGameplay(raw:unknown,source:CharacterSource):GameplayProfile{
 const profile=validateGameplayProfile(raw);
 if(profile.statistics.some(r=>!source.details?.entries.some(e=>e.id===r.entryId&&e.activities.some(a=>a.id===r.activityId))||r.classId!==null&&!source.classes.some(c=>c.id===r.classId)))invalid(p,"Unknown activity statistic identity");
 if(profile.depletion.some(d=>!source.items.some(i=>i.id===d.itemId)||!source.resources.some(r=>r.id===d.poolId&&r.max>0)))invalid(p,"Unknown or invalid depletion pool");
 if(profile.recovery?.some(r=>!source.resources.some(s=>s.id===r.poolId)))invalid(p,"Unknown resource recovery identity");
 if(profile.methods.some(m=>!source.spells.some(s=>s.id===m.id)))invalid(p,"Unknown spell method identity");
 for(const a of profile.activities){if(!source.details?.entries.some(e=>e.id===a.entryId&&e.activities.some(x=>x.id===a.activityId)))invalid(p,"Unknown activity identity");
  for(const c of a.costs)if(c.kind==="item"?!source.items.some(i=>i.id===c.id):!source.resources.some(r=>r.id===c.id)&&!source.slotProfile?.pools.some(r=>r.kind+"-"+r.level===c.id&&r.max!==null&&r.current!==null))invalid(p,"Unknown linked cost identity");}
 return profile;
}
/** Only unambiguous rest policies, never dice or arbitrary scripts.
 * Fixed short-rest refill requires explicit full long-rest recovery.
 * Fixed long-rest-only refill has no short-rest side effect. */
export function recordedResourceRecovery(raw:unknown,refs:ReturnType<typeof sourceNumericReferences>,items:unknown[],castingV3=false):Omit<ResourceRecovery,"poolId">|null{
 const policies=rows(raw).map(obj),short=policies.filter(r=>r.period==="sr"),long=policies.filter(r=>r.period==="lr");
 if(castingV3){
  // Standard Foundry rest periods: short=[sr], long=[lr,sr].
  // Only deterministic positive recovery or recoverAll; a long profile
  // takes precedence, never add both or fall back from an unresolved lr.
  if(short.length>1||long.length>1||!policies.length||policies.length!==short.length+long.length)return null;
  const amount=(r:Record<string,unknown>):RestAmount=>{if(r.type==="recoverAll")return "all";if(r.type!=="formula")return null;const n=numericFormula(r.formula,refsFor(r.formula,refs,items));return n!==null&&n>0?n:null;};
  const sr=short[0]?amount(short[0]):null,lr=long[0]?amount(long[0]):sr;
  if(short.length&&sr===null||long.length&&lr===null)return null;
  return {short:sr,long:lr};
 }
 if(short.length>1||long.length!==1||policies.length!==short.length+long.length)return null;
 const value=(r:Record<string,unknown>):RestAmount=>{if(r.type==="recoverAll")return "all";if(r.type!=="formula")return null;const n=numericFormula(r.formula,refsFor(r.formula,refs,items));return n!==null&&n>0?n:null;};
 const lr=value(long[0]!);
 if(short.length===0)return typeof lr==="number"?{short:null,long:lr}:null;
 const sr=value(short[0]!);
 if(lr!=="all"||sr===null)return null;
 return {short:sr,long:lr};
}
function buildResourceRecovery(items:Record<string,unknown>[],source:CharacterSource,refs:ReturnType<typeof sourceNumericReferences>,castingV3=false):ResourceRecovery[]{
 const ids=new Set(source.resources.map(r=>r.id)),result=new Map<string,ResourceRecovery>();
 const add=(poolId:string|null,raw:unknown)=>{if(!poolId||!ids.has(poolId)||result.has(poolId))return;const rule=recordedResourceRecovery(raw,refs,items,castingV3);if(rule)result.set(poolId,{poolId,...rule});};
 for(const item of items){if(typeof item._id!=="string")continue;
  add("uses-"+item._id,read(item,"system","uses","recovery"));
  for(const [key,a] of Object.entries(obj(read(item,"system","activities")))){const aid=read(a,"_id")??key;if(typeof aid==="string")add(activityResourceId(item._id,aid),read(a,"uses","recovery"));}
 }
 return [...result.values()];
}
/** Import exact actor-local references only. Unsupported/scaled/ambiguous targets
 * remain explicitly unresolved, never executed or resolved through external UUIDs. */
export function buildGameplayProfile(raw:unknown,source:CharacterSource,extendedReferences=false,castingV3=false):GameplayProfile{
 const items=rows(read(raw,"items")).map(obj),index=new Map(items.map(i=>[i._id,i])),refs=sourceNumericReferences(source);
 const max=read(raw,"system","attributes","attunement","max"),effects=[...rows(read(raw,"effects")),...items.flatMap(i=>rows(i.effects).filter(e=>read(e,"transfer")===true))],uncertain=effects.some(e=>read(e,"disabled")!==true&&rows(read(e,"system","changes")).some(c=>String(read(c,"key")).startsWith("system.attributes.attunement"))),attunementMax=!uncertain&&typeof max==="number"&&Number.isSafeInteger(max)&&max>=0&&max<=100?max:null;
 const methods=source.spells.map(s=>{const v=castingV3?foundrySpellMethod(index.get(s.id)):read(index.get(s.id),"system","method");return {id:s.id,method:SPELL_METHODS.includes(v as SpellMethod)?v as SpellMethod:"unknown" as const};});
 const activities:ActivityCost[]=[];
 for(const entry of source.details?.entries??[]){
  const rawItem=index.get(entry.id);
  for(const activity of entry.activities){
   if(activities.length>=256)break;
   const a=Object.entries(obj(read(rawItem,"system","activities"))).find(([key,v])=>(read(v,"_id")??key)===activity.id)?.[1];
   const targets=rows(read(a,"consumption","targets")),slotFlag=read(a,"consumption","spellSlot"),slot=entry.kind==="spell"&&slotFlag===true?"required":entry.kind==="spell"&&slotFlag===false?"none":"unknown";if(!targets.length&&slot==="unknown")continue;
   const costs=new Map<string,GameplayCost>();let unresolved=false;
   for(const v of targets){
    const t=obj(v),target=t.target,kind=t.type,scale=obj(t.scaling);
    if(scale.mode!=null&&scale.mode!==""||scale.formula!=null&&scale.formula!==""){unresolved=true;continue;}
    const amount=numericFormula(t.value,extendedReferences?refsFor(t.value,refs,items):refs);if(amount===null||amount<1){unresolved=true;continue;}
    let c:GameplayCost|undefined;
    if(kind==="activityUses"){const key=extendedReferences&&target!=null&&target!==""&&target!==activity.id?null:activityResourceId(entry.id,activity.id);if(key&&source.resources.some(r=>r.id===key))c={kind:"pool",id:key,amount};}
    else if(kind==="itemUses"){const key=target==null||target===""?entry.id:target;if(typeof key==="string"&&index.has(key)&&source.resources.some(r=>r.id==="uses-"+key))c={kind:"pool",id:"uses-"+key,amount};}
    else if(kind==="material"&&typeof target==="string"&&source.items.some(i=>i.id===target))c={kind:"item",id:target,amount};
    else if(kind==="attribute"&&typeof target==="string"){const m=/^resources\.(primary|secondary|tertiary)\.value$/.exec(target);if(m&&source.resources.some(r=>r.id==="resource-"+m[1]))c={kind:"pool",id:"resource-"+m[1],amount};}
    else if(kind==="spellSlots"&&typeof target==="string"&&/^[1-9]$/.test(target)){const key="slot-"+target;if(source.slotProfile?.pools.some(r=>r.kind==="slot"&&r.level===Number(target)&&r.max!==null&&r.current!==null))c={kind:"pool",id:key,amount};}
    if(!c){unresolved=true;continue;}
    const key=c.kind+":"+c.id,prior=costs.get(key),total=(prior?.amount??0)+c.amount;
    if(total>1000000||!prior&&costs.size>=16){unresolved=true;continue;}costs.set(key,{...c,amount:total});
   }
   activities.push({entryId:entry.id,activityId:activity.id,costs:[...costs.values()],unresolved,slot});
  }
 }
 const depletion=source.items.flatMap(i=>read(index.get(i.id),"system","uses","autoDestroy")===true&&source.resources.some(r=>r.id==="uses-"+i.id&&r.max>0)?[{itemId:i.id,poolId:"uses-"+i.id}]:[]);
 return validateSourceGameplay({...(extendedReferences?{version:castingV3?3:2,recovery:buildResourceRecovery(items,source,refs,castingV3)}:{version:1}),attunementMax,hpBaseMax:foundryHealth(raw).base,methods,activities,depletion,statistics:buildActivityRules(raw,source,castingV3)},source);
}
/** Public subset only after bounded details and base rows are selected. No omitted
 * or private source target IDs/names; the owner still adjudicates missing costs. */
export function projectGameplay(profile:GameplayProfile,sheet:PlayerSheetDTO):GameplayProfile{
 const spells=new Set(sheet.spells.map(s=>s.id)),items=new Set(sheet.inventory.map(i=>i.id)),pools=new Set(sheet.resources.map(r=>r.sourceId));
 const methods=profile.methods.filter(m=>spells.has(m.id)),activities=profile.activities.flatMap(a=>{
  if(!sheet.details?.entries.some(e=>e.id===a.entryId&&e.activities.some(x=>x.id===a.activityId)))return [];
  const costs=a.costs.filter(c=>c.kind==="item"?items.has(c.id):pools.has(c.id));
  return [{...a,costs,unresolved:a.unresolved||costs.length!==a.costs.length}];
 });
 return {...(profile.version!==1?{version:profile.version,recovery:profile.recovery.filter(r=>pools.has(r.poolId))}:{version:1 as const}),attunementMax:profile.attunementMax,hpBaseMax:profile.hpBaseMax,methods,activities,depletion:profile.depletion.filter(d=>items.has(d.itemId)&&pools.has(d.poolId)),statistics:[]};
}
