import {LIVE_LIMITS,type PairRequest} from "../domain/live/contracts.ts";
import {validatePair} from "../domain/live/validate.ts";
import {exact,text} from "../domain/character/validate.ts";
import {cloudWire,decodeCloudOffer} from "./cloud-channel.ts";
function scope(expected:string,actual:string){if(expected!==actual)throw Error("Cloud scope denied")}
/** Safari 12 has native CSPRNG, but not randomUUID. Never use Math.random. */
function secureRequestId():string{
 if(typeof crypto.randomUUID==="function")return crypto.randomUUID();
 const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]!&15)|64;b[8]=(b[8]!&63)|128;
 const h=Array.from(b,v=>v.toString(16).padStart(2,"0")).join("");
 return h.slice(0,8)+"-"+h.slice(8,12)+"-"+h.slice(12,16)+"-"+h.slice(16,20)+"-"+h.slice(20);
}
/** Shared encrypted guest session. No Master storage, geometry or UI imports. */
export function openCloudGuest(token:string,rawName:string,signal?:AbortSignal,maxIncoming:number=LIVE_LIMITS.packageBytes){
 signal?.throwIfAborted();const offer=decodeCloudOffer(token),sid=offer.sessionId,uid=offer.memberId,name=text(rawName,"name",80);
 let closed=false,paired=false,receiptView=false,scopedPlayerWrites=false,wire:ReturnType<typeof cloudWire>|null=null,bulkTail:Promise<unknown>=Promise.resolve(),bulkQueued=0;const closeListeners=new Set<()=>void>();
 const requests=new Map<string,{resolve:(v:unknown)=>void;reject:(e:unknown)=>void;timer:ReturnType<typeof setTimeout>}>();
 let resolveReady!:(v:PairRequest)=>void,rejectReady!:(e:unknown)=>void;
 const ready=new Promise<PairRequest>((r,j)=>{resolveReady=r;rejectReady=j});void ready.catch(()=>undefined);
 const timeout=setTimeout(()=>close(),65000),abort=()=>close();
 function close(){if(closed)return;closed=true;signal?.removeEventListener("abort",abort);clearTimeout(timeout);wire?.close();rejectReady(Error("Cloud peer closed"));for(const p of requests.values()){clearTimeout(p.timer);p.reject(Error("Cloud request outcome unknown"))}requests.clear();for(const listener of closeListeners)try{listener()}catch{/* observer */}closeListeners.clear()}
 signal?.addEventListener("abort",abort,{once:true});if(signal?.aborted){close();throw Error("Cloud admission cancelled")}
 function receive(id:string,value:unknown){try{
  if(id===uid&&!paired){const o=exact(value,["ok","value"],"cloud hello");if(o.ok!==true)throw Error("Pairing denied");const p=validatePair(o.value);scope(sid,p.sessionId);scope(uid,p.memberId);if(p.status!=="approved")throw Error("Cloud admission not approved");paired=true;clearTimeout(timeout);signal?.removeEventListener("abort",abort);wire?.setAwaiting(false);resolveReady(p);return}
  const request=requests.get(id);if(!request)throw Error("Unknown cloud response");
  // Keep the request registered until validation and settlement succeed.
  // If validation throws, close() must reject this request as well as its peers.
  if(value instanceof Uint8Array)request.resolve(value);
  else{const o=value as {ok?:unknown;value?:unknown};if(o?.ok===true)request.resolve(exact(value,["ok","value"],"response").value);else if(o?.ok===false){exact(value,["ok"],"response");request.reject(Error("Cloud request denied"))}else throw Error("Invalid cloud response")}
  requests.delete(id);clearTimeout(request.timer);wire?.setAwaiting(requests.size>0);
 }catch{close()}}
 wire=cloudWire(offer,"g",offer.guestAuth,maxIncoming,receive,close);
 async function dispatch(method:string,args:unknown[],ms:number){await ready;if(closed||!wire||requests.size>=8)throw Error("Cloud peer unavailable");const id=secureRequestId();return new Promise<unknown>((resolve,reject)=>{const timer=setTimeout(()=>{requests.delete(id);reject(Error("Cloud request outcome unknown"));close()},ms);requests.set(id,{resolve,reject,timer});wire!.setAwaiting(true);void wire!.send(id,{method,args}).catch(()=>close())})}
 async function call(method:string,args:unknown[],ms=15000){
  if(method!=="asset"&&method!=="package"&&method!=="reader-compat-asset")return dispatch(method,args,ms);
  // Only one large binary response per peer at a time, retaining independent
  // slots for snapshots, commands and receipts. Start the timeout at dispatch.
  if(closed||bulkQueued>=8)throw Error("Cloud asset queue unavailable");bulkQueued++;
  const job=bulkTail.then(()=>dispatch(method,args,300000));bulkTail=job.catch(()=>undefined);
  try{return await job}finally{bulkQueued--}
 }
 // Both new endpoints can receive multiplex frames immediately; transmit
 // interleaved frames only once the old/new host's feature response confirms it.
 void ready.then(()=>call("relay-features",[])).then(v=>{if(v&&typeof v==="object"){if("multiplex" in v&&v.multiplex===true)wire?.enableMultiplex();receiptView="receiptView" in v&&v.receiptView===true;scopedPlayerWrites=receiptView&&"scopedPlayerWrites" in v&&v.scopedPlayerWrites===true}},()=>undefined);
 return {offer,sid,uid,ready,call,close,supportsReceiptView:()=>receiptView,supportsScopedPlayerWrites:()=>scopedPlayerWrites,isClosed:()=>closed,closeListeners,answer:JSON.stringify({protocol:"sc-cloud-v1",inviteId:offer.inviteId,memberId:uid,relayId:offer.relayId,name})};
}
