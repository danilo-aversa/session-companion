import type {PlayState} from "./play-contracts.ts";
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
