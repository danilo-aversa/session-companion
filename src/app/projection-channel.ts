import type {ProjectionDTO} from "../domain/map/contracts.ts";
import {validateProjectionDTO} from "../domain/map/projection-dto.ts";
import {validId} from "../domain/adventure/contracts.ts";
const TIMEOUT=3500,BEAT=1000;
const channelName=(id:string)=>{if(!validId(id))throw Error("Invalid projection channel");return "session-companion:projection:v1:"+id;};
type Wire={kind:"hello";subscriber:string}|{kind:"leave";subscriber:string}|{kind:"bye";epoch:string}|{kind:"snapshot";epoch:string;subscriber:string;sequence:number;dto:ProjectionDTO|null};
function object(v:unknown):Record<string,unknown>|null{return v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null;}
const exact=(o:Record<string,unknown>,keys:string[])=>Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
function validWire(v:unknown):Wire|null{const o=object(v);if(!o)return null;if(o.kind==="hello"&&exact(o,["kind","subscriber"])&&validId(o.subscriber))return {kind:"hello",subscriber:o.subscriber};if(o.kind==="leave"&&exact(o,["kind","subscriber"])&&validId(o.subscriber))return {kind:"leave",subscriber:o.subscriber};if(o.kind==="bye"&&exact(o,["kind","epoch"])&&validId(o.epoch))return {kind:"bye",epoch:o.epoch};if(o.kind==="snapshot"&&exact(o,["kind","epoch","subscriber","sequence","dto"])&&validId(o.epoch)&&validId(o.subscriber)&&typeof o.sequence==="number"&&Number.isSafeInteger(o.sequence)&&o.sequence>0){try{return {kind:"snapshot",epoch:o.epoch,subscriber:o.subscriber,sequence:o.sequence,dto:o.dto===null?null:validateProjectionDTO(o.dto)};}catch{return null;}}return null;}
export interface ProjectionPublisher {publish(dto:ProjectionDTO):void;close():void}
export function openProjectionPublisher(channelId:string):ProjectionPublisher{
 const channel=new BroadcastChannel(channelName(channelId)),epoch=crypto.randomUUID(),subscribers=new Map<string,number>();let current:ProjectionDTO|null={schemaVersion:1,version:0,blackout:true,bounds:null,gridMm:1000,shapes:[]},sequence=0,closed=false;
 const send=(subscriber:string)=>channel.postMessage({kind:"snapshot",epoch,subscriber,sequence:++sequence,dto:current} satisfies Wire);
 const broadcast=()=>{const now=Date.now();for(const [subscriber,last] of subscribers){if(now-last>TIMEOUT*2)subscribers.delete(subscriber);else send(subscriber);}};
 const timer=setInterval(broadcast,BEAT);
 channel.onmessage=e=>{const m=validWire(e.data);if(m?.kind==="leave"){subscribers.delete(m.subscriber);return;}if(m?.kind==="hello"){if(!subscribers.has(m.subscriber)&&subscribers.size>=16)return;subscribers.set(m.subscriber,Date.now());send(m.subscriber);}};
 const close=()=>{if(closed)return;closed=true;clearInterval(timer);channel.postMessage({kind:"bye",epoch} satisfies Wire);channel.close();window.removeEventListener("pagehide",close);};window.addEventListener("pagehide",close);
 return {publish(dto){if(closed)throw Error("Projection publisher closed");try{current=validateProjectionDTO(dto);}catch(e){current=null;broadcast();throw e;}broadcast();},close};
}
export function subscribeProjection(channelId:string,onChange:(dto:ProjectionDTO|null)=>void):()=>void{
 const channel=new BroadcastChannel(channelName(channelId));let subscriber=crypto.randomUUID(),epoch:string|null=null,sequence=0,last=0,closed=false,suspended=false;
 // Release the old slot before rotating the subscriber ID or closing.
 const leave=()=>{try{channel.postMessage({kind:"leave",subscriber} satisfies Wire);}catch{/* Publisher expiry remains the fallback. */}};
 const clear=()=>{leave();subscriber=crypto.randomUUID();epoch=null;sequence=0;last=0;onChange(null);};const hello=()=>{if(!closed&&!suspended)channel.postMessage({kind:"hello",subscriber} satisfies Wire);};
 channel.onmessage=e=>{if(closed||suspended)return;const m=validWire(e.data);if(!m){clear();return;}if(m.kind==="bye"){if(m.epoch===epoch)clear();return;}if(m.kind!=="snapshot"||m.subscriber!==subscriber)return;
  if(epoch!==null&&m.epoch!==epoch){clear();return;}if(m.sequence<=sequence){clear();return;}
  epoch=m.epoch;sequence=m.sequence;last=Date.now();onChange(m.dto);
 };
 channel.onmessageerror=clear;onChange(null);hello();
 const timer=setInterval(()=>{if(last&&Date.now()-last>TIMEOUT)clear();hello();},BEAT);
 const suspend=()=>{suspended=true;clear();},resume=()=>{if(closed)return;suspended=false;clear();hello();};
 const close=()=>{if(closed)return;closed=true;clearInterval(timer);leave();channel.close();window.removeEventListener("pagehide",suspend);window.removeEventListener("pageshow",resume);};window.addEventListener("pagehide",suspend);window.addEventListener("pageshow",resume);return close;
}
