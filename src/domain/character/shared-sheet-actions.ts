import {emptyDepletionPool,recoveredPoolCurrent,validatePreparationChange,validateGearChange,clearEmptyGear,validateConcentrationStart} from "./gameplay-state.ts";
import {applyShortRestSelection,validateShortRestSelection,type ShortRestSelection} from "./short-rest.ts";
import {planUse,publicUseContext} from "./use-action.ts";
import type {PlayerSheetDTO,RecoveryPolicy} from "./contracts.ts";
import type {PlayAction} from "./play-contracts.ts";
import {validatePublicSummary} from "./public-summary.ts";
import {validatePublicSheetDetails} from "./public-details.ts";
import {validatePlayState,validatePlayAction,applyPlayAction,playRest} from "./play-state.ts";
import {arr,exact,id,invalid,object,bounded,choice} from "./validate.ts";

const p="sheet/v2";
export type SheetLiveAction={kind:"play";characterId:string;action:PlayAction}|{kind:"inventory";characterId:string;itemId:string;quantity:number}|{kind:"rest";characterId:string;rest:"short"|"long";confirmed:true;selection?:ShortRestSelection;restoreMaximum?:true};
const budget=(v:unknown)=>new TextEncoder().encode(JSON.stringify(v)).length;
const RESET=["none","short","long","short-one-long"] as const;
const ids=(rows:{id?:string}[],path:string)=>{const values=rows.map(r=>id(r.id,path));if(new Set(values).size!==values.length)invalid(path,"Duplicate identity");return new Set(values);};
/** Use from the existing live validator before the legacy v1 path. No authority is granted here. */
export function validatePlayerSheetV2(value:unknown,validateV1:(v:unknown)=>PlayerSheetDTO):PlayerSheetDTO{
 if(budget(value)>64*1024)invalid(p,"Sheet byte budget exceeded");
 const o=object(value,p);if(o.schemaVersion===1)return validateV1(value);
 const x=exact(value,["schemaVersion","name","level","hp","ac","initiative","speed","abilities","saves","skills","resources","conditions","inventory","attacks","spells","details"],p,["play","summary"]);
 if(x.schemaVersion!==2)invalid(p,"Unsupported sheet version");
 const details=validatePublicSheetDetails(x.details);
 const itemRows=arr(x.inventory,p+"/inventory").map(v=>{const a=exact(v,["id","name","quantity"],p+"/inventory");return {id:id(a.id,p+"/inventory/id"),name:a.name,quantity:a.quantity};});
 const spellRows=arr(x.spells,p+"/spells").map(v=>{const a=exact(v,["id","name","level"],p+"/spells");return {id:id(a.id,p+"/spells/id"),name:a.name,level:a.level};});
 const attackRows=arr(x.attacks,p+"/attacks").map(v=>{const a=exact(v,["id","name","bonus"],p+"/attacks");return {id:id(a.id,p+"/attacks/id"),name:a.name,bonus:a.bonus};});
 const resourceRows=arr(x.resources,p+"/resources",522).map(v=>{const a=exact(v,["name","kind","current","max","sourceId","reset"],p+"/resource",["level","itemId","activityId"]);
  const sourceId=id(a.sourceId,p+"/resource/sourceId"),reset=choice(a.reset,RESET,p+"/resource/reset"),itemId=Object.hasOwn(a,"itemId")?id(a.itemId,p+"/resource/itemId"):undefined;
  const activityId=Object.hasOwn(a,"activityId")?id(a.activityId,p+"/resource/activityId"):undefined;
  const {sourceId:_s,reset:_r,itemId:_i,activityId:_a,...legacy}=a;return {sourceId,reset,itemId,activityId,legacy};});
 const itemIds=ids(itemRows,p+"/inventory/id"),spellIds=ids(spellRows,p+"/spells/id");ids(attackRows,p+"/attacks/id");
 if(new Set(resourceRows.map(r=>r.sourceId)).size!==resourceRows.length)invalid(p,"Duplicate resource source identity");
 const summary=Object.hasOwn(x,"summary")?validatePublicSummary(x.summary):undefined;
 const {details:_d,play:_p,summary:_summary,...base}=x;
 const legacy=validateV1({...base,schemaVersion:1,inventory:itemRows.map(({id:_id,...r})=>r),spells:spellRows.map(({id:_id,...r})=>r),attacks:attackRows.map(({id:_id,...r})=>r),resources:resourceRows.map(r=>r.legacy)});
 const visibleIds=new Set([...itemIds,...spellIds,...attackRows.map(r=>r.id),...details.entries.map(r=>r.id)]);
 const play=Object.hasOwn(x,"play")?validatePlayState(x.play):undefined;
 if(summary?.acBreakdown&&(legacy.ac===null||summary.acBreakdown.reduce((n,t)=>n+t.value,0)!==legacy.ac))invalid(p,"AC breakdown does not match total");
 if(summary?.activityStats?.some(a=>!details.entries.some(e=>e.id===a.entryId&&e.activities.some(x=>x.id===a.activityId))))invalid(p,"Activity statistic outside visible sheet");
 if(summary?.gameplay){const g=summary.gameplay;if(g.statistics.length)invalid(p,"Private statistic rules are not a public field");if(g.recovery?.some(r=>!resourceRows.some((x,i)=>x.sourceId===r.poolId&&!["slot","pact"].includes(legacy.resources[i]!.kind))))invalid(p,"Recovery reference outside visible sheet");if(g.depletion.some(d=>!itemIds.has(d.itemId)||!resourceRows.some(r=>r.sourceId===d.poolId))||g.methods.some(m=>!spellIds.has(m.id))||g.activities.some(a=>!details.entries.some(e=>e.id===a.entryId&&e.activities.some(x=>x.id===a.activityId))||a.costs.some(c=>c.kind==="item"?!itemIds.has(c.id):!resourceRows.some(r=>r.sourceId===c.id))))invalid(p,"Gameplay reference outside visible sheet");}
 if(play&&(play.gear.some(g=>!itemIds.has(g.id))||play.spells.some(s=>!spellIds.has(s.id))||play.favorites.some(f=>!visibleIds.has(f))))invalid(p,"Play entry outside visible sheet");
 for(const [i,r] of resourceRows.entries()){
  const source=legacy.resources[i]!;if(source.kind==="slot"&&r.reset!=="long"||source.kind==="pact"&&r.reset!=="short")invalid(p,"Slot recovery mismatch");
  // A resource may belong to a feature omitted by the detail budget, but a visible target must be known.
  if(r.itemId!==undefined&&!visibleIds.has(r.itemId))invalid(p,"Resource target unavailable");
  if(r.activityId!==undefined&&!details.entries.some(e=>e.id===r.itemId&&e.activities.some(a=>a.id===r.activityId)))invalid(p,"Activity resource target unavailable");
 }
 return {...legacy,schemaVersion:2,details,...(play?{play}:{}),...(summary?{summary}:{}),inventory:legacy.inventory.map((r,i)=>({...r,id:itemRows[i]!.id})),spells:legacy.spells.map((r,i)=>({...r,id:spellRows[i]!.id})),attacks:legacy.attacks.map((r,i)=>({...r,id:attackRows[i]!.id})),resources:legacy.resources.map((r,i)=>{const x=resourceRows[i]!;return {...r,sourceId:x.sourceId,reset:x.reset,...(x.itemId===undefined?{}:{itemId:x.itemId}),...(x.activityId===undefined?{}:{activityId:x.activityId})};})};
}
/** Call from live command validation; caller supplies the existing UUID validator. */
export function validateSheetLiveAction(v:unknown,characterId:(v:unknown)=>string):SheetLiveAction{
 const a=object(v,"action");
 switch(a.kind){
  case "play":exact(a,["kind","characterId","action"],"action");return {kind:a.kind,characterId:characterId(a.characterId),action:validatePlayAction(a.action)};
  case "inventory":exact(a,["kind","characterId","itemId","quantity"],"action");return {kind:a.kind,characterId:characterId(a.characterId),itemId:id(a.itemId,"action/itemId"),quantity:bounded(a.quantity,"action/quantity")};
  case "rest":{exact(a,["kind","characterId","rest","confirmed"],"action",["selection","restoreMaximum"]);if(a.confirmed!==true)invalid("action/rest","Explicit confirmation required");const rest=choice(a.rest,["short","long"] as const,"action/rest");if(Object.hasOwn(a,"selection")&&rest!=="short")invalid("action/rest","Selection only available for short rest");if(Object.hasOwn(a,"restoreMaximum")&&(rest!=="long"||a.restoreMaximum!==true))invalid("action/rest","Explicit maximum restoration requires long rest");return {kind:a.kind,characterId:characterId(a.characterId),rest,confirmed:true,...(a.restoreMaximum===true?{restoreMaximum:true as const}:{}),...(Object.hasOwn(a,"selection")?{selection:validateShortRestSelection(a.selection)}:{})};}
  default:invalid("action","Unknown sheet action");
 }
}
/** Works on an already validated, authorized sheet. No persistence or authorization side effects.
 * Existing owner authority must check assignment and commit its CAS/receipt before ACK.
 */
export function previewSharedRest<T extends PlayerSheetDTO>(sheet:T,rest:"short"|"long",selection?:ShortRestSelection,restoreMaximum?:true):{next:T;changes:string[]}{
 if(sheet.schemaVersion!==2)invalid(p,"Rest not available on legacy sheet");
 const next=structuredClone(sheet),changes:string[]=[];
 if(selection!==undefined){if(rest!=="short")invalid("rest","Hit-die spending is available only during short rest");const selected=applyShortRestSelection(next.hp,next.play,selection);next.hp=selected.hp;if(selected.play)next.play=selected.play;changes.push(...selected.changes);}
 if(restoreMaximum!==undefined){const baseMax=next.summary?.gameplay?.hpBaseMax;if(rest!=="long"||restoreMaximum!==true||baseMax==null||baseMax<1||next.hp.current===null||next.hp.current<1)invalid("rest/hp","Reviewed base maximum unavailable");if(next.hp.max!==baseMax)changes.push("Maximum HP "+(next.hp.max??"unknown")+" → "+baseMax);next.hp.max=baseMax;}
 if(rest==="long"){
  if(next.hp.current===null||next.hp.current<1||next.hp.max===null)invalid("rest/hp","Long rest requires known positive HP and maximum");
  if(next.hp.current!==next.hp.max)changes.push("HP "+next.hp.current+" → "+next.hp.max);
  if(next.hp.temp)changes.push("Temporary HP → 0");
  next.hp.current=next.hp.max;next.hp.temp=0;
 }
 for(const r of next.resources){
  const reset:RecoveryPolicy|undefined=r.reset;
  if(reset===undefined)invalid(p,"Recovery metadata missing");
  const restored=recoveredPoolCurrent({...r,reset},rest,!!r.sourceId&&emptyDepletionPool(r.sourceId,next.summary?.gameplay?.depletion??[],id=>next.inventory.find(i=>i.id===id)?.quantity),next.summary?.gameplay?.recovery?.find(x=>x.poolId===r.sourceId));
  if(restored!==r.current){changes.push(r.name+" "+r.current+" → "+restored);r.current=restored;}
 }
 if(next.play){const result=playRest(next.play,rest);next.play=result.state;changes.push(...result.changes);}
 return {next,changes};
}
export function applySharedSheetAction<T extends PlayerSheetDTO>(sheet:T,action:SheetLiveAction):T{
 if(sheet.schemaVersion!==2)invalid(p,"Extended sheet action unavailable");
 if(action.kind==="rest")return previewSharedRest(sheet,action.rest,action.selection,action.restoreMaximum).next;
 const next=structuredClone(sheet);
 if(action.kind==="inventory"){
  const item=next.inventory.find(i=>i.id===action.itemId);if(!item)invalid("action/itemId","Unknown visible item");
  item.quantity=bounded(action.quantity,"action/quantity");if(next.play)clearEmptyGear(next.play,item.id!,item.quantity);if(item.quantity===0)for(const d of next.summary?.gameplay?.depletion??[])if(d.itemId===item.id){const pool=next.resources.find(r=>r.sourceId===d.poolId);if(pool)pool.current=0;}return next;
 }
 if(!next.play)invalid(p,"Mutable play state unavailable");
 if(action.action.kind==="use"){const plan=planUse(publicUseContext(next),action.action);for(const cost of plan.resources)next.resources.find(r=>r.sourceId===cost.id)!.current=cost.current;for(const cost of plan.inventory){next.inventory.find(i=>i.id===cost.id)!.quantity=cost.quantity;clearEmptyGear(next.play,cost.id,cost.quantity);}if(plan.concentration!==null)next.play.concentration=plan.concentration;return next;}
 const visible=new Set<string>();
 for(const e of [...next.inventory,...next.spells,...next.attacks,...(next.details?.entries??[])])if(e.id)visible.add(e.id);
 if(action.action.kind==="concentration"&&action.action.value)validateConcentrationStart(next.conditions);
 if(action.action.kind==="preparation"&&next.summary?.gameplay)validatePreparationChange(next.spells,next.summary.gameplay.methods,action.action);
 if(action.action.kind==="gear")validateGearChange(next.play,Object.fromEntries(next.inventory.flatMap(i=>i.id?[[i.id,i.quantity]]:[])),next.summary?.gameplay?.attunementMax??null,action.action);
 next.play=applyPlayAction(next.play,action.action,visible);
 return next;
}
