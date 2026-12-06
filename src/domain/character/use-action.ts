import type {CharacterRecord,CharacterSession,PlayerSheetDTO} from "./contracts.ts";
import type {PlayState} from "./play-contracts.ts";
import {characterViewSource,characterDetails} from "./importer.ts";
import {activityResourceId} from "./foundry-details.ts";
import {arr,exact,id,invalid,nullable,num,bool} from "./validate.ts";

/** Explicit table-adjudicated use. No roll, arbitrary formula, or implicit cost.
 * Pool identities are canonical source IDs, not transport UUIDs or labels. */
export interface UseAction {kind:"use";entryId:string;activityId:string|null;slotId:string|null;costs:{id:string;amount:number}[];consumeItem:boolean;startConcentration:boolean}
export interface UseContext {
 entries:{id:string;kind:string;activities:readonly {id:string}[];concentration?:boolean|null}[];
 spells:{id:string;level:number}[];
 inventory:{id:string;quantity:number}[];
 pools:{id:string;name:string;kind:string;current:number;level?:number;itemId?:string;activityId?:string}[];
 play:PlayState;
}
const p="play/use";
export function validateUseAction(raw:unknown):UseAction{
 const a=exact(raw,["kind","entryId","activityId","slotId","costs","consumeItem","startConcentration"],p);
 if(a.kind!=="use")invalid(p,"Expected reviewed use");
 const costs=arr(a.costs,p,16).map(v=>{const x=exact(v,["id","amount"],p);return {id:id(x.id,p),amount:num(x.amount,p,1,1000000)};});
 if(new Set(costs.map(c=>c.id)).size!==costs.length)invalid(p,"Duplicate cost");
 return {kind:"use",entryId:id(a.entryId,p),activityId:nullable(a.activityId,v=>id(v,p)),slotId:nullable(a.slotId,v=>id(v,p)),costs,consumeItem:bool(a.consumeItem,p),startConcentration:bool(a.startConcentration,p)};
}
/** Preflight all costs before making any change. Caller checks authority and CAS. */
export function planUse(context:UseContext,raw:unknown){
 const a=validateUseAction(raw),entry=context.entries.find(e=>e.id===a.entryId),spell=context.spells.find(e=>e.id===a.entryId),item=context.inventory.find(e=>e.id===a.entryId);
 if(!entry&&!spell&&!item)invalid(p,"Unknown or unavailable entry");
 if(a.activityId!==null&&!entry?.activities.some(v=>v.id===a.activityId))invalid(p,"Unknown or unavailable activity");
 if(item&&item.quantity===0)invalid(p,"Item no longer available");
 const changes:{id:string;current:number}[]=[],labels:string[]=[];
 const spend=(pool:UseContext["pools"][number]|undefined,amount:number)=>{
  if(!pool||pool.current<amount||changes.some(c=>c.id===pool.id))invalid(p,"Insufficient, duplicate or unavailable resource");
  changes.push({id:pool.id,current:pool.current-amount});labels.push(pool.name+": "+pool.current+" → "+(pool.current-amount));
 };
 if(a.slotId!==null){
  const pool=context.pools.find(r=>r.id===a.slotId);
  if(!spell||spell.level===0||!pool||pool.kind!=="slot"&&pool.kind!=="pact"||pool.level===undefined||pool.level<spell.level)invalid(p,"Incompatible spell or pact slot");
  spend(pool,1);
 }
 for(const cost of a.costs){
  const pool=context.pools.find(r=>r.id===cost.id);
  if(!pool||pool.kind==="slot"||pool.kind==="pact")invalid(p,"Use a separate spell slot selection");
  const linked=pool.id==="uses-"+a.entryId||a.activityId!==null&&pool.id===activityResourceId(a.entryId,a.activityId);
  if(!linked||pool.itemId!==undefined&&pool.itemId!==a.entryId||pool.activityId!==undefined&&pool.activityId!==a.activityId)invalid(p,"Resource does not belong to selected entry/activity");
  spend(pool,cost.amount);
 }
 if(a.consumeItem&&(entry?.kind!=="consumable"||!item||item.quantity<1))invalid(p,"Only an available consumable can be consumed");
 if(a.startConcentration&&(!spell||entry?.concentration===false))invalid(p,"Concentration selection requires a compatible spell");
 const preparation=spell?context.play.spells.find(s=>s.id===spell.id)?.prepared:undefined;
 if(spell&&preparation===0&&a.slotId!==null)invalid(p,"Prepare the spell or use an explicitly tracked non-slot cost");
 if(!changes.length&&!a.consumeItem&&!a.startConcentration)invalid(p,"Select at least one confirmed state change");
 if(a.consumeItem)labels.push("Item quantity: "+item!.quantity+" → "+(item!.quantity-1));
 if(a.startConcentration)labels.push(context.play.concentration===true?"Replace existing concentration":"Start concentration");
 return {resources:changes,inventory:a.consumeItem?{id:a.entryId,quantity:item!.quantity-1}:null,concentration:a.startConcentration?true:null,labels};
}
function concentrationField(fields:readonly {label:string;value:string}[]):boolean|null{const value=fields.find(f=>f.label==="Concentration")?.value;return value==="Yes"?true:value==="No"?false:null;}
export function localUseContext(record:CharacterRecord,state:CharacterSession):UseContext{
 const c=characterViewSource(record);if(!state.play)invalid(p,"Play state unavailable");
 return {entries:(characterDetails(record)?.entries??[]).map(e=>({id:e.id,kind:e.kind,activities:e.activities,concentration:concentrationField(e.fields)})),spells:c.spells,inventory:c.items.map(i=>({id:i.id,quantity:state.inventory[i.id]!})),pools:state.resources,play:state.play};
}
export function publicUseContext(sheet:PlayerSheetDTO):UseContext{
 if(sheet.schemaVersion!==2||!sheet.play)invalid(p,"Canonical sheet use unavailable");
 return {entries:(sheet.details?.entries??[]).map(e=>({id:e.id,kind:e.kind,activities:e.activities,concentration:concentrationField(e.fields)})),spells:sheet.spells.flatMap(s=>s.id?[{id:s.id,level:s.level}]:[]),inventory:sheet.inventory.flatMap(i=>i.id?[{id:i.id,quantity:i.quantity}]:[]),pools:sheet.resources.flatMap(r=>r.sourceId?[{...r,id:r.sourceId}]:[]),play:sheet.play};
}
