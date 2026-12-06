import {type CharacterRecord,type CharacterSession,type CharacterScope,CHARACTER_LIMITS,characterKey,characterScopeKey} from "./contracts.ts";
import {parseCharacterJson} from "./importer.ts";
import {validateCharacterSession} from "./session.ts";
import {exact,invalid,num,object,scopeValue} from "./validate.ts";
import {digestBytes} from "../adventure/zip.ts";

const p="character/session-transfer",enc=new TextEncoder(),MAX=CHARACTER_LIMITS.sessionBytes+4096;
export const SESSION_TRANSFER_BYTES=MAX;
export interface CharacterSessionTransfer{format:"session-companion-character-state";schemaVersion:1;state:CharacterSession;digest:string}
/** Exact semantic JSON comparison independent of object insertion order. Arrays remain ordered. */
export function equalStateValue(a:unknown,b:unknown):boolean{
 if(a===b)return true;if(!a||!b||typeof a!=="object"||typeof b!=="object")return false;
 if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>equalStateValue(x,b[i]));
 const x=a as Record<string,unknown>,y=b as Record<string,unknown>,keys=Object.keys(x);
 return keys.length===Object.keys(y).length&&keys.every(k=>Object.hasOwn(y,k)&&equalStateValue(x[k],y[k]));
}
function canonicalJSON(value:unknown):string{
 if(Array.isArray(value))return "["+value.map(canonicalJSON).join(",")+"]";
 if(value&&typeof value==="object"){const x=value as Record<string,unknown>;return "{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+canonicalJSON(x[k])).join(",")+"}";}
 return JSON.stringify(value);
}
function checkedState(record:CharacterRecord,value:unknown):CharacterSession{
 const o=object(value,p),state=validateCharacterSession(record,value,scopeValue(o.scope));
 if(enc.encode(JSON.stringify(state)).length>CHARACTER_LIMITS.sessionBytes)invalid(p,"State exceeds byte limit");
 return state;
}
/** Owner-only local backup of mutable state, WITHOUT the original actor. Integrity
 * digest detects accidental corruption, not authenticity. Requires the exact archive.
 */
export async function makeSessionTransfer(record:CharacterRecord,raw:unknown):Promise<Uint8Array>{
 const state=checkedState(record,raw),body={format:"session-companion-character-state" as const,schemaVersion:1 as const,state};
 const bytes=enc.encode(JSON.stringify({...body,digest:await digestBytes(enc.encode(canonicalJSON(body)))}));
 if(bytes.length>MAX)invalid(p,"Transfer exceeds byte limit");return bytes;
}
export async function parseSessionTransfer(record:CharacterRecord,bytes:Uint8Array):Promise<CharacterSessionTransfer>{
 const o=exact(parseCharacterJson(bytes,MAX),["format","schemaVersion","state","digest"],p);
 if(o.format!=="session-companion-character-state"||o.schemaVersion!==1||typeof o.digest!=="string"||!/^[a-f0-9]{64}$/.test(o.digest))invalid(p,"Unknown or invalid state file");
 const body={format:o.format,schemaVersion:o.schemaVersion,state:o.state};
 if(await digestBytes(enc.encode(canonicalJSON(body)))!==o.digest)invalid(p,"State file integrity mismatch");
 const state=checkedState(record,o.state);
 return {format:"session-companion-character-state",schemaVersion:1,state,digest:o.digest};
}
export interface SessionCopyRequest{target:CharacterScope;expectedVersion:number|null;state:CharacterSession}
/** Prepare one explicit archival operation inside the store's actual transaction.
 * null means absent target, number means exact reviewed persisted version. Never
 * compare an authority-local live version with the archive clock.
 * Repeated exact copies are no-ops only while the target still matches.
 */
export function prepareSessionCopy(record:CharacterRecord,request:SessionCopyRequest,old:CharacterSession|undefined){
 const raw=exact(request,["target","expectedVersion","state"],p),target=scopeValue(raw.target),source=checkedState(record,raw.state);
 if(characterKey(target)!==characterKey(source.scope))invalid(p,"Different immutable source revision");
 const expected=raw.expectedVersion===null?null:num(raw.expectedVersion,p,1,Number.MAX_SAFE_INTEGER-1);
 const current=old?checkedState(record,old):undefined;
 if(current&&characterScopeKey(current.scope)!==characterScopeKey(target))invalid(p,"Target scope mismatch");
 const candidate=checkedState(record,{...source,scope:target,version:current?.version??0});
 if(current&&equalStateValue(current,candidate))return {state:current,changed:false};
 if(expected===null?!!current:!current||current.version!==expected)invalid(p,"Destination changed. Reopen and review before replacing its state.");
 return {state:candidate,changed:true};
}
