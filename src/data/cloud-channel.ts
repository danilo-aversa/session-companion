import {cloudRpc,CloudHttpError} from "./cloud-config.ts";
import {uuid} from "../domain/live/validate.ts";
import {exact} from "../domain/character/validate.ts";
import type {GuestCapability} from "../domain/live/contracts.ts";
const enc=new TextEncoder(),dec=new TextDecoder("utf-8",{fatal:true}),CHUNK=64*1024,MAX=32*1024*1024;
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
export const cloudSecret=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
export async function cloudHash(value:string){return hex(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(value))))}
const validHex=(x:unknown,n:number):x is string=>typeof x==="string"&&x.length===n&&/^[a-f0-9]+$/.test(x);
export type CloudOffer={protocol:"sc-cloud-v1";sessionId:string;memberId:string;inviteId:string;capability:GuestCapability;expiresAt:string;relayId:string;secret:string;guestAuth:string};
export type CloudPeer={offer:CloudOffer;ownerAuth:string};
export function decodeCloudOffer(raw:string):CloudOffer{
 const o=exact(JSON.parse(raw),["protocol","sessionId","memberId","inviteId","capability","expiresAt","relayId","secret","guestAuth"],"cloud offer");
 if(o.protocol!=="sc-cloud-v1"||!validHex(o.relayId,32)||!validHex(o.secret,64)||!validHex(o.guestAuth,64)||typeof o.expiresAt!=="string"||!Number.isFinite(Date.parse(o.expiresAt))||Date.parse(o.expiresAt)<=Date.now()||Date.parse(o.expiresAt)>Date.now()+120000||!(o.capability==="player"||o.capability==="reader"||o.capability==="projection"))throw Error("Invalid cloud offer");
 return {protocol:"sc-cloud-v1",sessionId:uuid(o.sessionId),memberId:uuid(o.memberId),inviteId:uuid(o.inviteId),capability:o.capability,expiresAt:o.expiresAt,relayId:o.relayId,secret:o.secret,guestAuth:o.guestAuth};
}
const b64=(b:Uint8Array)=>{let s="";for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"")};
function unb64(s:unknown){if(typeof s!=="string"||s.length>100000||!/^[A-Za-z0-9_-]+$/.test(s))throw Error("Invalid relay ciphertext");return Uint8Array.from(atob(s.replaceAll("-","+").replaceAll("_","/")),x=>x.charCodeAt(0))}
const sleep=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
export function cloudWire(offer:CloudOffer,side:"o"|"g",auth:string,maxIncoming:number,onFrame:(id:string,value:unknown)=>void,onClose:()=>void){
 const {sessionId,memberId,inviteId,relayId}=offer,path="/relay/"+relayId,opposite=side==="o"?"g":"o";
 const key=crypto.subtle.importKey("raw",Uint8Array.from(offer.secret.match(/../g)!,x=>parseInt(x,16)),{name:"AES-GCM"},false,["encrypt","decrypt"]);
 const aad=(direction:string,seq:number)=>enc.encode(JSON.stringify(["sc-cloud-v1",sessionId,memberId,inviteId,relayId,direction,seq]));
 let closed=false,sent=0,ack=0,pending=0,lastExchange=0,tail:Promise<unknown>=Promise.resolve(),sendTail:Promise<unknown>=Promise.resolve(),timer:ReturnType<typeof setTimeout>|undefined,incoming:{id:string;binary:boolean;data:Uint8Array;offset:number;deadline:number}|null=null;
 const controller=new AbortController();
 function close(){if(closed)return;closed=true;clearTimeout(timer);controller.abort();incoming=null;void cloudRpc(path,auth,"DELETE").catch(()=>undefined);onClose()}
 async function seal(seq:number,plain:Uint8Array){const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(side,seq)},await key,plain.buffer as ArrayBuffer));const out=new Uint8Array(iv.length+cipher.length);out.set(iv);out.set(cipher,iv.length);return b64(out)}
 async function open(seq:number,raw:unknown){const bytes=unb64(raw);if(bytes.length<28)throw Error("Invalid relay ciphertext");return new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(0,12),additionalData:aad(opposite,seq)},await key,bytes.slice(12)))}
 function receive(plain:Uint8Array){
  const cut=plain.indexOf(10);if(cut<1||cut>512)throw Error("Invalid relay frame");
  const h=exact(JSON.parse(dec.decode(plain.slice(0,cut))),["id","binary","length","offset"],"relay frame"),id=uuid(h.id),part=plain.subarray(cut+1);
  if(typeof h.binary!=="boolean"||typeof h.length!=="number"||!Number.isSafeInteger(h.length)||h.length<0||h.length>maxIncoming||typeof h.offset!=="number"||!Number.isSafeInteger(h.offset)||h.offset<0||part.length>CHUNK||h.offset+part.length>h.length||h.length>0&&part.length===0)throw Error("Relay frame bounds");
  if(h.offset===0){if(incoming)throw Error("Interleaved relay frame");incoming={id,binary:h.binary,data:new Uint8Array(h.length),offset:0,deadline:Date.now()+300000}}
  if(!incoming||incoming.id!==id||incoming.binary!==h.binary||incoming.data.length!==h.length||incoming.offset!==h.offset||Date.now()>incoming.deadline)throw Error("Relay frame order");
  incoming.data.set(part,h.offset);incoming.offset+=part.length;
  if(incoming.offset===incoming.data.length){const frame=incoming;incoming=null;onFrame(id,frame.binary?frame.data:JSON.parse(dec.decode(frame.data)))}
 }
 async function exchange(seq?:number,cipher?:string){
  if(closed)throw Error("Cloud peer closed");const start=Date.now();
  let raw:unknown;
  for(;;){
   try{raw=await cloudRpc(path,auth,"POST",{ack,...(seq===undefined?{}:{seq,cipher})},controller.signal);break;}
   catch(e){if(closed||Date.now()-start>12000||e instanceof CloudHttpError&&![408,429,502,503,504].includes(e.status))throw e;await sleep(750)}
  }
  // Cryptographic/protocol failures are terminal, never retried as network noise.
  const x=exact(raw,["sent","messages"],"relay reply");
  if(typeof x.sent!=="number"||x.sent!==(seq??sent)||!Array.isArray(x.messages)||x.messages.length>4)throw Error("Relay sequence differs");
  sent=x.sent;
  for(const raw of x.messages){const m=exact(raw,["seq","cipher"],"relay message");if(typeof m.seq!=="number"||m.seq!==ack+1)throw Error("Relay replay or gap");const plain=await open(m.seq,m.cipher);if(closed)throw Error("Cloud peer closed");receive(plain);ack=m.seq;}
  lastExchange=Date.now();
 }
 function serialize<T>(fn:()=>Promise<T>):Promise<T>{const job=tail.then(fn);tail=job.catch(()=>undefined);return job}
 function poll(){if(closed)return;void serialize(async()=>{if(Date.now()-lastExchange>=750)await exchange()}).then(()=>{if(!closed)timer=setTimeout(poll,side==="o"?900:1200)},close)}
 function send(id:string,value:unknown):Promise<void>{
  if(closed||pending>=8)return Promise.reject(Error("Cloud send queue unavailable"));const binary=value instanceof Uint8Array,data=binary?value:enc.encode(JSON.stringify(value));if(data.length>MAX)return Promise.reject(Error("Cloud frame limit"));uuid(id);pending++;
  const job=sendTail.then(async()=>{for(let offset=0;offset<data.length||offset===0;offset+=CHUNK){if(offset>0)await sleep(250);const part=data.subarray(offset,offset+CHUNK),head=enc.encode(JSON.stringify({id,binary,length:data.length,offset})+"\n"),plain=new Uint8Array(head.length+part.length);plain.set(head);plain.set(part,head.length);await serialize(async()=>{const seq=sent+1,cipher=await seal(seq,plain);await exchange(seq,cipher)})}}).finally(()=>pending--);
  sendTail=job.catch(()=>close());return job;
 }
 poll();return {send,close};
}
