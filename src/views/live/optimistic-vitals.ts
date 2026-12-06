import type {LiveAction,LiveSnapshot,PlayerSnapshot,SharedSheet} from "../../domain/live/contracts";
import {validateAction} from "../../domain/live/validate";
import {applySharedSheetAction} from "../../domain/character/shared-sheet-actions";
import {clearDeathSavesAfterHealing,emptyDepletionPool,endIncompatibleConcentration,standardConditionName} from "../../domain/character/gameplay-state";

/** Bounded, presentation-only queue. The connection still owns the exact
 * persisted request, receipt, authorization and CAS. Never an offline writer. */
export const VITAL_QUEUE_LIMIT=24;
type SheetAction=Extract<LiveAction,{kind:"hp"|"resource"|"condition"|"play"|"inventory"|"rest"}>;
type MutableSheet=Pick<SharedSheet,"hp"|"resources"|"conditions"|"inventory"|"play">;
export type VitalEdit={sessionId:string;characterId:string;canonical:boolean;action:SheetAction;before:string;after:string;next:MutableSheet};
const player=(s:LiveSnapshot|null):s is PlayerSnapshot&{character:NonNullable<PlayerSnapshot["character"]>}=>s?.capability==="player"&&s.status==="active"&&s.character!==null;
function scoped(s:LiveSnapshot|null,e:VitalEdit):s is PlayerSnapshot&{character:NonNullable<PlayerSnapshot["character"]>}{return player(s)&&s.id===e.sessionId&&s.character.id===e.characterId&&!!s.character.canonical===e.canonical;}
/** Keys include the entire visible mutable preimage, not just the edited
 * scalar. Include stable resource identities and gameplay policy. Derived
 * statistics may legitimately be recomputed by the authority after a write. */
function signature(s:SharedSheet):string{
 return JSON.stringify([s.schemaVersion,s.name,s.level,[s.hp.current,s.hp.max,s.hp.temp],
  s.resources.map(r=>[r.id,r.sourceId,r.name,r.kind,r.level,r.current,r.max,r.reset,r.itemId,r.activityId]),
  s.conditions,s.inventory.map(i=>[i.id,i.name,i.quantity]),s.spells.map(i=>[i.id,i.name,i.level]),
  s.play??null,s.summary?.gameplay??null]);
}
function mutable(s:SharedSheet):MutableSheet{return {hp:s.hp,resources:s.resources,conditions:s.conditions,inventory:s.inventory,...(s.play?{play:s.play}:{})};}
export function canPreviewSheetAction(action:LiveAction,canonical:boolean):action is SheetAction{
 return action.kind==="hp"||action.kind==="resource"||canonical&&(action.kind==="condition"||action.kind==="play"||action.kind==="inventory"||action.kind==="rest");
}
export function planVitalEdit(snapshot:LiveSnapshot|null,action:LiveAction):VitalEdit|null{
 if(!player(snapshot)||!canPreviewSheetAction(action,!!snapshot.character.canonical)||action.characterId!==snapshot.character.id)return null;
 try{
  const validated=validateAction(action),{sheet,canonical}=snapshot.character;
  if(!canPreviewSheetAction(validated,!!canonical))return null;
  let next:SharedSheet;
  if(validated.kind==="hp"){
   const before=sheet.hp,max=validated.max??before.max;
   if(before.current===null||before.max===null||max===null||validated.current>max||validated.max!==undefined&&!canonical)return null;
   next={...sheet,hp:{current:validated.current,max,temp:validated.temp}};
   if(canonical&&sheet.play){next.play=structuredClone(sheet.play);clearDeathSavesAfterHealing(next.play,before.current,next.hp.current);}
  }else if(validated.kind==="resource"){
   const before=sheet.resources.find(r=>r.id===validated.resourceId);
   if(!before||validated.current>before.max)return null;
   if(canonical&&validated.current>0&&before.sourceId&&emptyDepletionPool(before.sourceId,sheet.summary?.gameplay?.depletion??[],id=>sheet.inventory.find(i=>i.id===id)?.quantity))return null;
   next={...sheet,resources:sheet.resources.map(r=>r.id===before.id?{...r,current:validated.current}:r)};
  }else if(validated.kind==="condition"){
   const name=standardConditionName(validated.name),matches=(n:string)=>standardConditionName(n)===name;
   const conditions=validated.active?(sheet.conditions.some(matches)?sheet.conditions:[...sheet.conditions,name]):sheet.conditions.filter(n=>!matches(n));
   next={...sheet,conditions};
   if(validated.active&&conditions!==sheet.conditions&&sheet.play){next.play=structuredClone(sheet.play);endIncompatibleConcentration(next.play,conditions);}
  }else{
   // Use precisely the same public deterministic preview as canonical
   // authority. The owner still verifies private source/state and derives stats.
   next=applySharedSheetAction(sheet,validated);
  }
  return {sessionId:snapshot.id,characterId:snapshot.character.id,canonical:!!canonical,action:validated,before:signature(sheet),after:signature(next),next:mutable(next)};
 }catch{return null;}
}
export function matchesVitalEdit(snapshot:LiveSnapshot|null,edit:VitalEdit,phase:"before"|"after"="before"):boolean{
 return scoped(snapshot,edit)&&signature(snapshot.character.sheet)===edit[phase];
}
export function replayVitalEdits(snapshot:LiveSnapshot|null,edits:readonly VitalEdit[]):{snapshot:LiveSnapshot|null;complete:boolean}{
 if(!edits.length)return {snapshot,complete:true};
 if(!player(snapshot))return {snapshot,complete:false};
 let result=snapshot,key=signature(snapshot.character.sheet);
 // A snapshot can already contain the in-flight write before its receipt.
 // Skip that overlay; never overwrite a mismatched confirmed preimage.
 // Only hash once per replay; the immutable edits carry exact before/after keys.
 for(const e of edits){
  if(!scoped(result,e))return {snapshot:result,complete:false};
  if(key===e.after)continue;
  if(key!==e.before)return {snapshot:result,complete:false};
  result={...result,character:{...result.character,sheet:{...result.character.sheet,...e.next}}};
  key=e.after;
 }
 return {snapshot:result,complete:true};
}
export function optimisticVitals(snapshot:LiveSnapshot|null,edits:readonly VitalEdit[]):LiveSnapshot|null{
 return replayVitalEdits(snapshot,edits).snapshot;
}
