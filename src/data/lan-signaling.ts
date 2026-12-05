import type {GuestCapability,PairRequest} from "../domain/live/contracts.ts";
import type {LanHostService,LanGuest} from "./lan-service.ts";
import {prepareLanGuest} from "./lan-service.ts";
import {secret} from "./lan-channel.ts";
import {digestBytes} from "../domain/adventure/zip.ts";
import {exact} from "../domain/character/validate.ts";
const enc=new TextEncoder(),dec=new TextDecoder("utf-8",{fatal:true});
const MAX=128*1024;
function origin(raw:string){const u=new URL(raw);if((u.protocol!=="https:"&&!(u.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(u.hostname)))||u.username||u.password||u.search||u.hash||u.pathname!=="/")throw Error("Invalid signaling endpoint");return u.origin}
export function configuredSignaling():string|null{const v=import.meta.env.VITE_SC_SIGNALING_URL as string|undefined;return v?origin(v):null}
async function guestAuth(key:string){return digestBytes(enc.encode("sc-signal-guest-v1:"+key))}
async function aes(key:string){return crypto.subtle.importKey("raw",await crypto.subtle.digest("SHA-256",enc.encode("sc-signal-encryption-v1:"+key)),{name:"AES-GCM"},false,["encrypt","decrypt"])}
function b64(bytes:Uint8Array){return btoa(Array.from(bytes,b=>String.fromCharCode(b)).join("")).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"")}
function unb64(value:unknown){if(typeof value!=="string"||value.length>120000||!/^[A-Za-z0-9_-]+$/.test(value))throw Error("Invalid encrypted signaling data");return Uint8Array.from(atob(value.replaceAll("-","+").replaceAll("_","/")),x=>x.charCodeAt(0))}
async function seal(key:string,room:string,kind:"offer"|"answer",value:string){const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(room+":"+kind)},await aes(key),enc.encode(value))),data=new Uint8Array(iv.length+cipher.length);data.set(iv);data.set(cipher,iv.length);return b64(data)}
async function unseal(key:string,room:string,kind:"offer"|"answer",raw:unknown){const data=unb64(raw);if(data.length<28)throw Error("Invalid signaling ciphertext");return dec.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:data.slice(0,12),additionalData:enc.encode(room+":"+kind)},await aes(key),data.slice(12)))}
class SignalingHttpError extends Error{constructor(readonly status:number){super(status===429?"Signaling rate limit reached":`Signaling unavailable (${status})`)}}
const retryable=(e:unknown)=>!(e instanceof SignalingHttpError)||[408,502,503,504].includes(e.status);
async function rpc(endpoint:string,path:string,auth:string|null,method="GET",body?:unknown,signal?:AbortSignal){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000),abort=()=>controller.abort();signal?.addEventListener("abort",abort,{once:true});if(signal?.aborted)controller.abort();try{const res=await fetch(endpoint+path,{method,headers:{...(auth?{Authorization:"Bearer "+auth}:{}),...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:controller.signal,credentials:"omit",redirect:"error",cache:"no-store",referrerPolicy:"no-referrer"});if(!res.ok)throw new SignalingHttpError(res.status);const reader=res.body?.getReader();if(!reader)throw Error("Signaling response unavailable");let length=0;const chunks:Uint8Array[]=[];try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>MAX){await reader.cancel();throw Error("Signaling response limit")}chunks.push(value)}}finally{reader.releaseLock()}const bytes=new Uint8Array(length);let off=0;for(const c of chunks){bytes.set(c,off);off+=c.length}return JSON.parse(dec.decode(bytes)) as unknown}finally{clearTimeout(timer);signal?.removeEventListener("abort",abort)}}
export async function verifyConfiguredSignaling(){
 const endpoint=configuredSignaling();if(!endpoint)throw Error("Online pairing is not configured in this build. Local preparation remains available.");
 // A free hosted service may cold-start. Health is a simple GET (no credentials,
 // no preflight); retries are bounded and only occur on an explicit invite action.
 const deadline=Date.now()+(endpoint.startsWith("https:")?75000:0);
 for(;;){if(navigator.onLine===false)throw Error("Internet unavailable for guest pairing; local session remains available");
 try{const health=exact(await rpc(endpoint,"/health",null),["ok"],"signal health");if(health.ok!==true)throw Error("Online pairing service unavailable");return endpoint}
 catch(e){if(!retryable(e)||Date.now()>=deadline)throw Error("Pairing service unavailable. Retry the invitation; the local session is unchanged.",{cause:e});await new Promise(r=>setTimeout(r,1500))}
 }
}
const delay=(ms:number,signal:AbortSignal)=>new Promise<void>((resolve,reject)=>{if(signal.aborted){reject(Error("Invitation cancelled"));return}const abort=()=>{clearTimeout(timer);reject(Error("Invitation cancelled"))};const timer=setTimeout(()=>{signal.removeEventListener("abort",abort);resolve()},ms);signal.addEventListener("abort",abort,{once:true})});
export interface OnlineLanInvite{token:string;inviteId:string;capability:GuestCapability;expiresAt:string;ready:Promise<PairRequest>;cancel():void}
/** Host app polls ephemeral encrypted answer, not game state. Token belongs in URL fragment only. */
export async function createOnlineLanInvite(host:LanHostService,sid:string,capability:GuestCapability,rawEndpoint=configuredSignaling()):Promise<OnlineLanInvite>{
 if(!rawEndpoint)throw Error("Online signaling is not configured in this build");const endpoint=origin(rawEndpoint),room=secret().slice(0,32),key=secret().slice(0,32),hostAuth=secret(),controller=new AbortController();
 const invite=await host.createOffer(sid,capability),expires=Date.parse(invite.expiresAt),auth=await guestAuth(key);
 try{const response=exact(await rpc(endpoint,"/rooms",hostAuth,"POST",{room,guestHash:await digestBytes(enc.encode(auth)),offer:await seal(key,room,"offer",invite.offer),expires}),["ok"],"signal");if(response.ok!==true)throw Error("Invitation unavailable")}catch(e){host.cancelOffer(invite.inviteId);throw e}
 const cleanup=()=>rpc(endpoint,"/rooms/"+room,hostAuth,"DELETE").catch(()=>undefined);
 let unregister:()=>void;try{unregister=host.onOfferCancelled(invite.inviteId,()=>{controller.abort();void cleanup()})}catch(e){host.cancelOffer(invite.inviteId);await cleanup();throw e}
 const ready=(async()=>{try{while(Date.now()<expires&&!controller.signal.aborted){let answer:unknown;try{answer=exact(await rpc(endpoint,"/rooms/"+room+"/answer",hostAuth,"GET",undefined,controller.signal),["value"],"signal").value}catch(e){if(controller.signal.aborted||!retryable(e))throw e;await delay(1500,controller.signal);continue}if(answer!==null)return await host.acceptAnswer(await unseal(key,room,"answer",answer));await delay(750,controller.signal)}throw Error("Invitation expired")}finally{unregister();host.cancelOffer(invite.inviteId);await cleanup()}})();void ready.catch(()=>undefined);
 return {token:room+key,inviteId:invite.inviteId,capability,expiresAt:invite.expiresAt,ready,cancel(){controller.abort();host.cancelOffer(invite.inviteId);void cleanup()}};
}
export async function joinOnlineLanInvitation(token:string,name:string,rawEndpoint=configuredSignaling(),expectedRole?:GuestCapability):Promise<LanGuest>{
 if(!rawEndpoint)throw Error("Online signaling is not configured in this build");if(!/^[a-f0-9]{64}$/.test(token))throw Error("Invalid invitation");const endpoint=origin(rawEndpoint),room=token.slice(0,32),key=token.slice(32),auth=await guestAuth(key);
 const raw=exact(await rpc(endpoint,"/rooms/"+room+"/offer",auth),["value"],"signal").value,guest=await prepareLanGuest(await unseal(key,room,"offer",raw),name);
 try{if(expectedRole&&guest.capability!==expectedRole)throw Error("Invitation role mismatch");const response=exact(await rpc(endpoint,"/rooms/"+room+"/answer",auth,"PUT",{answer:await seal(key,room,"answer",guest.answer)}),["ok"],"signal");if(response.ok!==true)throw Error("Invitation unavailable");await guest.ready;return guest}catch(e){guest.close();throw e}
}
