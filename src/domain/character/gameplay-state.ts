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
