import type {CharacterSource,CharacterDiagnostic,ResourceInput} from "./contracts.ts";
import {numericFormula,numericFormulaReferences,type NumericReferences} from "./numeric-formula.ts";
import {recordedUsesMaximum,recordedRecovery} from "./foundry-baselines.ts";
import {foundryItemVisibility,foundryActivityVisibility,activityResourceId} from "./foundry-details.ts";
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const read=(v:unknown,...keys:string[])=>keys.reduce<unknown>((a,k)=>obj(a)[k],v);
const rows=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const valid=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!["__proto__","constructor","prototype"].includes(v);
export function sourceNumericReferences(c:CharacterSource):Record<string,number|null>{
 const level=c.classes.reduce((n,r)=>n+r.level,0);
 const references:Record<string,number|null>={"@prof":level?2+Math.floor((level-1)/4):null,"@details.level":level||null};
 for(const [ability,score] of Object.entries(c.abilities)){references["@abilities."+ability+".value"]=score;references["@abilities."+ability+".mod"]=score===null?null:Math.floor((score-10)/2);}
 return references;
}
export function refsFor(expression:unknown,base:NumericReferences,items:unknown[]):NumericReferences{
 const result={...base};if(typeof expression!=="string")return result;
 for(const key of numericFormulaReferences(expression)??[]){if(/^@classes\.[a-z0-9-]+\.levels$/.test(key)||/^@scale\.[a-z0-9-]+\.[a-z0-9-]+$/.test(key))result[key]=recordedUsesMaximum(key,items);}
 return result;
}
/** Only adds missing pools from exact source references; existing normalized
 * capacities and historical import modes stay untouched. */
export function extendNumericFormulaPools(raw:unknown,source:CharacterSource,diagnostics:CharacterDiagnostic[]):CharacterSource{
 const items=rows(read(raw,"items")),base=sourceNumericReferences(source),resources=source.resources.map(r=>({...r})),ids=new Set(resources.map(r=>r.id));
 const resolved=new Set<string>();
 const add=(id:string,name:unknown,uses:unknown,visibility:ResourceInput["visibility"],path:string,kind:ResourceInput["kind"]="charge")=>{
  if(!valid(id)||ids.has(id)||resources.length>=512||typeof name!=="string"||!name.trim()||name.length>256||/[<>\r\n\t]/.test(name))return;
  const row=obj(uses);if(row.max==null||row.max==="")return;
  const max=numericFormula(row.max,refsFor(row.max,base,items));
  const spent=kind==="custom"?null:numericFormula(row.spent,{});
  const current=kind==="custom"?numericFormula(row.value,{}):max!==null&&spent!==null?max-spent:null;
  if(max===null||max<0||current===null||current<0||current>max)return;
  const reset=kind==="custom"?row.sr===true?"short":row.lr===true?"long":"none":recordedRecovery(row.recovery);
  resources.push({id,name,kind,max,current,reset,visibility});ids.add(id);resolved.add(path);
 };
 for(const [i,rawItem] of items.entries()){
  const item=obj(rawItem),key=item._id;if(!valid(key)||typeof item.name!=="string")continue;
  const visibility=foundryItemVisibility(item),path="foundry/items/"+i;
  if(["weapon","equipment","consumable","tool","loot","container","backpack","feat","spell"].includes(String(item.type)))add("uses-"+key,item.name,read(item,"system","uses"),visibility,path+"/uses");
  for(const [aid,rawActivity] of Object.entries(obj(read(item,"system","activities")))){
   const a=obj(rawActivity),activity=a._id??aid;if(!valid(activity))continue;
   const pool=activityResourceId(key,activity);if(!pool)continue;
   const name=(item.name+" — "+(typeof a.name==="string"&&a.name.trim()?a.name:typeof a.type==="string"?a.type:"Activity")).slice(0,256);
   add(pool,name,a.uses,foundryActivityVisibility(a,visibility,true),path+"/activities/"+activity+"/uses");
  }
 }
 for(const key of ["primary","secondary","tertiary"]){const row=obj(read(raw,"system","resources",key));add("resource-"+key,typeof row.label==="string"&&row.label.trim()?row.label:key,row,"player","foundry/resources/"+key,"custom");}
 for(let i=diagnostics.length-1;i>=0;i--){const path=diagnostics[i]!.path;if([...resolved].some(p=>path===p||path===p+"/max"||path===p+"/spent"||path===p+"/value"))diagnostics.splice(i,1);}
 for(const path of resolved)if(diagnostics.length<512)diagnostics.push({severity:"warning",code:"FOUNDRY_NUMERIC_FORMULA",path,message:"Capacity normalized from bounded arithmetic and exact stored references. Verify effects or later changes in Foundry."});
 return {...source,resources};
}
