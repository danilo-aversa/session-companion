import assert from "node:assert/strict";import {config,owner,noLeak} from "./local-env.mjs";
const cfg=config();
// Exact local API only. No redirect, no stdout request/response body, no bearer in error.
export async function http(path,{token,method="GET",json,body,headers={}}={}){
 assert.ok(path.startsWith("/")&&!path.startsWith("//")&&!path.includes(".."),"Invalid local API path");
 const response=await fetch(cfg.url+path,{method,headers:{apikey:cfg.publishableKey,...(token?{authorization:"Bearer "+token}:{}),...(json!==undefined?{"content-type":"application/json"}:{}),...headers},body:json===undefined?body:JSON.stringify(json),redirect:"error",signal:AbortSignal.timeout(15000)});
 const bytes=new Uint8Array(await response.arrayBuffer());let value;try{value=JSON.parse(new TextDecoder().decode(bytes));}catch{value=null;}
 return {status:response.status,ok:response.ok,value,bytes,isJson:response.headers.get("content-type")?.includes("json")??false};
}
export async function authenticate(permanent=false){
 const x=permanent?await http("/auth/v1/token?grant_type=password",{method:"POST",json:owner()}):await http("/auth/v1/signup",{method:"POST",json:{data:{qa:"isolated-fixture"}}});
 assert.ok(x.ok&&typeof x.value?.access_token==="string"&&x.value?.user?.id,"Actual local Auth failed (HTTP "+x.status+")");
 return {token:x.value.access_token,uid:x.value.user.id,anonymous:x.value.user.is_anonymous};
}
export const rpc=(identity,name,json={})=>http("/rest/v1/rpc/"+name,{token:identity?.token,method:"POST",json});
export function success(x,label){assert.ok(x.ok,label+" HTTP status "+x.status);assert.ok(!["denied","invalid","rate-limited"].includes(x.value?.kind),label+" application denial ("+(["denied","invalid","rate-limited"].includes(x.value?.kind)?x.value.kind:"unknown")+")");return x.value;}
export function reject(x,label){
 noLeak(x.value);
 assert.ok((!x.ok&&[400,401,403,404,405,406,409,422].includes(x.status))||x.ok&&x.isJson&&(x.value===null||Array.isArray(x.value)&&x.value.length===0||["denied","invalid"].includes(x.value?.kind)),label+" did not produce an explicit denial (HTTP "+x.status+")");
}
export function assertNoAuthMaterial(value){const s=JSON.stringify(value);assert.ok(!/"(?:access_token|refresh_token|service_role|authorization|nonce_hash|code_hash)"\s*:/.test(s),"Bearer/secret field in application payload");}
