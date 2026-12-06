import type {CharacterSession} from "./contracts.ts";
import type {PlayState} from "./play-contracts.ts";
import {arr,exact,id,invalid,num,bounded} from "./validate.ts";
import {adjustHp} from "./hp.ts";
export interface ShortRestSelection{hitDice:{id:string;amount:number}[];healing:number}
const p="rest/selection";
export function validateShortRestSelection(raw:unknown):ShortRestSelection{
 const x=exact(raw,["hitDice","healing"],p),hitDice=arr(x.hitDice,p,20).map(v=>{const row=exact(v,["id","amount"],p);return {id:id(row.id,p),amount:num(row.amount,p,1,20)};});
 if(new Set(hitDice.map(d=>d.id)).size!==hitDice.length)invalid(p,"Duplicate hit dice class");
 return {hitDice,healing:bounded(x.healing,p)};
}
/** Preflight against confirmed values; no dice are rolled by the application.
 * Recovery from rest is handled afterward in the existing canonical rest reducer. */
export function applyShortRestSelection(hp:CharacterSession["hp"],play:PlayState|undefined,raw:unknown){
 const selected=validateShortRestSelection(raw),nextHp={...hp},nextPlay=play?structuredClone(play):undefined,changes:string[]=[];
 if(selected.healing>0||selected.hitDice.length){
  if(hp.current===null||hp.max===null||hp.current<1)invalid(p,"Short-rest healing requires known positive HP and maximum");
  if(selected.hitDice.length&&!nextPlay)invalid(p,"Hit dice unavailable");
  for(const cost of selected.hitDice){const pool=nextPlay?.hitDice.find(d=>d.id===cost.id);if(!pool||pool.current<cost.amount)invalid(p,"Insufficient or unknown hit dice");changes.push(pool.name+" hit dice "+pool.current+" → "+(pool.current-cost.amount));pool.current-=cost.amount;}
  if(selected.healing>0){const healed=adjustHp({current:hp.current,max:hp.max,temp:hp.temp},selected.healing,"heal");nextHp.current=healed.current;changes.push("HP "+hp.current+" → "+healed.current);}
 }
 return {hp:nextHp,play:nextPlay,changes};
}
