import type {PlayState} from "./play-contracts.ts";
import type {ResourceRecovery} from "./gameplay-profile.ts";
import {invalid} from "./validate.ts";
/** A zero-quantity item cannot remain equipped or attuned after explicit removal.
 * Preserve old imported/reopened state; only normalize on a new inventory mutation. */
export function clearEmptyGear(play:PlayState,id:string,quantity:number){if(quantity!==0)return;const gear=play.gear.find(g=>g.id===id);if(!gear)return;if(gear.equipped!==null)gear.equipped=false;if(gear.attuned!==null)gear.attuned=false;}
export function validateGearChange(play:PlayState,inventory:Readonly<Record<string,number>>,max:number|null,action:Record<string,unknown>){
 if(action.value!==true)return;
 const key=action.id;if(typeof key!=="string"||!Object.hasOwn(inventory,key)||inventory[key]===0)invalid("play/gear","Item is not available in inventory");
 if(action.field!=="attuned"||max===null||play.gear.some(g=>g.id===key&&g.attuned===true))return;
 const count=play.gear.filter(g=>g.attuned===true&&(inventory[g.id]??0)>0).length;
 if(count>=max)invalid("play/gear","Attunement capacity reached; end another attunement or review the source limit");
}

/** Recognized condition names only; custom labels never imply a combat outcome. */
export const DND_CONDITIONS=["Blinded","Charmed","Deafened","Frightened","Grappled","Incapacitated","Invisible","Paralyzed","Petrified","Poisoned","Prone","Restrained","Stunned","Unconscious","Antimagic"] as const;
const incap=new Set(["incapacitated","paralyzed","petrified","stunned","unconscious"]);
export function hasIncapacity(names:readonly string[]){return names.some(n=>incap.has(n.trim().toLowerCase()));}
export function validateConcentrationStart(names:readonly string[]){if(hasIncapacity(names))invalid("play/concentration","An incapacitating condition must end before concentrating");}
export function endIncompatibleConcentration(play:PlayState|undefined,names:readonly string[]){if(play&&hasIncapacity(names))play.concentration=false;}
export function clearDeathSavesAfterHealing(play:PlayState|undefined,before:number|null,after:number|null){
 if(play&&before===0&&after!==null&&after>0)play.death={success:0,failure:0};
}
export function standardConditionName(name:string){const value=name.trim().toLowerCase();return DND_CONDITIONS.find(c=>c.toLowerCase()===value)??name.trim();}

/** Preparation is only mutable for leveled spells with a preparation-capable method. Unknown legacy methods remain manually editable. */
export function preparationEditable(method:string|undefined,level:number|undefined){return level!==0&&method!=="atwill"&&method!=="innate"&&method!=="ritual";}
export function validatePreparationChange(spells:readonly {id?:string;level:number}[],methods:readonly {id:string;method:string}[],action:Record<string,unknown>){const spell=spells.find(s=>s.id===action.id);if(!spell||!preparationEditable(methods.find(m=>m.id===spell.id)?.method,spell.level))invalid("play/preparation","This casting method or spell level does not support preparation");}

/** Depleted stack pools remain stable archive rows, but never regenerate charges for a missing item. */
export function emptyDepletionPool(poolId:string,depletion:readonly {itemId:string;poolId:string}[],quantity:(id:string)=>number|undefined){const link=depletion.find(d=>d.poolId===poolId);return !!link&&quantity(link.itemId)===0;}
export function recoveredPoolCurrent(pool:{current:number;max:number;reset:string},rest:"short"|"long",missingItem=false,rule?:ResourceRecovery){if(missingItem)return 0;if(rule){const amount=rule[rest];return amount==="all"?pool.max:amount===null?pool.current:Math.min(pool.max,pool.current+amount);}return pool.reset==="short"||rest==="long"&&(pool.reset==="long"||pool.reset==="short-one-long")?pool.max:pool.reset==="short-one-long"&&rest==="short"?Math.min(pool.max,pool.current+1):pool.current;}
export function recoveryLabel(reset:string,rule?:ResourceRecovery){
 if(!rule)return reset==="none"?"Manual":reset==="short"?"Short rest":reset==="short-one-long"?"+1 short / full long":"Long rest";
 const label=(amount:ResourceRecovery["short"],rest:string)=>amount===null?"":(amount==="all"?"Full":("+"+amount))+" "+rest;
 return [label(rule.short,"short"),label(rule.long,"long")].filter(Boolean).join(" / ");
}
