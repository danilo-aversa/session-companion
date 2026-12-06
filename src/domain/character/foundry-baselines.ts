/** Closed, source-backed D&D 2024 normalizations. No general formula evaluator. */
import type {CharacterSource,ResourceInput,SpellInput,CharacterDiagnostic,RecoveryPolicy} from "./contracts.ts";
import {foundryItemVisibility,foundryActivityVisibility,activityResourceId} from "./foundry-details.ts";
import {resolveFoundryCastingClass} from "./foundry-casting.ts";
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const read=(v:unknown,...keys:string[])=>keys.reduce<unknown>((a,k)=>obj(a)[k],v);
const array=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
function integer(v:unknown,min:number,max:number):number|null{
 const n=typeof v==="string"&&/^-?(0|[1-9][0-9]{0,6})$/.test(v)?Number(v):v;
 return typeof n==="number"&&Number.isSafeInteger(n)&&n>=min&&n<=max?n:null;
}
function bonus(v:unknown):number|null{return v==null||v===""?0:integer(v,-10000,10000);}
function classByIdentifier(items:unknown[],identifier:string):Record<string,unknown>|null{
 const matches=items.map(obj).filter(x=>x.type==="class"&&read(x,"system","identifier")===identifier);
 return matches.length===1?matches[0]!:null;
}
/** Only explicit advancement choices; unknown changes to HP/Con or half-health prevent normalization. */
export function recordedHpMaximum(actor:unknown):number|null{
 const root=obj(actor),system=obj(root.system),hp=obj(read(system,"attributes","hp"));
 if(hp.max!==null&&hp.max!==undefined)return null;
 if(hp.tempmax!=null&&hp.tempmax!==0)return null;
 const con=integer(read(system,"abilities","con","value"),1,30);
 if(con===null)return null;const mod=Math.floor((con-10)/2);
 const per=bonus(read(hp,"bonuses","level")),overall=bonus(read(hp,"bonuses","overall"));
 if(per===null||overall===null)return null;
 const items=array(root.items),classes=items.map(obj).filter(x=>x.type==="class");
 if(!classes.length)return null;
 const effects=[...array(root.effects),...items.flatMap(item=>array(read(item,"effects")).filter(e=>read(e,"transfer")===true))];
 for(const raw of effects){const e=obj(raw);if(e.disabled===true)continue;
  const statuses=array(e.statuses);if(statuses.some(s=>s==="halfHealth"||s==="half-health"))return null;
  const changes=read(e,"system","changes")??e.changes;
  if(!Array.isArray(changes))return null;
  for(const rawChange of changes){const key=read(rawChange,"key");if(typeof key!=="string"||/^system\.(?:abilities(?:\.con(?:\.|$)|$)|attributes(?:\.hp(?:\.|$)|$))/.test(key)||key.startsWith("flags.dnd5e"))return null;}
 }
 let total=0,level=0;
 for(const cls of classes){
  const n=integer(read(cls,"system","levels"),1,20),die=/^d(6|8|10|12)$/.exec(String(read(cls,"system","hd","denomination")));
  if(n===null||!die)return null;const face=Number(die[1]);
  const advances=Object.values(obj(read(cls,"system","advancement"))).map(obj).filter(x=>x.type==="HitPoints");
  if(advances.length!==1)return null;const choices=obj(advances[0]!.value);
  if(Object.keys(choices).length!==n)return null;
  for(let l=1;l<=n;l++){const choice=choices[String(l)],base=choice==="max"?face:choice==="avg"?face/2+1:integer(choice,1,face);if(base===null)return null;total+=Math.max(1,base+mod);}
  level+=n;
 }
 const result=total+per*level+overall;
 return level<=20&&result>=0&&result<=1000000?result:null;
}
/** A tiny closed grammar: literal, class level reference with integer multiplier, or numeric advancement scale. */
export function recordedUsesMaximum(raw:unknown,items:unknown[]):number|null{
 const literal=integer(raw,0,1000000);if(literal!==null)return literal;
 if(typeof raw!=="string"||raw.length>256)return null;
 const classRef=/^(?:(0|[1-9][0-9]{0,5})\s*\*\s*)?@classes\.([a-z0-9-]+)\.levels$/.exec(raw);
 if(classRef){const cls=classByIdentifier(items,classRef[2]!),level=integer(read(cls,"system","levels"),1,20),mult=classRef[1]===undefined?1:Number(classRef[1]);return level!==null?integer(mult*level,0,1000000):null;}
 const scaleRef=/^@scale\.([a-z0-9-]+)\.([a-z0-9-]+)$/.exec(raw);if(!scaleRef)return null;
 const cls=classByIdentifier(items,scaleRef[1]!),level=integer(read(cls,"system","levels"),1,20);
 if(level===null)return null;
 const scales=Object.values(obj(read(cls,"system","advancement"))).filter(a=>read(a,"type")==="ScaleValue"&&read(a,"configuration","identifier")===scaleRef[2]&&read(a,"configuration","type")==="number");
 if(scales.length!==1)return null;
 const rows=Object.entries(obj(read(scales[0],"configuration","scale"))).map(([k,v])=>({level:integer(k,1,20),value:integer(read(v,"value"),0,1000000)}));
 if(rows.some(r=>r.level===null||r.value===null))return null;
 const selected=rows.filter(r=>r.level!<=level).sort((a,b)=>b.level!-a.level!)[0];return selected?.value??null;
}
export function recordedRecovery(raw:unknown):RecoveryPolicy{
 const rows=array(raw).map(obj);
 if(rows.length===1&&rows[0]!.type==="recoverAll"){if(rows[0]!.period==="lr")return "long";if(rows[0]!.period==="sr")return "short";}
 if(rows.length===2&&rows.some(r=>r.period==="lr"&&r.type==="recoverAll")&&rows.some(r=>r.period==="sr"&&r.type==="formula"&&integer(r.formula,1,1)===1))return "short-one-long";
 return "none";
}
export function recordedSpellClass(raw:unknown,items:unknown[],extended=false):string|null{
 if(extended)return resolveFoundryCastingClass(raw,items,item=>foundryItemVisibility(item)==="player");
 const source=read(raw,"system","sourceItem");if(typeof source!=="string")return null;
 const m=/^class:([a-z0-9-]+)$/.exec(source);if(!m)return null;
 const cls=classByIdentifier(items,m[1]!);if(!cls||typeof cls._id!=="string"||foundryItemVisibility(cls)==="private")return null;
 return cls._id;
}
/** Extend v2 only; v1 normalization and its diagnostic order remain byte-compatible. */
export function extendRecordedBaselines(value:unknown,source:CharacterSource,diagnostics:CharacterDiagnostic[],preserveHp=false,castingV3=false):CharacterSource{
 const root=obj(value),items=array(root.items),warn=(path:string,message:string)=>{if(diagnostics.length<512)diagnostics.push({severity:"warning",code:"FOUNDRY_REVIEW_BASELINE",path,message});};
 const removeWarnings=(...paths:string[])=>{for(let i=diagnostics.length-1;i>=0;i--)if(paths.includes(diagnostics[i]!.path))diagnostics.splice(i,1);};
 const general=diagnostics.find(d=>d.path==="foundry");if(general)general.message="Source metadata retained; supported numeric baselines normalized. Runtime effects and arbitrary formulas are not executed. Review unresolved derived values.";
 let hp=source.hp;const maximum=recordedHpMaximum(root);
 if(!preserveHp&&hp.max===null&&maximum!==null&&(hp.current===null||hp.current<=maximum)){
  hp={...hp,max:maximum};
  removeWarnings("foundry/system/attributes/hp/max");
  warn("foundry/system/attributes/hp","Maximum HP normalized from stored class HitPoints advancement choices, Constitution and literal bonuses. Review runtime/module effects.");
 }
 const resources:ResourceInput[]=source.resources.map(r=>({...r}));
 const spells:SpellInput[]=source.spells.map(r=>({...r}));
 for(const [index,raw] of items.entries()){
  const x=obj(raw),key=x._id;if(typeof key!=="string")continue;
  const spell=spells.find(s=>s.id===key);if(spell){const classId=recordedSpellClass(x,items,castingV3);if(classId&&source.classes.some(c=>c.id===classId)){spell.classId=classId;removeWarnings("foundry/items/"+index+"/system/sourceItem");}}
  if(!["weapon","equipment","consumable","tool","loot","container","backpack","feat","spell"].includes(String(x.type)))continue;
  const u=obj(read(x,"system","uses")),max=recordedUsesMaximum(u.max,items),spent=max===null?null:integer(u.spent,0,max);
  if(max===null||spent===null||u.max===""||u.max==null)continue;
  const reset=recordedRecovery(u.recovery),id="uses-"+key,prior=resources.find(r=>r.id===id);
  if(prior){prior.reset=reset;if(reset!=="none")removeWarnings("foundry/items/"+index+"/uses/recovery");continue;}
  if(typeof x.name!=="string"||resources.length>=512)continue;
  resources.push({id,name:x.name,kind:"charge",max,current:max-spent,reset,visibility:foundryItemVisibility(x)});
  removeWarnings("foundry/items/"+index+"/uses/max","foundry/items/"+index+"/uses/spent");
  warn("foundry/items/"+index+"/uses","Maximum normalized from an explicit class level or numeric advancement scale reference; no general formula evaluation.");
 }
 return {...source,hp,spells,resources};
}

/** Independently tracked activity-use pools, never automatic activity consumption or dice. */
export function addActivityPools(value:unknown,source:CharacterSource,diagnostics:CharacterDiagnostic[],complete=false):CharacterSource{
 const items=array(read(value,"items")),resources=source.resources.map(r=>({...r}));
 for(const [i,raw] of items.entries()){
  const x=obj(raw),itemId=x._id;if(typeof itemId!=="string"||typeof x.name!=="string")continue;
  for(const [key,rawActivity] of Object.entries(obj(read(x,"system","activities")))){
   const a=obj(rawActivity),activityId=a._id??key;if(typeof activityId!=="string")continue;
   const poolId=activityResourceId(itemId,activityId);if(!poolId||resources.some(r=>r.id===poolId)||resources.length>=512){if(diagnostics.length<512)diagnostics.push({severity:"warning",code:"FOUNDRY_PARTIAL",path:"foundry/items/"+i+"/activities/uses",message:"Activity resource identity or capacity limit; original retained for review."});continue;}
   const u=obj(a.uses);if(u.max==null||u.max==="")continue;
   const max=recordedUsesMaximum(u.max,items),spent=max===null?null:integer(u.spent,0,max);
   if(max===null||spent===null){if(diagnostics.length<512)diagnostics.push({severity:"warning",code:"FOUNDRY_PARTIAL",path:"foundry/items/"+i+"/activities/"+activityId+"/uses",message:"Activity uses require reviewed numeric maximum and spent; formula not evaluated."});continue;}
   const name=(x.name+" — "+(typeof a.name==="string"&&a.name.trim()?a.name:typeof a.type==="string"?a.type:"Activity")).slice(0,256);
   if(/[<>\r\n\t]/.test(name))continue;
   resources.push({id:poolId,name,kind:"charge",max,current:max-spent,reset:recordedRecovery(u.recovery),visibility:foundryActivityVisibility(a,foundryItemVisibility(x),complete)});
  }
 }
 return {...source,resources};
}
