import type {CharacterRecord} from "./contracts.ts";
import {characterKey} from "./contracts.ts";
import {digestBytes} from "../adventure/zip.ts";
import {invalid} from "./validate.ts";

/** Compare JSON data by value, not property order. Arrays remain ordered. */
export function equalStateValue(a:unknown,b:unknown):boolean{
 if(a===b)return true;if(!a||!b||typeof a!=="object"||typeof b!=="object")return false;
 if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>equalStateValue(x,b[i]));
 const x=a as Record<string,unknown>,y=b as Record<string,unknown>,keys=Object.keys(x);
 return keys.length===Object.keys(y).length&&keys.every(k=>Object.hasOwn(y,k)&&equalStateValue(x[k],y[k]));
}
export function canonicalCharacterJSON(value:unknown):string{
 if(Array.isArray(value))return "["+value.map(canonicalCharacterJSON).join(",")+"]";
 if(value&&typeof value==="object"){const x=value as Record<string,unknown>;return "{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonicalCharacterJSON(x[k])).join(",")+"}";}
 return JSON.stringify(value);
}
/** The digest of original bytes alone is NOT the normalized revision identity.
 * Legacy reimports may be recognized without replacing the existing record;
 * restoration, seed creation and copies must instead use strict equality.
 */
export function sameImmutableCharacter(old:CharacterRecord,next:CharacterRecord):boolean{
 return old.digest===next.digest&&old.origin===next.origin&&old.original===next.original&&equalStateValue(old.source,next.source);
}
export function preserveImmutableRevisions(current:readonly CharacterRecord[],incoming:readonly CharacterRecord[]):void{
 const prior=new Map(current.map(r=>[characterKey(r.source),r]));
 for(const r of incoming){const old=prior.get(characterKey(r.source));if(old&&!sameImmutableCharacter(old,r))invalid("backup/records","Backup would replace immutable character "+r.source.id+" / "+r.source.revision+". Restore under a different archive or remove the unreferenced revision explicitly first.");}
}
export async function characterSourceDigest(record:CharacterRecord):Promise<string>{
 return digestBytes(new TextEncoder().encode(canonicalCharacterJSON({origin:record.origin,digest:record.digest,source:record.source})));
}
