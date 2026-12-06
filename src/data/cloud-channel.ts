import {timingStart,timingEnd} from "./live-timing.ts";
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
 // Keep v1 frame encoding. Multiplex only after an explicit encrypted peer
 // capability request; cached v1 clients continue to receive sequential frames.
 type InFrame={id:string;binary:boolean;data:Uint8Array;offset:number;deadline:number};
 type OutFrame={id:string;binary:boolean;data:Uint8Array;offset:number;resolve:()=>void;reject:(e:Error)=>void};
 const incoming=new Map<string,InFrame>(),outgoing:OutFrame[]=[];
 let closed=false,sent=0,ack=0,lastExchange=0,tail:Promise<unknown>=Promise.resolve(),timer:ReturnType<typeof setTimeout>|undefined,multiplex=false,pumping=false,polling=false,awaiting=side==="g",incomingBytes=0,outgoingBytes=0,controlBurst=0,shortBurst=0;
 const bufferLimit=(max:number)=>max+2*1024*1024;
 const controller=new AbortController();
 function close(){if(closed)return;closed=true;clearTimeout(timer);if(typeof window!=="undefined"){window.removeEventListener("online",wake);window.removeEventListener("pageshow",wake);window.removeEventListener("focus",wake);document.removeEventListener("visibilitychange",wake)}controller.abort();incoming.clear();incomingBytes=0;for(const f of outgoing.splice(0))f.reject(Error("Cloud peer closed"));outgoingBytes=0;void cloudRpc(path,auth,"DELETE").catch(()=>undefined);onClose()}
 async function seal(seq:number,plain:Uint8Array){const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(side,seq)},await key,plain.buffer as ArrayBuffer));const out=new Uint8Array(iv.length+cipher.length);out.set(iv);out.set(cipher,iv.length);return b64(out)}
 async function open(seq:number,raw:unknown){const bytes=unb64(raw);if(bytes.length<28)throw Error("Invalid relay ciphertext");return new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(0,12),additionalData:aad(opposite,seq)},await key,bytes.slice(12)))}
 function receive(plain:Uint8Array){
  const cut=plain.indexOf(10);if(cut<1||cut>512)throw Error("Invalid relay frame");
  const h=exact(JSON.parse(dec.decode(plain.slice(0,cut))),["id","binary","length","offset"],"relay frame"),id=uuid(h.id),part=plain.subarray(cut+1);
  if(typeof h.binary!=="boolean"||typeof h.length!=="number"||!Number.isSafeInteger(h.length)||h.length<0||h.length>maxIncoming||typeof h.offset!=="number"||!Number.isSafeInteger(h.offset)||h.offset<0||part.length>CHUNK||h.offset+part.length>h.length||h.length>0&&part.length===0)throw Error("Relay frame bounds");
  let frame=incoming.get(id);
  if(h.offset===0){
   if(frame||incoming.size>=8||incomingBytes+h.length>bufferLimit(maxIncoming))throw Error("Relay incoming capacity");
   frame={id,binary:h.binary,data:new Uint8Array(h.length),offset:0,deadline:Date.now()+300000};
   incoming.set(id,frame);incomingBytes+=h.length;
  }
  if(!frame||frame.binary!==h.binary||frame.data.length!==h.length||frame.offset!==h.offset||Date.now()>frame.deadline)throw Error("Relay frame order");
  frame.data.set(part,h.offset);frame.offset+=part.length;
  if(frame.offset===frame.data.length){incoming.delete(id);incomingBytes-=frame.data.length;onFrame(id,frame.binary?frame.data:JSON.parse(dec.decode(frame.data)))}
 }
 async function exchange(seq?:number,cipher?:string){
  if(closed)throw Error("Cloud peer closed");const start=Date.now(),relayStarted=timingStart();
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
  if([...incoming.values()].some(f=>Date.now()>f.deadline))throw Error("Relay incomplete frame expired");
  lastExchange=Date.now();timingEnd(seq===undefined?"relay.poll":"relay.push",relayStarted);
 }
 function serialize<T>(fn:()=>Promise<T>):Promise<T>{const job=tail.then(fn);tail=job.catch(()=>undefined);return job}
 // Guests have no unsolicited messages after the admission hello: every
 // subsequent response is correlated to a request. Idle heartbeat maintains
 // the 90-second server lease without spinning alongside snapshot RPCs.
 // 360 requests/minute per relay capability. Shorter interactive polls
 // remain paced; idle guests retain their low-rate heartbeat.
 function pollInterval(){return side==="o"?400:awaiting?250:15000}
 function schedulePoll(ms?:number){
  const offline=typeof navigator!=="undefined"&&navigator.onLine===false;
  const interval=pollInterval(),remaining=lastExchange&&!offline?Math.max(20,interval-Math.max(0,Date.now()-lastExchange)):interval;
  clearTimeout(timer);if(!closed&&!polling)timer=setTimeout(poll,ms??remaining);
 }
 function poll(){
  if(closed||polling)return;polling=true;
  void serialize(async()=>{
   if(typeof navigator!=="undefined"&&navigator.onLine===false)return;
   const minimum=side==="o"?350:awaiting?220:10000;
   if(Date.now()-lastExchange>=minimum)await exchange();
  }).then(()=>{polling=false;schedulePoll()},()=>{polling=false;close()})
 }
 function wake(){
  if(closed||typeof document!=="undefined"&&document.visibilityState==="hidden"||typeof navigator!=="undefined"&&navigator.onLine===false)return;
  schedulePoll(0);
 }
 function setAwaiting(value:boolean){if(side!=="g"||awaiting===value)return;awaiting=value;schedulePoll(value?250:15000)}
 if(typeof window!=="undefined"){window.addEventListener("online",wake);window.addEventListener("pageshow",wake);window.addEventListener("focus",wake);document.addEventListener("visibilitychange",wake)}
 function selectFrame():OutFrame|undefined{
  const first=outgoing[0];if(!multiplex||!first)return first;
  // All non-binary game messages (including full map projections) bypass
  // a large binary transfer. Every fifth chunk serves waiting binary data.
  const small=outgoing.find(f=>!f.binary&&f.data.length<=CHUNK),large=outgoing.find(f=>!f.binary&&f.data.length>CHUNK),bulk=outgoing.find(f=>f.binary);
  const control=small&&(!large||shortBurst<3)?small:large??small;
  return control&&(!bulk||controlBurst<4)?control:bulk??first;
 }
 async function pump(){
  if(pumping||closed)return;pumping=true;
  try{
   while(!closed&&outgoing.length){
    const frame=selectFrame()!;
    if(frame.binary||frame.data.length>2*CHUNK){
     // Let newly queued controls move ahead during the existing bulk pacing.
     if(frame.offset>0)await sleep(250);
    }
    if(closed)return;
    const selected=multiplex?selectFrame()??frame:frame;
    if(!selected.binary){controlBurst=Math.min(4,controlBurst+1);if(selected.data.length<=CHUNK)shortBurst=Math.min(3,shortBurst+1);else shortBurst=0;}else controlBurst=0;
    const offset=selected.offset,part=selected.data.subarray(offset,offset+CHUNK),head=enc.encode(JSON.stringify({id:selected.id,binary:selected.binary,length:selected.data.length,offset})+"\n"),plain=new Uint8Array(head.length+part.length);
    plain.set(head);plain.set(part,head.length);
    await serialize(async()=>{const seq=sent+1,cipher=await seal(seq,plain);await exchange(seq,cipher)});
    if(closed)return;selected.offset+=part.length;
    if(selected.offset===selected.data.length){
     const idx=outgoing.indexOf(selected);if(idx<0)throw Error("Relay frame queue changed");
     outgoing.splice(idx,1);outgoingBytes-=selected.data.length;selected.resolve();
    }
   }
  }catch{close()}finally{pumping=false;if(!closed&&outgoing.length)void pump()}
 }
 function send(id:string,value:unknown):Promise<void>{
  if(closed||outgoing.length>=8||outgoing.some(f=>f.id===id))return Promise.reject(Error("Cloud send queue unavailable"));
  const binary=value instanceof Uint8Array,data=binary?value:enc.encode(JSON.stringify(value));
  if(data.length>MAX||outgoingBytes+data.length>bufferLimit(MAX))return Promise.reject(Error("Cloud frame limit"));
  uuid(id);return new Promise<void>((resolve,reject)=>{outgoing.push({id,binary,data,offset:0,resolve,reject});outgoingBytes+=data.length;void pump()});
 }
 poll();return {send,close,setAwaiting,enableMultiplex(){multiplex=true}};
}
