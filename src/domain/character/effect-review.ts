import type {CharacterRecord,CharacterSource} from "./contracts.ts";
import {parseCharacterJson} from "./importer.ts";
import {modifierTargets} from "./reviewed-modifiers.ts";
import {numericFormula} from "./numeric-formula.ts";
import {sourceNumericReferences} from "./formula-pools.ts";
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const rows=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const short=(v:unknown,max=256)=>typeof v==="string"?v.replace(/[<>\r\n\t]/g," ").trim().slice(0,max):typeof v==="number"&&Number.isFinite(v)?String(v):"";
export interface EffectReview {id:string;label:string;key:string;mode:string;formula:string;target:string|null;amount:number|null;disabled:boolean;context:string}
/** Owner-only source inspection. Never interprets Foundry predicates or copies effects as enabled rules. */
export function effectReview(record:CharacterRecord,source:CharacterSource):EffectReview[]{
 if(record.origin!=="foundry")return [];
 let root:Record<string,unknown>;try{root=obj(parseCharacterJson(new TextEncoder().encode(record.original)));}catch{return [];}
 const allowed=new Set(modifierTargets(source)),refs=sourceNumericReferences(source),out:EffectReview[]=[];
 function scan(parent:Record<string,unknown>,scope:string,owner:string){
  for(const [ei,raw] of rows(parent.effects).entries()){
   const e=obj(raw),system=obj(e.system),changes=Array.isArray(system.changes)?system.changes:rows(e.changes);
   for(const [ci,rawChange] of changes.entries()){
    if(out.length>=256)return;
    const c=obj(rawChange),key=short(c.key),mode=short(c.type??c.mode),formula=short(c.value);
    const ac=key==="system.attributes.ac.bonus"?"ac":key==="system.attributes.init.bonus"?"initiative":null;
    const movement=/^system\.attributes\.movement\.(walk|fly|swim|climb|burrow)$/.exec(key);
    const target=ac??(movement?"movement:"+movement[1]:null);
    const amount=numericFormula(formula,refs);
    const compatible=target!==null&&allowed.has(target)&&(mode==="add"||mode==="2")&&amount!==null&&Math.abs(amount)<=10000;
    const conditions=system.conditions!==undefined||c.conditions!==undefined||e.transfer!==undefined;
    out.push({id:scope+"-"+ei+"-"+ci,label:(owner+" · "+(short(e.name)||"Effect")).slice(0,256),key,mode,formula,target:compatible?target:null,amount,disabled:e.disabled===true,context:conditions?"Check conditions, transfer and suppression":"Check applicability and suppression"});
   }
  }
 }
 scan(root,"actor","Actor");
 for(const [i,raw] of rows(root.items).entries()){if(out.length>=256)break;const item=obj(raw);scan(item,"item-"+i,short(item.name)||"Item");}
 return out;
}
