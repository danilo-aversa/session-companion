/** Local native Host bridge. Detection is advisory; no cross-origin owner command.
 * Guests always execute the HTTPS public application, never untrusted LAN HTTP JS.
 * LAN HTTP carries encrypted rendezvous only; the ECDH host key is pinned in the QR.
 */
export const HOST_ORIGIN="http://127.0.0.1:4184";
export const HOST_APP=HOST_ORIGIN+"/session-companion/";
export const PUBLIC_APP="https://danilo-aversa.github.io/session-companion/";
export const HOST_PROTOCOL="sc-host-v1";
export const isNativeHostOrigin=()=>typeof location!=="undefined"&&location.origin===HOST_ORIGIN&&location.pathname.startsWith("/session-companion/");
const hex=(value:unknown,n:number):value is string=>typeof value==="string"&&value.length===n&&/^[a-f0-9]+$/.test(value);
export function privateLanIPv4(value:unknown):value is string{
 if(typeof value!=="string"||! /^(?:0|[1-9][0-9]{0,2})(?:\.(?:0|[1-9][0-9]{0,2})){3}$/.test(value))return false;
 const [a,b,c,d]=value.split(".").map(Number) as [number,number,number,number];
 return [a,b,c,d].every(x=>x<=255)&&(a===10||a===172&&b>=16&&b<=31||a===192&&b===168);
}
export function localLanOrigin(value:unknown):string|null{
 if(typeof value!=="string")return null;
 const match=/^http:\/\/([^:]+):4185$/.exec(value);
 return match&&privateLanIPv4(match[1])?value:null;
}
export type NativeHostReadiness={protocol:"sc-host-v1";state:"ready";appUrl:string;lanOrigin:string|null;candidate:string};
export type NativeHostProbe={state:"ready";host:NativeHostReadiness}|{state:"unreachable"|"incompatible"};
export async function probeNativeHost(signal?:AbortSignal):Promise<NativeHostProbe>{
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),2500),abort=()=>controller.abort();
 signal?.addEventListener("abort",abort,{once:true});if(signal?.aborted)controller.abort();
 try{
  const response=await fetch(HOST_ORIGIN+"/host/v1/ready",{signal:controller.signal,cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",...(location.protocol==="https:"?{targetAddressSpace:"loopback" as const}:{})});
  if(!response.ok)return {state:"unreachable"};
  const reader=response.body?.getReader();if(!reader)return {state:"incompatible"};const chunks:Uint8Array[]=[];let total=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>4096){await reader.cancel();return {state:"incompatible"}}chunks.push(value)}}finally{reader.releaseLock()}
  const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}
  const x=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  if(!x||x.protocol!==HOST_PROTOCOL||x.state!=="ready"||x.appUrl!==HOST_APP||typeof x.candidate!=="string"||! /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(x.candidate)||x.lanOrigin!==""&&!localLanOrigin(x.lanOrigin))return {state:"incompatible"};
  return {state:"ready",host:{protocol:HOST_PROTOCOL,state:"ready",appUrl:HOST_APP,lanOrigin:localLanOrigin(x.lanOrigin),candidate:x.candidate}};
 }catch{return {state:"unreachable"}}finally{clearTimeout(timer);signal?.removeEventListener("abort",abort)}
}
/** Call only from an explicit click. Success of URI dispatch is not readiness. */
export function launchNativeHost(){location.href="sessioncompanion://start"}
export type NativeTableRoute={token:string;endpoint:string;pin:string};
const KEY="sc-native-table-route-v1";
let guestRoute:NativeTableRoute|null=null,ownerRoute:NativeTableRoute|null=null;
function checkedRoute(value:unknown):NativeTableRoute|null{
 if(!value||typeof value!=="object")return null;const x=value as Record<string,unknown>,endpoint=localLanOrigin(x.endpoint);
 return endpoint&&hex(x.token,64)&&hex(x.pin,64)?{token:x.token,endpoint,pin:x.pin}:null;
}
export function retainNativeGuestRoute(token:string,ip:string,pin:string){
 if(location.origin!==new URL(PUBLIC_APP).origin||!privateLanIPv4(ip)||!hex(token,64)||!hex(pin,64))throw Error("Invalid local table invitation");
 guestRoute={token,endpoint:"http://"+ip+":4185",pin};try{sessionStorage.setItem(KEY,JSON.stringify(guestRoute))}catch{/* in-memory fallback */}
}
export function currentNativeGuestRoute(token?:string):NativeTableRoute|null{
 if(typeof location==="undefined"||location.origin!==new URL(PUBLIC_APP).origin)return null;
 if(!guestRoute)try{guestRoute=checkedRoute(JSON.parse(sessionStorage.getItem(KEY)??"null"))}catch{/* no stored route */}
 return guestRoute&&(token===undefined||guestRoute.token===token)?guestRoute:null;
}
export function clearNativeGuestRoute(){guestRoute=null;try{sessionStorage.removeItem(KEY)}catch{/* no retained route */}}
export function updateNativeGuestToken(old:string,next:string){const route=currentNativeGuestRoute(old);if(!route||!hex(next,64))return;guestRoute={...route,token:next};try{sessionStorage.setItem(KEY,JSON.stringify(guestRoute))}catch{/* in-memory fallback */}}
export function retainNativeOwnerRoute(token:string,endpoint:string,pin:string){const route=checkedRoute({token,endpoint,pin});if(!isNativeHostOrigin()||!route)throw Error("Local Host route unavailable");ownerRoute=route}
export function nativeTableLink(token:string,proof?:string):string|null{
 if(!isNativeHostOrigin())return null;const r=ownerRoute;
 if(!r||r.token!==token||proof!==undefined&&!hex(proof,32))throw Error("Local table not ready");
 const ip=new URL(r.endpoint).hostname;
 return PUBLIC_APP+"#/live/join/"+(proof?"local-reader":"local")+"/"+ip+"/"+r.token+"/"+r.pin+(proof?"/"+proof:"");
}
