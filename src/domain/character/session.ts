import {validateGearChange,clearEmptyGear,validateConcentrationStart,endIncompatibleConcentration,clearDeathSavesAfterHealing,standardConditionName,validatePreparationChange,emptyDepletionPool,recoveredPoolCurrent} from "./gameplay-state.ts";
import {applyShortRestSelection,type ShortRestSelection} from "./short-rest.ts";
import type {ResourceRecovery} from "./gameplay-profile.ts";
import {localUseContext,planUse} from "./use-action.ts";
import {type CharacterRecord,type CharacterScope,type CharacterSession,type CharacterAction,type RestPreview,type SessionResource,characterScopeKey,characterKey,CHARACTER_LIMITS} from "./contracts.ts";
import {characterViewSource} from "./importer.ts";
import {validatePlayState,validateSessionPlay,applyPlayAction,playRest,favoriteIds} from "./play-state.ts";
import {deriveCharacter} from "./rules.ts";
import {scopeValue,exact,arr,object,id,num,bounded,conditionValue,hpValue,text,bool,invalid,unique} from "./validate.ts";
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export function initialCharacterSession(record:CharacterRecord,scope:CharacterScope):CharacterSession{
 const s=scopeValue(scope),source=characterViewSource(record);if(characterKey(s)!==characterKey(source))invalid("session/scope","Character revision mismatch");
 const derived=deriveCharacter(source),max=derived.hpMax.value;if(max!==null&&source.hp.current!==null&&source.hp.current>max)invalid("session/hp","Authored current exceeds HP maximum override");
 return {...(source.play?{play:validatePlayState(source.play,source)}:{}),scope:s,digest:record.digest,version:0,hp:{...source.hp,max},resources:[...derived.slots,...source.resources].map(r=>({...r})),inventory:Object.fromEntries(source.items.map(i=>[i.id,i.quantity])),conditions:source.conditions.map(c=>({...c})),notes:source.notes};
}
export function validateCharacterSession(record:CharacterRecord,value:unknown,scope:CharacterScope):CharacterSession{
 return validateAgainstInitial(record,value,scope,initialCharacterSession(record,scope));
}
function validateAgainstInitial(record:CharacterRecord,value:unknown,scope:CharacterScope,initial:CharacterSession):CharacterSession{
 const o=exact(value,["scope","digest","version","hp","resources","inventory","conditions","notes"],"session",["play"]),s=scopeValue(o.scope);
 if(characterScopeKey(s)!==characterScopeKey(scope)||o.digest!==record.digest)invalid("session","Scope or immutable source digest mismatch");
 const source=characterViewSource(record),legacy=!record.source.play&&!!source.play&&source!==record.source&&!Object.hasOwn(o,"play");
 const resourceIndex=new Map(initial.resources.map(r=>[r.id,r]));
 const oldResourceIndex=legacy?new Map([...deriveCharacter(record.source).slots,...record.source.resources].map(r=>[r.id,r])):new Map<string,SessionResource>();
 const matchesMetadata=(row:Record<string,unknown>,r:SessionResource)=>row.name===r.name&&row.kind===r.kind&&row.reset===r.reset&&row.visibility===r.visibility&&row.level===r.level;
 const resources=unique(arr(o.resources,"session/resources",CHARACTER_LIMITS.entries+10).map((v,i):SessionResource=>{const p="session/resources/"+i,x=exact(v,["id","name","kind","max","current","reset","visibility"],p,["level"]),old=typeof x.id==="string"?resourceIndex.get(x.id):undefined;const prior=typeof x.id==="string"?oldResourceIndex.get(x.id):undefined;
 if(!old||!matchesMetadata(x,old)&&!(legacy&&prior&&matchesMetadata(x,prior)))invalid(p,"Resource metadata differs from archive");
 const max=bounded(x.max,p+"/max");if((old.kind==="slot"||old.kind==="pact")&&max!==old.max)invalid(p,"Derived slot capacity cannot be edited in session");return {...old,max,current:num(x.current,p+"/current",0,max)};}),"session/resources");
 if(legacy){const seen=new Set(resources.map(r=>r.id));if([...oldResourceIndex.keys()].some(k=>!seen.has(k)))invalid("session/resources","Missing legacy resource");for(const r of initial.resources)if(!seen.has(r.id))resources.push({...r});}
 if(resources.length!==initial.resources.length)invalid("session/resources","Missing resource");
 const inventory=object(o.inventory,"session/inventory"),keys=Object.keys(initial.inventory);if(Object.keys(inventory).length!==keys.length||keys.some(k=>!Object.hasOwn(inventory,k)))invalid("session/inventory","Inventory identity mismatch");
 if(!initial.play&&Object.hasOwn(o,"play")||initial.play&&!Object.hasOwn(o,"play")&&!legacy)invalid("session/play","Play state must match source extension");
 let hp=hpValue(o.hp,"session/hp");if(legacy&&hp.max===null&&initial.hp.max!==null&&(hp.current===null||hp.current<=initial.hp.max))hp={...hp,max:initial.hp.max};
 return {...(initial.play?{play:validateSessionPlay(legacy?initial.play:o.play,initial.play,source)}:{}),scope:s,digest:record.digest,version:num(o.version,"session/version",0,Number.MAX_SAFE_INTEGER-1),hp,resources,inventory:Object.fromEntries(keys.map(k=>[k,bounded(inventory[k],"session/inventory/"+k)])),conditions:unique(arr(o.conditions,"session/conditions").map((v,i)=>conditionValue(v,"session/conditions/"+i)),"session/conditions"),notes:text(o.notes,"session/notes",CHARACTER_LIMITS.text,true)};
}
export function previewRest(record:CharacterRecord,state:CharacterSession,rest:"short"|"long",selection?:ShortRestSelection,restoreMaximum?:true):RestPreview{
 return restOnValidated(validateCharacterSession(record,state,state.scope),rest,selection,restoreMaximum,characterViewSource(record).gameplay?.hpBaseMax??null,characterViewSource(record).gameplay?.depletion??[],characterViewSource(record).gameplay?.recovery??[]);
}
function restOnValidated(next:CharacterSession,rest:"short"|"long",selection?:unknown,restoreMaximum?:unknown,baseMax:number|null=null,depletion:readonly {itemId:string;poolId:string}[]=[] ,recovery:readonly ResourceRecovery[]=[]):RestPreview{
 if(rest!=="short"&&rest!=="long")invalid("rest","Unsupported rest");const changes:string[]=[],warnings=[next.play?"Rest timing, reduced ability/HP maxima and feature interactions require manual adjudication. Explicit current HP maximum retained.":"Rest timing, hit dice, exhaustion, reduced ability/HP maxima and feature interactions require manual adjudication. The explicit current session HP maximum is retained."];
 if(selection!==undefined){if(rest!=="short")invalid("rest","Hit-die spending is available only during short rest");const selected=applyShortRestSelection(next.hp,next.play,selection);next.hp=selected.hp;if(selected.play)next.play=selected.play;changes.push(...selected.changes);}
 if(restoreMaximum!==undefined){if(rest!=="long"||restoreMaximum!==true||baseMax===null||baseMax<1)invalid("rest/hp","Reviewed base maximum unavailable");if(next.hp.current===null||next.hp.current<1)invalid("rest/hp","Long rest requires known positive HP");if(next.hp.max!==baseMax)changes.push("Maximum HP "+(next.hp.max??"unknown")+" → "+baseMax);next.hp.max=baseMax;}
 if(rest==="long"){if(next.hp.current===null||next.hp.current<1||next.hp.max===null)invalid("rest/hp","Long rest requires known positive HP and maximum");if(next.hp.current!==next.hp.max)changes.push("HP "+next.hp.current+" → "+next.hp.max);next.hp.current=next.hp.max;if(next.hp.temp)changes.push("Temporary HP → 0");next.hp.temp=0;}
 for(const r of next.resources){const restored=recoveredPoolCurrent(r,rest,emptyDepletionPool(r.id,depletion,id=>next.inventory[id]),recovery.find(x=>x.poolId===r.id));if(restored!==r.current){changes.push(r.name+" "+r.current+" → "+restored);r.current=restored;}}
 if(next.play){const result=playRest(next.play,rest);next.play=result.state;changes.push(...result.changes);}
 return {next:{...next,version:next.version+1},changes,warnings};
}
export function reduceCharacterSession(record:CharacterRecord,state:CharacterSession,action:CharacterAction,scope:CharacterScope=state.scope):CharacterSession{
 const initial=initialCharacterSession(record,scope),next=validateAgainstInitial(record,state,scope,initial),a=object(action,"action");switch(a.kind){
 case "play":{exact(a,["kind","action"],"action");if(!next.play)invalid("session/play","No mutable play extension in this revision");if(object(a.action,"play/action").kind==="use"){
  const plan=planUse(localUseContext(record,next),a.action);
  for(const cost of plan.resources)next.resources.find(r=>r.id===cost.id)!.current=cost.current;
  for(const cost of plan.inventory){next.inventory[cost.id]=cost.quantity;clearEmptyGear(next.play,cost.id,cost.quantity);}
  if(plan.concentration!==null)next.play.concentration=plan.concentration;
 }else {const action=object(a.action,"play/action");if(action.kind==="concentration"&&action.value===true)validateConcentrationStart(next.conditions.map(c=>c.name));if(action.kind==="preparation"){const source=characterViewSource(record);if(source.gameplay)validatePreparationChange(source.spells,source.gameplay.methods,action);}if(action.kind==="gear")validateGearChange(next.play,next.inventory,characterViewSource(record).gameplay?.attunementMax??null,action);next.play=applyPlayAction(next.play,a.action,favoriteIds(record));}break;}
 case "hp":{exact(a,["kind","current","max","temp"],"action");const max=bounded(a.max,"action/max"),before=next.hp.current;next.hp={max,current:num(a.current,"action/current",0,max),temp:bounded(a.temp,"action/temp")};clearDeathSavesAfterHealing(next.play,before,next.hp.current);break;}
 case "resource":{exact(a,["kind","id","current"],"action",["max"]);const r=next.resources.find(r=>r.id===id(a.id,"action/id"));if(!r)invalid("action/id","Unknown resource");const max=a.max===undefined?r.max:bounded(a.max,"action/max");if((r.kind==="slot"||r.kind==="pact")&&max!==r.max)invalid("action/max","Slot capacity fixed by source rules");r.max=max;r.current=num(a.current,"action/current",0,max);if(r.current>0&&emptyDepletionPool(r.id,characterViewSource(record).gameplay?.depletion??[],id=>next.inventory[id]))invalid("action/resource","Restore item quantity before correcting its charges");break;}
 case "inventory":{exact(a,["kind","id","quantity"],"action");const k=id(a.id,"action/id");if(!Object.hasOwn(next.inventory,k))invalid("action/id","Unknown item");next.inventory[k]=bounded(a.quantity,"action/quantity");if(next.play)clearEmptyGear(next.play,k,next.inventory[k]!);if(next.inventory[k]===0)for(const d of characterViewSource(record).gameplay?.depletion??[])if(d.itemId===k){const pool=next.resources.find(r=>r.id===d.poolId);if(pool)pool.current=0;}break;}
 case "condition":{exact(a,["kind","condition","active"],"action");const condition=conditionValue(a.condition,"action/condition");if(bool(a.active,"action/active")){const prior=next.conditions.find(c=>c.id===condition.id);if(prior&&!same(prior,condition))invalid("action/condition","Condition ID already used with different metadata");if(!prior){const name=standardConditionName(condition.name);if(!next.conditions.some(c=>c.visibility===condition.visibility&&standardConditionName(c.name)===name))next.conditions.push({...condition,name});}endIncompatibleConcentration(next.play,next.conditions.map(c=>c.name));}else next.conditions=next.conditions.filter(c=>c.id!==condition.id);break;}
 case "notes":exact(a,["kind","text"],"action");next.notes=text(a.text,"action/text",CHARACTER_LIMITS.text,true);break;
 case "rest":exact(a,["kind","rest","confirmed"],"action",["selection","restoreMaximum"]);if(a.confirmed!==true||a.rest!=="short"&&a.rest!=="long")invalid("action/rest","Explicit confirmation required");return validateAgainstInitial(record,restOnValidated(next,a.rest,a.selection,a.restoreMaximum,characterViewSource(record).gameplay?.hpBaseMax??null,characterViewSource(record).gameplay?.depletion??[],characterViewSource(record).gameplay?.recovery??[]).next,scope,initial);
 default:invalid("action","Unknown character action");
 }next.version++;return validateAgainstInitial(record,next,scope,initial);
}
