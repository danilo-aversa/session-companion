import {LIVE_LIMITS,type LiveCommand} from "../domain/live/contracts.ts";
import {uuid,validateCommand} from "../domain/live/validate.ts";
import {currentNativeGuestRoute} from "./native-host.ts";

// Disposable, tab-scoped recovery only. The canonical command and receipt
// remain on the Master. No plaintext player payload, auto replay or cross-device lookup.
const PREFIX="sc-lan-pending-v1:",MAX=LIVE_LIMITS.commandBytes,enc=new TextEncoder(),dec=new TextDecoder("utf-8",{fatal:true});
const scope=(sid:string,mid:string)=>JSON.stringify([uuid(sid),uuid(mid)]);
const slot=(sid:string,mid:string)=>PREFIX+scope(sid,mid);
const aad=(sid:string,mid:string,requestId:string)=>enc.encode(PREFIX+JSON.stringify([uuid(sid),uuid(mid),uuid(requestId)]));
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
function fromHex(raw:unknown,min:number,max:number):Uint8Array{
 if(typeof raw!=="string"||raw.length%2!==0||raw.length<min*2||raw.length>max*2||!/^[a-f0-9]+$/.test(raw))throw Error("Invalid pending request ciphertext");
 return Uint8Array.from(raw.match(/../g)!,x=>parseInt(x,16));
}
function browserStorage():Storage|null{try{return typeof sessionStorage==="undefined"?null:sessionStorage}catch{return null}}
function checked(raw:string){
 if(raw.length>MAX*2+256)throw Error("Pending request storage limit");
 const x=JSON.parse(raw);
 if(!x||typeof x!=="object"||Array.isArray(x)||Object.keys(x).sort().join(",")!=="cipher,iv,requestId")throw Error("Invalid pending request record");
 return {requestId:uuid(x.requestId),iv:fromHex(x.iv,12,12),cipher:fromHex(x.cipher,16,MAX+16)};
}
function playerCommand(value:unknown,sid:string):LiveCommand{
 const command=validateCommand(value);
 if(command.sessionId!==sid||!["hp","resource","condition","play","inventory","rest"].includes(command.action.kind))throw Error("Pending request scope denied");
 return command;
}
async function credential(sid:string,mid:string){const {tableGuestPendingKey}=await import("./lan-signaling.ts");return tableGuestPendingKey(sid,mid)}
async function decode(raw:string,sid:string,mid:string,key:CryptoKey):Promise<LiveCommand>{
 const record=checked(raw);
 const bytes=await crypto.subtle.decrypt({name:"AES-GCM",iv:record.iv.buffer as ArrayBuffer,additionalData:aad(sid,mid,record.requestId)},key,record.cipher.buffer as ArrayBuffer);
 const command=playerCommand(JSON.parse(dec.decode(bytes)),sid);
 if(command.requestId!==record.requestId)throw Error("Pending request identity differs");
 return command;
}
export async function readStoredLanPending(sid:string,mid:string,requireStorage=false):Promise<LiveCommand|null>{
 const storage=browserStorage();
 if(!storage){if(requireStorage||currentNativeGuestRoute())throw Error("Device recovery storage unavailable");return null;}
 const name=slot(sid,mid),raw=storage.getItem(name);if(raw===null)return null;
 const key=await credential(sid,mid);if(!key)throw Error("Pending request credential unavailable");
 const result=await decode(raw,sid,mid,key),current=storage.getItem(name);
 // An asynchronously decrypted old envelope cannot resurrect a request
 // whose durable receipt has already cleared the recovery record.
 if(current===null)return null;if(current!==raw)throw Error("Pending request changed during recovery");return result;
}
export async function storeLanPending(sid:string,mid:string,envelope:LiveCommand,requireCredential=false):Promise<void>{
 const key=await credential(sid,mid);
 if(!key){if(requireCredential||currentNativeGuestRoute())throw Error("Device recovery credential unavailable");return;}
 const storage=browserStorage();if(!storage)throw Error("Device recovery storage unavailable");
 const name=slot(sid,mid),existing=storage.getItem(name),command=playerCommand(envelope,sid),bytes=enc.encode(JSON.stringify(command));
 if(bytes.length>MAX)throw Error("Pending request storage limit");
 if(existing!==null){
  const retained=await decode(existing,sid,mid,key);
  if(JSON.stringify(retained)!==JSON.stringify(command)||storage.getItem(name)!==existing)throw Error("Another exact request needs its receipt");
  return;
 }
 const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(sid,mid,command.requestId)},key,bytes);
 const value=JSON.stringify({requestId:command.requestId,iv:hex(iv),cipher:hex(new Uint8Array(cipher))});
 // Encrypting yields; a competing write must never overwrite an unresolved envelope.
 if(storage.getItem(name)!==null)throw Error("Another exact request needs its receipt");
 storage.setItem(name,value);if(storage.getItem(name)!==value)throw Error("Pending request storage was not confirmed");
}
/** Never decrypt the previous member's payload just to warn before new admission. */
export function hasStoredLanPending(sid:string,mid:string):boolean{
 try{const storage=browserStorage();return storage?storage.getItem(slot(sid,mid))!==null:!!currentNativeGuestRoute()}catch{return true}
}
/** A late receipt cannot retire a different request. An explicit, confirmed
 * device leave may retire the entire member-scoped record. */
export function clearStoredLanPending(sid:string,mid:string,requestId?:string,requireStorage=false):boolean{
 try{
  const storage=browserStorage();if(!storage)return !requireStorage&&!currentNativeGuestRoute();
  const name=slot(sid,mid),raw=storage.getItem(name);if(raw===null)return true;
  if(requestId&&checked(raw).requestId!==requestId)return true;
  storage.removeItem(name);return storage.getItem(name)===null;
 }catch{return false;}
}
