import type {OwnerSnapshot} from "./contracts.ts";
import {exact,object} from "../character/validate.ts";
import {uuid,version} from "./validate.ts";

/** Private persisted authority metadata. Only canonical Player commits may
 * advance one slot without closing the fence for all other players. */
export type PlayerWriteFence={floor:number;slots:Record<string,number>};
export function checkPlayerWriteFence(raw:unknown,snapshot:OwnerSnapshot):PlayerWriteFence{
 // Existing rows have no historical per-slot evidence. Start conservatively.
 if(raw===undefined)return {floor:snapshot.version,slots:{}};
 const x=exact(raw,["floor","slots"],"player write fence"),floor=version(x.floor);
 if(floor>snapshot.version)throw Error("Invalid player write floor");
 const slots:Record<string,number>={};
 for(const [key,value] of Object.entries(object(x.slots,"player write slots"))){
  const id=uuid(key),last=version(value);
  if(last<=floor||last>snapshot.version||!snapshot.characters.some(c=>c.id===id&&c.canonical===true))throw Error("Invalid player write slot");
  slots[id]=last;
 }
 const revisions=Object.values(slots);
 if(new Set(revisions).size!==revisions.length||Math.max(floor,...revisions)!==snapshot.version)throw Error("Incomplete player write fence");
 return {floor,slots};
}
export function playerWriteAllowed(fence:PlayerWriteFence,slot:string,observed:number,current:number):boolean{
 return Number.isSafeInteger(observed)&&observed>=fence.floor&&observed<=current&&observed>=(fence.slots[slot]??fence.floor);
}
export function advancePlayerWriteFence(fence:PlayerWriteFence,next:number,slot?:string):PlayerWriteFence{
 return slot===undefined?{floor:next,slots:{}}:{floor:fence.floor,slots:{...fence.slots,[slot]:next}};
}
