import type {GuestCapability} from "../domain/live/contracts.ts";
import {uuid} from "../domain/live/validate.ts";
import {exact,text} from "../domain/character/validate.ts";
import {parseStrictJson} from "../domain/adventure/json.ts";
const encoder=new TextEncoder(),MAX=32*1024*1024,CHUNK=16384;
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
export function secret(){return hex(crypto.getRandomValues(new Uint8Array(32)))}
type Description={type:"offer"|"answer";sdp:string};
export type Offer={schemaVersion:1;sessionId:string;inviteId:string;memberId?:string;secret:string;capability:GuestCapability;expiresAt:string;description:Description};
export type Answer={schemaVersion:1;sessionId:string;inviteId:string;name:string;description:Description;proof:string};
function description(raw:unknown,type:Description["type"]):Description{const d=exact(raw,["type","sdp"],"description");if(d.type!==type||typeof d.sdp!=="string"||d.sdp.length>60000||!/^a=fingerprint:sha-256 [0-9A-Fa-f:]+\r?$/m.test(d.sdp)||/^a=candidate:.* typ relay(?: |\r?$)/m.test(d.sdp))throw Error("Invalid direct SDP");return {type,sdp:d.sdp}}
export function encodeToken(value:Offer|Answer){const bytes=encoder.encode(JSON.stringify(value));if(bytes.length>65536)throw Error("Pairing token too large");return btoa(Array.from(bytes,b=>String.fromCharCode(b)).join("")).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"")}
function decodeToken(value:string){if(typeof value!=="string"||value.length>90000||!/^[A-Za-z0-9_-]+$/.test(value))throw Error("Invalid pairing token");return parseStrictJson(Uint8Array.from(atob(value.replaceAll("-","+").replaceAll("_","/")),x=>x.charCodeAt(0)),"pairing")}
export function decodeOffer(token:string):Offer{const raw=decodeToken(token),member=raw!==null&&typeof raw==="object"&&Object.hasOwn(raw,"memberId");const o=exact(raw,["schemaVersion","sessionId","inviteId","secret","capability","expiresAt","description",...(member?["memberId"]:[])],"offer");if(o.schemaVersion!==1||typeof o.secret!=="string"||!/^[0-9a-f]{64}$/.test(o.secret)||typeof o.expiresAt!=="string"||!Number.isFinite(Date.parse(o.expiresAt))||Date.parse(o.expiresAt)<=Date.now()||Date.parse(o.expiresAt)>Date.now()+660000||!(o.capability==="reader"||o.capability==="projection"||o.capability==="player"))throw Error("Expired or invalid offer");return {schemaVersion:1,sessionId:uuid(o.sessionId),inviteId:uuid(o.inviteId),...(member?{memberId:uuid(o.memberId)}:{}),secret:o.secret,capability:o.capability,expiresAt:o.expiresAt,description:description(o.description,"offer")}}
export function decodeAnswer(token:string):Answer{const a=exact(decodeToken(token),["schemaVersion","sessionId","inviteId","name","description","proof"],"answer");if(a.schemaVersion!==1||typeof a.proof!=="string"||!/^[0-9a-f]{64}$/.test(a.proof))throw Error("Invalid answer");return {schemaVersion:1,sessionId:uuid(a.sessionId),inviteId:uuid(a.inviteId),name:text(a.name,"name",80),description:description(a.description,"answer"),proof:a.proof}}
export async function proof(offer:Offer,answer:Omit<Answer,"proof">){const key=await crypto.subtle.importKey("raw",encoder.encode(offer.secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return hex(new Uint8Array(await crypto.subtle.sign("HMAC",key,encoder.encode(JSON.stringify([offer.sessionId,offer.inviteId,offer.capability,offer.expiresAt,offer.description.sdp,answer.name,answer.description.sdp,...(offer.memberId!==undefined?["member",offer.memberId]:[])])))))}
/** No third-party service by default. An approved STUN endpoint may be pinned at build time.
 * No TURN credentials or relay candidates are accepted before separate approval. */
export function configuredIceServers():RTCIceServer[]{
 const raw=import.meta.env.VITE_SC_STUN_URL as string|undefined;if(!raw)return [];
 const m=/^stun:([a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?):([0-9]{1,5})$/i.exec(raw);
 if(!m||Number(m[2])<1||Number(m[2])>65535||m[1]!.split(".").some(part=>!part||part.length>63||part.startsWith("-")||part.endsWith("-")))throw Error("Invalid approved STUN endpoint");
 return [{urls:raw}];
}
export function peer(){if(!isSecureContext||typeof RTCPeerConnection==="undefined")throw Error("Secure context and WebRTC required");return new RTCPeerConnection({iceServers:configuredIceServers(),iceTransportPolicy:"all"})}
export async function gathered(pc:RTCPeerConnection,d:RTCSessionDescriptionInit):Promise<Description>{
 await pc.setLocalDescription(d);if(pc.iceGatheringState!=="complete")await new Promise<void>((resolve,reject)=>{const timeout=setTimeout(()=>finish(Error("Direct ICE gathering timed out")),15000);const change=()=>{if(pc.iceGatheringState==="complete")finish()};function finish(e?:Error){clearTimeout(timeout);pc.removeEventListener("icegatheringstatechange",change);if(e)reject(e);else resolve()}pc.addEventListener("icegatheringstatechange",change);change()});
 return description(pc.localDescription?.toJSON(),d.type==="offer"?"offer":"answer")
}
export function opened(dc:RTCDataChannel):Promise<void>{if(dc.readyState==="open")return Promise.resolve();return new Promise((resolve,reject)=>{const timeout=setTimeout(()=>end(Error("Direct peer connection timed out")),25000);const open=()=>end(),close=()=>end(Error("Peer closed"));function end(e?:Error){clearTimeout(timeout);dc.removeEventListener("open",open);dc.removeEventListener("close",close);if(e)reject(e);else resolve()}dc.addEventListener("open",open);dc.addEventListener("close",close);if(dc.readyState==="open")open()})}
export async function selectedIcePath(pc:RTCPeerConnection){const stats=await pc.getStats();let pair:RTCStats|undefined;stats.forEach(s=>{if(s.type==="transport"&&s.selectedCandidatePairId)pair=stats.get(s.selectedCandidatePairId)});if(!pair)stats.forEach(s=>{if(s.type==="candidate-pair"&&s.state==="succeeded"&&s.nominated)pair=s});if(!pair)return null;const p=pair as RTCStats&{localCandidateId:string;remoteCandidateId:string};const local=stats.get(p.localCandidateId),remote=stats.get(p.remoteCandidateId);if(!local||!remote)return null;return {local:local.candidateType as string,remote:remote.candidateType as string,protocol:local.protocol as string}}
type Payload=unknown|Uint8Array;
export function channel(dc:RTCDataChannel,maxIncoming:number,onFrame:(id:string,value:Payload)=>void,onClose:()=>void){
 dc.binaryType="arraybuffer";dc.bufferedAmountLowThreshold=65536;let closed=false,queue=0,tail:Promise<unknown>=Promise.resolve(),incoming:{id:string;binary:boolean;data:Uint8Array;offset:number;timer:ReturnType<typeof setTimeout>}|null=null;
 function close(){if(closed)return;closed=true;if(incoming)clearTimeout(incoming.timer);incoming=null;try{dc.close()}finally{onClose()}}
 dc.addEventListener("close",close);dc.addEventListener("error",close);
 function complete(){const frame=incoming;if(closed||!frame)return;clearTimeout(frame.timer);incoming=null;onFrame(frame.id,frame.binary?frame.data:parseStrictJson(frame.data,"LAN frame"))}
 dc.addEventListener("message",e=>{if(closed)return;try{
 if(typeof e.data==="string"){if(incoming||e.data.length>512)throw Error("Unexpected frame");const h=exact(JSON.parse(e.data),["id","binary","length"],"frame");if(typeof h.binary!=="boolean"||typeof h.length!=="number"||!Number.isSafeInteger(h.length)||h.length<0||h.length>maxIncoming||(!h.binary&&h.length===0))throw Error("Frame limit");incoming={id:uuid(h.id),binary:h.binary,data:new Uint8Array(h.length),offset:0,timer:setTimeout(close,60000)};if(!h.length)complete()}
 else{if(!incoming||!(e.data instanceof ArrayBuffer)||e.data.byteLength===0||e.data.byteLength>CHUNK||incoming.offset+e.data.byteLength>incoming.data.length)throw Error("Invalid chunk");incoming.data.set(new Uint8Array(e.data),incoming.offset);incoming.offset+=e.data.byteLength;if(incoming.offset===incoming.data.length)complete()}
 }catch{close()}});
 async function drain(){const start=Date.now();while(dc.bufferedAmount>262144){if(closed||dc.readyState!=="open"||Date.now()-start>20000)throw Error("Peer backpressure timeout");await new Promise(r=>setTimeout(r,10))}if(closed||dc.readyState!=="open")throw Error("Peer unavailable")}
 function send(id:string,value:Payload){if(closed||queue>=16)return Promise.reject(Error("Peer queue unavailable"));const binary=value instanceof Uint8Array,data=binary?value:encoder.encode(JSON.stringify(value));if(data.length>MAX)throw Error("Frame limit");queue++;
 const job=tail.then(async()=>{if(closed||dc.readyState!=="open")throw Error("Peer unavailable");await drain();dc.send(JSON.stringify({id:uuid(id),binary,length:data.length}));for(let i=0;i<data.length;i+=CHUNK){await drain();dc.send(Uint8Array.from(data.subarray(i,i+CHUNK)).buffer)}});tail=job.catch(()=>close()).finally(()=>queue--);return job}
 return {send,close};
}
