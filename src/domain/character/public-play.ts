import type {PlayState} from "./play-contracts.ts";
import type {CharacterRecord} from "./contracts.ts";
import {characterViewSource} from "./importer.ts";
import {privateDetailIds} from "./public-details.ts";
import {validatePlayState} from "./play-state.ts";
/** Only visible canonical identities; private source notes and hidden metadata never enter this object. */
export function publicPlayState(record:CharacterRecord,state:PlayState):PlayState {
 const source=characterViewSource(record),play=validatePlayState(state,source),hidden=privateDetailIds(record);
 const visible=(id:string)=>!hidden.has(id)&&(!source.details?.entries.some(e=>e.id===id&&e.visibility==="private"));
 return {...play,hitDice:play.hitDice.filter(d=>visible(d.id)),gear:play.gear.filter(g=>visible(g.id)&&source.items.some(i=>i.id===g.id&&i.visibility==="player")),spells:play.spells.filter(s=>visible(s.id)&&source.spells.some(i=>i.id===s.id&&i.visibility==="player")),favorites:play.favorites.filter(visible)};
}
