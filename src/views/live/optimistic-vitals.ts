import type {LiveAction,LiveSnapshot,PlayerSnapshot,SharedSheet} from "../../domain/live/contracts";
import {validateAction} from "../../domain/live/validate";

/** A bounded, in-memory presentation queue. Never an authority, offline store,
 * or substitute for the live connection's request ID, authorization or CAS. */
export const VITAL_QUEUE_LIMIT=24;
type VitalAction=Extract<LiveAction,{kind:"hp"|"resource"}>;
type Hp=SharedSheet["hp"];
type Pool=SharedSheet["resources"][number];
type Target={kind:"hp";before:Hp;after:Hp}|{kind:"resource";before:Pool;after:Pool};
export type VitalEdit={sessionId:string;characterId:string;canonical:boolean;action:VitalAction;target:Target};
const player=(s:LiveSnapshot|null):s is PlayerSnapshot&{character:NonNullable<PlayerSnapshot["character"]>}=>s?.capability==="player"&&s.status==="active"&&s.character!==null;
const equalHp=(a:Hp,b:Hp)=>a.current===b.current&&a.max===b.max&&a.temp===b.temp;
const equalPool=(a:Pool,b:Pool)=>JSON.stringify(a)===JSON.stringify(b);
function scoped(s:LiveSnapshot|null,e:VitalEdit):s is PlayerSnapshot&{character:NonNullable<PlayerSnapshot["character"]>}{return player(s)&&s.id===e.sessionId&&s.character.id===e.characterId&&!!s.character.canonical===e.canonical;}
export function planVitalEdit(snapshot:LiveSnapshot|null,action:LiveAction):VitalEdit|null{
 if(!player(snapshot)||action.kind!=="hp"&&action.kind!=="resource"||action.characterId!==snapshot.character.id)return null;
 let validated:LiveAction;try{validated=validateAction(action);}catch{return null;}
 const {sheet,canonical}=snapshot.character,base={sessionId:snapshot.id,characterId:snapshot.character.id,canonical:!!canonical};
 if(validated.kind==="hp"){
  const before=sheet.hp,max=validated.max??before.max;
  if(before.current===null||before.max===null||max===null||validated.current>max||validated.max!==undefined&&!canonical)return null;
  const after={current:validated.current,max,temp:validated.temp};
  return {...base,action:validated,target:{kind:"hp",before:{...before},after}};
 }
 if(validated.kind==="resource"){
  const before=sheet.resources.find(r=>r.id===validated.resourceId);
  // Only spell slots/pact slots have an isolated scalar use counter. Other
  // resource pools can be coupled to inventory depletion or activity effects.
  if(!before||before.kind!=="slot"&&before.kind!=="pact"||validated.current>before.max)return null;
  return {...base,action:validated,target:{kind:"resource",before:{...before},after:{...before,current:validated.current}}};
 }
 return null;
}
export function matchesVitalEdit(snapshot:LiveSnapshot|null,edit:VitalEdit,phase:"before"|"after"="before"):boolean{
 if(!scoped(snapshot,edit))return false;
 const target=edit.target;
 if(target.kind==="hp")return equalHp(snapshot.character.sheet.hp,target[phase]);
 const pool=snapshot.character.sheet.resources.find(r=>r.id===target.before.id);
 return !!pool&&equalPool(pool,target[phase]);
}
export function optimisticVitals(snapshot:LiveSnapshot|null,edits:readonly VitalEdit[]):LiveSnapshot|null{
 if(!player(snapshot))return snapshot;
 let result=snapshot;
 // Overlays never mutate the original or alter version/authority. They remain
 // display-only even when a refresh has already included an in-flight edit.
 for(const e of edits){if(!scoped(result,e))continue;const sheet=result.character.sheet,target=e.target;
  const next=target.kind==="hp"?{...sheet,hp:target.after}:{...sheet,resources:sheet.resources.map(r=>r.id===target.before.id&&r.kind===target.before.kind&&r.max===target.before.max?{...r,current:target.after.current}:r)};
  result={...result,character:{...result.character,sheet:next}};
 }
 return result;
}
