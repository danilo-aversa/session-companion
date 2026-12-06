import type {CharacterRecord,CharacterSession,PlayerSheetDTO} from "./contracts.ts";
import {validateConcentrationStart} from "./gameplay-state.ts";
import type {GameplayProfile,SpellMethod} from "./gameplay-profile.ts";
import type {PlayState} from "./play-contracts.ts";
import {characterViewSource,characterDetails} from "./importer.ts";
import {activityResourceId} from "./foundry-details.ts";
import {arr,exact,id,invalid,nullable,num,bool} from "./validate.ts";

/** Explicit table-adjudicated use. No roll, arbitrary formula, or implicit cost.
 * Pool identities are canonical source IDs, not transport UUIDs or labels. */
export interface UseAction {kind:"use";entryId:string;activityId:string|null;slotId:string|null;costs:{id:string;amount:number}[];consumeItem:boolean;startConcentration:boolean;items?:{id:string;amount:number}[];waiveSlot?:boolean}
export interface UseContext {
 entries:{id:string;kind:string;activities:readonly {id:string}[];concentration?:boolean|null}[];
 spells:{id:string;level:number}[];
 inventory:{id:string;quantity:number;name?:string}[];
 pools:{id:string;name:string;kind:string;current:number;max?:number;level?:number;itemId?:string;activityId?:string}[];
 play:PlayState;gameplay?:GameplayProfile;conditions?:readonly string[];
}
const p="play/use";
export function validateUseAction(raw:unknown):UseAction{
 const a=exact(raw,["kind","entryId","activityId","slotId","costs","consumeItem","startConcentration"],p,["items","waiveSlot"]);
 if(a.kind!=="use")invalid(p,"Expected reviewed use");
 const costs=arr(a.costs,p,16).map(v=>{const x=exact(v,["id","amount"],p);return {id:id(x.id,p),amount:num(x.amount,p,1,1000000)};});
 if(new Set(costs.map(c=>c.id)).size!==costs.length)invalid(p,"Duplicate cost");
 const items=Object.hasOwn(a,"items")?arr(a.items,p,16).map(v=>{const x=exact(v,["id","amount"],p);return {id:id(x.id,p),amount:num(x.amount,p,1,1000000)};}):undefined;
 if(items&&new Set(items.map(c=>c.id)).size!==items.length)invalid(p,"Duplicate material cost");
 return {...(items?{items}:{}),...(Object.hasOwn(a,"waiveSlot")?{waiveSlot:bool(a.waiveSlot,p)}:{}),kind:"use",entryId:id(a.entryId,p),activityId:nullable(a.activityId,v=>id(v,p)),slotId:nullable(a.slotId,v=>id(v,p)),costs,consumeItem:bool(a.consumeItem,p),startConcentration:bool(a.startConcentration,p)};
}
export function linkedActivityCost(context:UseContext,entryId:string,activityId:string|null){return context.gameplay?.activities.find(a=>a.entryId===entryId&&a.activityId===activityId);}
export function spellMethod(context:UseContext,id:string):SpellMethod{return context.gameplay?.methods.find(m=>m.id===id)?.method??"unknown";}
export function slotUseAllowed(context:UseContext,id:string,activityId:string|null=null){const method=spellMethod(context,id);return method!=="atwill"&&method!=="ritual"&&method!=="innate"&&linkedActivityCost(context,id,activityId)?.slot!=="none";}
/** Ordinary leveled casting is slot-based unless the activity explicitly
 * says otherwise. Missing Foundry consumption metadata is not evidence of
 * a free cast; the table can still explicitly waive ordinary slot use. */
export function requiresSlotReview(context:UseContext,id:string,activityId:string|null){
 const method=spellMethod(context,id),spell=context.spells.find(s=>s.id===id);
 return !!spell&&spell.level>0&&(method==="spell"||method==="pact")&&slotUseAllowed(context,id,activityId);
}
export function poolLinked(context:UseContext,entryId:string,activityId:string|null,poolId:string){
 return poolId==="uses-"+entryId||activityId!==null&&poolId===activityResourceId(entryId,activityId)||!!linkedActivityCost(context,entryId,activityId)?.costs.some(c=>c.kind==="pool"&&c.id===poolId);
}
/** Preflight all costs before making any change. Caller checks authority and CAS. */
export function planUse(context:UseContext,raw:unknown){
 const a=validateUseAction(raw),entry=context.entries.find(e=>e.id===a.entryId),spell=context.spells.find(e=>e.id===a.entryId),item=context.inventory.find(e=>e.id===a.entryId);
 if(!entry&&!spell&&!item)invalid(p,"Unknown or unavailable entry");
 if(a.activityId===null&&context.gameplay?.activities.some(v=>v.entryId===a.entryId))invalid(p,"Choose the specific activity to review its costs");
 if(a.activityId!==null&&!entry?.activities.some(v=>v.id===a.activityId))invalid(p,"Unknown or unavailable activity");
 if(item&&item.quantity===0)invalid(p,"Item no longer available");
 const changes:{id:string;current:number}[]=[],inventory:{id:string;quantity:number}[]=[],labels:string[]=[];
 const linked=linkedActivityCost(context,a.entryId,a.activityId),preparation=spell?context.play.spells.find(s=>s.id===spell.id)?.prepared:undefined;
 const spendItem=(key:string,amount:number)=>{const target=context.inventory.find(i=>i.id===key);
  if(!target||target.quantity<amount||inventory.some(i=>i.id===key))invalid(p,"Insufficient, duplicate or unavailable material");
  inventory.push({id:key,quantity:target.quantity-amount});labels.push((target.name??"Item quantity")+": "+target.quantity+" → "+(target.quantity-amount));
 };
 const spend=(pool:UseContext["pools"][number]|undefined,amount:number)=>{
  if(!pool||pool.current<amount||changes.some(c=>c.id===pool.id))invalid(p,"Insufficient, duplicate or unavailable resource");
  const depleted=context.gameplay?.depletion.find(d=>d.poolId===pool.id),left=pool.current-amount;
  let current=left;
  if(depleted){const item=context.inventory.find(i=>i.id===depleted.itemId);if(!item||item.quantity<1)invalid(p,"Charged item no longer available");
   if(left===0){spendItem(item.id,1);if(item.quantity>1){if(pool.max===undefined||pool.max<1)invalid(p,"Stack charge maximum unavailable");current=pool.max;}labels.push(item.quantity>1?"Depleted one item; next item starts with full charges":"Depleted last item; archive identity retained");}}
  changes.push({id:pool.id,current});labels.push(pool.name+": "+pool.current+" → "+current);
 };
 // Ordinary casting and an activity-linked slot cost are separate bookkeeping.
 // Aggregate a shared pool before mutation so both costs are charged atomically.
 const requested=new Map<string,number>();
 const request=(key:string,amount:number)=>{const total=(requested.get(key)??0)+amount;if(total>1000000)invalid(p,"Combined resource cost exceeds limit");requested.set(key,total);};
 if(a.slotId!==null){
  if(a.waiveSlot===true)invalid(p,"Cannot spend and waive the ordinary casting slot together");
  const pool=context.pools.find(r=>r.id===a.slotId);
  if(!spell||!slotUseAllowed(context,a.entryId,a.activityId)||spell.level===0||!pool||pool.kind!=="slot"&&pool.kind!=="pact"||pool.level===undefined||pool.level<spell.level)invalid(p,"Incompatible spell or pact slot");
  request(pool.id,1);
 }
 for(const cost of a.costs){
  const pool=context.pools.find(r=>r.id===cost.id);
  const explicit=linked?.costs.some(c=>c.kind==="pool"&&c.id===cost.id);
  if(!pool||!explicit&&(pool.kind==="slot"||pool.kind==="pact"))invalid(p,"Unavailable resource or incompatible slot cost");
  // An exact linked slot cost is not necessarily ordinary spell casting: a
  // feature, innate spell or cantrip may have a separate reviewed slot expense.
  if(!poolLinked(context,a.entryId,a.activityId,cost.id)||!explicit&&(pool.itemId!==undefined&&pool.itemId!==a.entryId||pool.activityId!==undefined&&pool.activityId!==a.activityId))invalid(p,"Resource does not belong to selected entry/activity");
  request(pool.id,cost.amount);
 }
 for(const [key,amount] of requested)spend(context.pools.find(r=>r.id===key),amount);
 if(a.consumeItem){if(entry?.kind!=="consumable"||!item||item.quantity<1)invalid(p,"Only an available consumable can be consumed");spendItem(a.entryId,1);}
 for(const cost of a.items??[]){if(!linked?.costs.some(c=>c.kind==="item"&&c.id===cost.id))invalid(p,"Material is not linked to the selected activity");spendItem(cost.id,cost.amount);}
 if(a.startConcentration){if(!spell||entry?.concentration===false)invalid(p,"Concentration selection requires a compatible spell");validateConcentrationStart(context.conditions??[]);}
 if(spell&&preparation===0&&a.slotId!==null)invalid(p,"Prepare the spell before spending an ordinary casting slot");
 if(requiresSlotReview(context,a.entryId,a.activityId)&&a.slotId===null&&a.waiveSlot!==true)invalid(p,"Select a slot or explicitly confirm a table-adjudicated no-slot use");
 if(!changes.length&&!inventory.length&&!a.startConcentration)invalid(p,"Select at least one confirmed state change");
 // Material consumption may also exhaust the final unit of a charged stack.
 for(const item of inventory)if(item.quantity===0)for(const d of context.gameplay?.depletion??[])if(d.itemId===item.id){
  const pool=context.pools.find(r=>r.id===d.poolId);if(!pool)continue;
  const planned=changes.find(r=>r.id===pool.id);
  if((planned?.current??pool.current)!==0){if(planned)planned.current=0;else changes.push({id:pool.id,current:0});labels.push(pool.name+": unavailable (last item consumed), charges → 0");}
 }
 if(a.startConcentration)labels.push(context.play.concentration===true?"Replace existing concentration":"Start concentration");
 return {resources:changes,inventory,concentration:a.startConcentration?true:null,labels};
}
function concentrationField(fields:readonly {label:string;value:string}[]):boolean|null{const value=fields.find(f=>f.label==="Concentration")?.value;return value==="Yes"?true:value==="No"?false:null;}
export function localUseContext(record:CharacterRecord,state:CharacterSession):UseContext{
 const c=characterViewSource(record);if(!state.play)invalid(p,"Play state unavailable");
 return {entries:(characterDetails(record)?.entries??[]).map(e=>({id:e.id,kind:e.kind,activities:e.activities,concentration:concentrationField(e.fields)})),spells:c.spells,inventory:c.items.map(i=>({id:i.id,name:i.name,quantity:state.inventory[i.id]!})),pools:state.resources,play:state.play,conditions:state.conditions.map(c=>c.name),...(c.gameplay?{gameplay:c.gameplay}:{})};
}
export function publicUseContext(sheet:PlayerSheetDTO):UseContext{
 if(sheet.schemaVersion!==2||!sheet.play)invalid(p,"Canonical sheet use unavailable");
 return {entries:(sheet.details?.entries??[]).map(e=>({id:e.id,kind:e.kind,activities:e.activities,concentration:concentrationField(e.fields)})),spells:sheet.spells.flatMap(s=>s.id?[{id:s.id,level:s.level}]:[]),inventory:sheet.inventory.flatMap(i=>i.id?[{id:i.id,name:i.name,quantity:i.quantity}]:[]),pools:sheet.resources.flatMap(r=>r.sourceId?[{...r,id:r.sourceId}]:[]),play:sheet.play,conditions:sheet.conditions,...(sheet.summary?.gameplay?{gameplay:sheet.summary.gameplay}:{})};
}
