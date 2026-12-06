import {validId} from "../domain/adventure/contracts";
export type HostPlayIntent={id:string;revision:string;digest:string};
export type HostLaunchConfig={entry:URL;discovery:URL;download:URL|null};
export type HostReadiness={state:"ready";ownerUrl:string;version:string}|{state:"starting"}|{state:"incompatible"}|{state:"unreachable"};
const loopback=(host:string)=>host==="127.0.0.1"||host==="localhost"||host==="[::1]";
const clean=(url:URL)=>!url.username&&!url.password&&!url.search&&!url.hash;
export function parseHostLaunchConfig(entry:string|undefined,discovery:string|undefined,download?:string):HostLaunchConfig|null{
 if(!entry||!discovery)return null;
 try{const e=new URL(entry),d=new URL(discovery),a=download?new URL(download):null;
 if(e.protocol!=="https:"||!clean(e)||!loopback(d.hostname)||!(d.protocol==="http:"||d.protocol==="https:")||!clean(d)||d.pathname==="/"||a&&(a.protocol!=="https:"||!clean(a)))return null;
 return {entry:e,discovery:d,download:a};}catch{return null}
}
export function hostPlayHash(intent:HostPlayIntent){if(!validId(intent.id)||!validId(intent.revision)||!/^[a-f0-9]{64}$/.test(intent.digest))throw Error("Invalid campaign selection");return "#/host/play/"+intent.id+"/"+intent.revision+"/"+intent.digest}
export function readHostPlayIntent(hash:string):HostPlayIntent|null{const m=/^#\/host\/play\/([A-Za-z0-9_-]{1,128})\/([A-Za-z0-9_-]{1,128})\/([a-f0-9]{64})$/.exec(hash);return m?{id:m[1]!,revision:m[2]!,digest:m[3]!}:null}
export function validateHostReadiness(value:unknown,config:HostLaunchConfig):HostReadiness{
 if(!value||typeof value!=="object"||Array.isArray(value))return {state:"unreachable"};
 const v=value as Record<string,unknown>;
 if(v.protocol!==1)return {state:"incompatible"};
 if(v.status==="starting")return {state:"starting"};
 if(v.status!=="ready"||typeof v.ownerUrl!=="string"||typeof v.version!=="string"||! /^[A-Za-z0-9.+_-]{1,64}$/.test(v.version))return {state:"unreachable"};
 try{const url=new URL(v.ownerUrl);if(url.origin!==config.discovery.origin||!loopback(url.hostname)||!clean(url))return {state:"unreachable"};return {state:"ready",ownerUrl:url.href,version:v.version}}catch{return {state:"unreachable"}}
}
export async function probeHost(config:HostLaunchConfig,signal:AbortSignal):Promise<HostReadiness>{
 try{const response=await fetch(config.discovery.href,{method:"GET",mode:"cors",cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",signal});
 if(!response.ok||!response.headers.get("content-type")?.toLowerCase().includes("application/json"))return {state:"unreachable"};
 const body=await response.text();if(body.length>4096)return {state:"unreachable"};return validateHostReadiness(JSON.parse(body),config);
 }catch{return {state:"unreachable"}}
}
export function hostOwnerPlayUrl(ownerUrl:string,intent?:HostPlayIntent){const url=new URL(ownerUrl);if(!loopback(url.hostname)||!clean(url)||!["http:","https:"].includes(url.protocol))throw Error("Invalid local Host address");if(intent)url.hash=hostPlayHash(intent);return url.href}
