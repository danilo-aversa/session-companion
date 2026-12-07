import type {GuestCapability,PairRequest} from "../domain/live/contracts.ts";
import type {LanHostService,LanGuest} from "./lan-service.ts";
// The legacy Reader supplies a narrow guest factory; never evaluate the Master graph on that device.
type ReaderGuestFactory=(token:string,name:string,signal:AbortSignal)=>LanGuest;
import {CLOUD_ORIGIN,cloudRpc,CloudHttpError} from "./cloud-config.ts";
import {cloudHash,cloudSecret,type CloudPeer} from "./cloud-channel.ts";
import {secret} from "./lan-channel.ts";
import {hasStoredLanPending,promoteStoredLanPending,clearStoredLanPending} from "./lan-pending.ts";
import {acquirePlayerBrowserLock,clearPlayerVault,loadPlayerVault,playerVaultLoaded,playerVaultValue,playerResumeLifetime,savePlayerVault,retirePlayerVault,playerBrowserLockTicket} from "./player-resume-store.ts";
import {digestBytes} from "../domain/adventure/zip.ts";
import {exact,text} from "../domain/character/validate.ts";
import {uuid} from "../domain/live/validate.ts";
import {HOST_ORIGIN,localLanOrigin,isNativeHostOrigin,probeNativeHost,currentNativeGuestRoute,retainNativeOwnerRoute,updateNativeGuestToken,clearNativeGuestRoute} from "./native-host.ts";
const enc=new TextEncoder(),dec=new TextDecoder("utf-8",{fatal:true});
const MAX=128*1024;
function origin(raw:string){const u=new URL(raw);if((u.protocol!=="https:"&&!(u.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(u.hostname)))||u.username||u.password||u.search||u.hash||u.pathname!=="/")throw Error("Invalid signaling endpoint");return u.origin}
export function configuredSignaling():string|null{
 if(isNativeHostOrigin())return HOST_ORIGIN;
 // The public deployment always uses the authorized HTTPS relay. Only a
 // non-public local development/QA origin can select an existing test endpoint.
 const diagnostic=import.meta.env.VITE_SC_SIGNALING_URL as string|undefined;
 if(typeof location!=="undefined"&&location.origin!=="https://danilo-aversa.github.io"&&diagnostic)return origin(diagnostic);
 return CLOUD_ORIGIN;
}
async function guestAuth(key:string){return digestBytes(enc.encode("sc-signal-guest-v1:"+key))}
async function aes(key:string){return crypto.subtle.importKey("raw",await crypto.subtle.digest("SHA-256",enc.encode("sc-signal-encryption-v1:"+key)),{name:"AES-GCM"},false,["encrypt","decrypt"])}
function b64(bytes:Uint8Array){return btoa(Array.from(bytes,b=>String.fromCharCode(b)).join("")).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"")}
function unb64(value:unknown){if(typeof value!=="string"||value.length>120000||!/^[A-Za-z0-9_-]+$/.test(value))throw Error("Invalid encrypted signaling data");return Uint8Array.from(atob(value.replaceAll("-","+").replaceAll("_","/")),x=>x.charCodeAt(0))}
async function seal(key:string,room:string,kind:"offer"|"answer"|"request",value:string){const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(room+":"+kind)},await aes(key),enc.encode(value))),data=new Uint8Array(iv.length+cipher.length);data.set(iv);data.set(cipher,iv.length);return b64(data)}
async function unseal(key:string,room:string,kind:"offer"|"answer"|"request",raw:unknown){const data=unb64(raw);if(data.length<28)throw Error("Invalid signaling ciphertext");return dec.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:data.slice(0,12),additionalData:enc.encode(room+":"+kind)},await aes(key),data.slice(12)))}
class SignalingHttpError extends Error{constructor(readonly status:number){super(status===429?"Signaling rate limit reached":`Signaling unavailable (${status})`)}}
const retryable=(e:unknown)=>!(e instanceof SignalingHttpError)||[408,429,502,503,504].includes(e.status);
async function rpc(endpoint:string,path:string,auth:string|null,method="GET",body?:unknown,signal?:AbortSignal){if(endpoint===CLOUD_ORIGIN){try{return await cloudRpc(path,auth,method,body,signal)}catch(e){if(e instanceof CloudHttpError)throw new SignalingHttpError(e.status);throw e}}const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000),abort=()=>controller.abort();signal?.addEventListener("abort",abort,{once:true});if(signal?.aborted)controller.abort();try{const res=await fetch(endpoint+path,{method,headers:{...(auth?{Authorization:"Bearer "+auth}:{}),...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:controller.signal,credentials:"omit",redirect:"error",cache:"no-store",referrerPolicy:"no-referrer",...(typeof location!=="undefined"&&location.protocol==="https:"?(localLanOrigin(endpoint)?{targetAddressSpace:"local" as const}:endpoint===HOST_ORIGIN?{targetAddressSpace:"loopback" as const}:{}):{})});if(!res.ok)throw new SignalingHttpError(res.status);const reader=res.body?.getReader();if(!reader)throw Error("Signaling response unavailable");let length=0;const chunks:Uint8Array[]=[];try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>MAX){await reader.cancel();throw Error("Signaling response limit")}chunks.push(value)}}finally{reader.releaseLock()}const bytes=new Uint8Array(length);let off=0;for(const c of chunks){bytes.set(c,off);off+=c.length}return JSON.parse(dec.decode(bytes)) as unknown}finally{clearTimeout(timer);signal?.removeEventListener("abort",abort)}}
export async function verifyConfiguredSignaling(protocol:"legacy"|"table"="legacy",signal?:AbortSignal,rawEndpoint?:string){
 const endpoint=rawEndpoint?(currentNativeGuestRoute()?.endpoint===rawEndpoint?rawEndpoint:origin(rawEndpoint)):configuredSignaling();if(!endpoint)throw Error("Online pairing is not configured in this build. Local preparation remains available.");
 // Cold-start is automatic for active Play, bounded, and cancellable. Never
 // announce a QR against a legacy server that cannot serve reusable claims.
 const deadline=Date.now()+(endpoint.startsWith("https:")?75000:0);
 const waitSignal=signal??new AbortController().signal;
 for(;;){if(waitSignal.aborted)throw Error("Pairing cancelled");if(navigator.onLine===false&&!isNativeHostOrigin()&&currentNativeGuestRoute()?.endpoint!==endpoint)throw Error("Internet unavailable for guest pairing; local session remains available");
 try{const health=exact(await rpc(endpoint,protocol==="table"?"/health/table-v1":"/health",null,"GET",undefined,waitSignal),protocol==="table"?["ok","protocol"]:["ok"],"signal health");if(health.ok!==true||protocol==="table"&&health.protocol!=="sc-table-v1")throw Error("Pairing service protocol differs");return endpoint}
 catch(e){if(waitSignal.aborted||!retryable(e)||Date.now()>=deadline)throw Error("Pairing service unavailable; the local session is unchanged.",{cause:e});await delay(1500,waitSignal)}
 }
}
const delay=(ms:number,signal:AbortSignal)=>new Promise<void>((resolve,reject)=>{if(signal.aborted){reject(Error("Invitation cancelled"));return}const abort=()=>{clearTimeout(timer);reject(Error("Invitation cancelled"))};const timer=setTimeout(()=>{signal.removeEventListener("abort",abort);resolve()},ms);signal.addEventListener("abort",abort,{once:true})});
export interface OnlineLanInvite{token:string;inviteId:string;capability:GuestCapability;expiresAt:string;ready:Promise<PairRequest>;cancel():void}
/** Host app polls ephemeral encrypted answer, not game state. Token belongs in URL fragment only. */
export async function createOnlineLanInvite(host:LanHostService,sid:string,capability:GuestCapability,rawEndpoint=configuredSignaling()):Promise<OnlineLanInvite>{
 if(!rawEndpoint)throw Error("Online signaling is not configured in this build");const endpoint=origin(rawEndpoint),room=secret().slice(0,32),key=secret().slice(0,32),hostAuth=secret(),controller=new AbortController();
 const invite=await host.createOffer(sid,capability,undefined,controller.signal),expires=Date.parse(invite.expiresAt),auth=await guestAuth(key);
 try{const response=exact(await rpc(endpoint,"/rooms",hostAuth,"POST",{room,guestHash:await digestBytes(enc.encode(auth)),offer:await seal(key,room,"offer",invite.offer),expires}),["ok"],"signal");if(response.ok!==true)throw Error("Invitation unavailable")}catch(e){host.cancelOffer(invite.inviteId);throw e}
 const cleanup=()=>rpc(endpoint,"/rooms/"+room,hostAuth,"DELETE").catch(()=>undefined);
 let unregister:()=>void;try{unregister=host.onOfferCancelled(invite.inviteId,()=>{controller.abort();void cleanup()})}catch(e){host.cancelOffer(invite.inviteId);await cleanup();throw e}
 const ready=(async()=>{try{while(Date.now()<expires&&!controller.signal.aborted){let answer:unknown;try{answer=exact(await rpc(endpoint,"/rooms/"+room+"/answer",hostAuth,"GET",undefined,controller.signal),["value"],"signal").value}catch(e){if(controller.signal.aborted||!retryable(e))throw e;await delay(1500,controller.signal);continue}if(answer!==null)return await host.acceptAnswer(await unseal(key,room,"answer",answer),controller.signal);await delay(750,controller.signal)}throw Error("Invitation expired")}finally{unregister();host.cancelOffer(invite.inviteId);await cleanup()}})();void ready.catch(()=>undefined);
 return {token:room+key,inviteId:invite.inviteId,capability,expiresAt:invite.expiresAt,ready,cancel(){controller.abort();host.cancelOffer(invite.inviteId);void cleanup()}};
}
export async function joinOnlineLanInvitation(token:string,name:string,rawEndpoint=configuredSignaling(),expectedRole?:GuestCapability):Promise<LanGuest>{
 if(!rawEndpoint)throw Error("Online signaling is not configured in this build");if(!/^[a-f0-9]{64}$/.test(token))throw Error("Invalid invitation");const endpoint=origin(rawEndpoint),room=token.slice(0,32),key=token.slice(32),auth=await guestAuth(key);
 const raw=exact(await rpc(endpoint,"/rooms/"+room+"/offer",auth),["value"],"signal").value,guest=await (await import("./lan-service.ts")).prepareLanGuest(await unseal(key,room,"offer",raw),name);
 try{if(expectedRole&&guest.capability!==expectedRole)throw Error("Invitation role mismatch");const response=exact(await rpc(endpoint,"/rooms/"+room+"/answer",auth,"PUT",{answer:await seal(key,room,"answer",guest.answer)}),["ok"],"signal");if(response.ok!==true)throw Error("Invitation unavailable");await guest.ready;return guest}catch(e){guest.close();throw e}
}

/** Table credentials are fragment-only. Each device establishes a fresh ECDH
 * secret with the host's public key, read via HTTPS from its host-owned lobby.
 * Shared QR holders cannot decrypt other claims or publish a host offer. */
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
function fromHex(raw:unknown,length:number){if(typeof raw!=="string"||raw.length!==length*2||! /^[a-f0-9]+$/.test(raw))throw Error("Invalid table credential");return Uint8Array.from(raw.match(/../g)!,x=>parseInt(x,16))}
async function tableKeys(serialized?:string){
 if(serialized){const jwk=checkedTableKey(serialized);const privateKey=await crypto.subtle.importKey("jwk",jwk,{name:"ECDH",namedCurve:"P-256"},false,["deriveBits"]);const publicKey=await crypto.subtle.importKey("jwk",{kty:"EC",crv:"P-256",x:jwk.x!,y:jwk.y!,ext:true},{name:"ECDH",namedCurve:"P-256"},true,[]);return {privateKey,publicKey:hex(new Uint8Array(await crypto.subtle.exportKey("raw",publicKey)))}}
 const keys=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},false,["deriveBits"]);return {privateKey:keys.privateKey,publicKey:hex(new Uint8Array(await crypto.subtle.exportKey("raw",keys.publicKey)))}
}
export function checkedTableKey(serialized:string):JsonWebKey{
 if(typeof serialized!=="string"||serialized.length>1024)throw Error("Invalid private table key");const x=exact(JSON.parse(serialized),["kty","crv","x","y","d"],"private table key");
 const coordinate=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9_-]{43}$/.test(v);
 if(x.kty!=="EC"||x.crv!=="P-256"||!coordinate(x.x)||!coordinate(x.y)||!coordinate(x.d))throw Error("Invalid private table key");
 return {kty:"EC",crv:"P-256",x:x.x,y:x.y,d:x.d,ext:false,key_ops:["deriveBits"]};
}
export async function ensureTableKey(credential:TableLobbyCredential):Promise<TableLobbyCredential>{
 if(credential.privateKey){checkedTableKey(credential.privateKey);return credential}
 const keys=await crypto.subtle.generateKey({name:"ECDH",namedCurve:"P-256"},true,["deriveBits"]),jwk=await crypto.subtle.exportKey("jwk",keys.privateKey);
 const privateKey=JSON.stringify({kty:jwk.kty,crv:jwk.crv,x:jwk.x,y:jwk.y,d:jwk.d});checkedTableKey(privateKey);return {...credential,privateKey}
}
async function qrProof(key:string,scope:string,publicKey:string){const k=await crypto.subtle.importKey("raw",fromHex(key,16).buffer as ArrayBuffer,{name:"HMAC",hash:"SHA-256"},false,["sign"]);return hex(new Uint8Array(await crypto.subtle.sign("HMAC",k,enc.encode("sc-table-claim-v1:"+scope+":"+publicKey))))}

async function claimKey(privateKey:CryptoKey,publicKey:unknown,scope:string){const raw=fromHex(publicKey,65);if(raw[0]!==4)throw Error("Invalid table public key");const pub=await crypto.subtle.importKey("raw",raw.buffer as ArrayBuffer,{name:"ECDH",namedCurve:"P-256"},false,[]);const shared=await crypto.subtle.deriveBits({name:"ECDH",public:pub},privateKey,256);return digestBytes(enc.encode("sc-table-ecdh-v1:"+scope+":"+hex(new Uint8Array(shared))))}
function approvedRole(value:unknown):GuestCapability{if(value!=="player"&&value!=="projection"&&value!=="reader")throw Error("Invalid table role");return value}
function expiry(value:unknown){if(typeof value!=="number"||!Number.isSafeInteger(value)||value<=Date.now()||value>Date.now()+660000)throw Error("Invalid table expiry");return value}
function tableParts(token:string){if(!/^[a-f0-9]{64}$/.test(token))throw Error("Invalid table QR");return {room:token.slice(0,32),key:token.slice(32)}}
const tableTag=(sid:string)=>digestBytes(enc.encode("sc-table-tag-v1:"+sid));
const RETIRED_RESUME="sc-table-retired-resume-v1",MISSING_RESUME="sc-table-missing-resume-v1";
const equalProof=(a:unknown,b:string)=>typeof a==="string"&&/^[a-f0-9]{32}$/.test(a)&&a===b;
export interface TableLobbyStatus {token:string;expiresAt:string;readerProof:string}
export interface TableLobby {status:TableLobbyStatus;stop(preserve?:boolean):Promise<void>}
export interface TableLobbyCredential {token:string;hostAuth:string;privateKey?:string}
export function newTableLobbyCredential():TableLobbyCredential{return {token:secret(),hostAuth:secret()}}
type ClaimJob={controller:AbortController;offerId?:string};
export async function openTableLobby(host:LanHostService,sid:string,onStatus:(value:TableLobbyStatus)=>void,onFailure:(error:Error)=>void,signal:AbortSignal,rawEndpoint?:string,credential:TableLobbyCredential=newTableLobbyCredential()):Promise<TableLobby>{
 const local=isNativeHostOrigin()&&rawEndpoint===undefined;
 const expectedCandidate=import.meta.env.VITE_SC_BUILD_CANDIDATE as string|undefined;
 const endpoint=await verifyConfiguredSignaling("table",signal,rawEndpoint),cloud=endpoint===CLOUD_ORIGIN;if(signal.aborted)throw Error("Table closed");
 const native=local?await probeNativeHost(signal):null;if(local&&(!credential.privateKey||native?.state!=="ready"||!native.host.lanOrigin))throw Error("Local network unavailable; check Host and private network access");
 if(local&&(!expectedCandidate||! /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(expectedCandidate)||native?.state!=="ready"||native.host.candidate!==expectedCandidate))throw Error("Local application and installed Host versions differ; reopen the updated Host");
 const {room,key}=tableParts(credential.token),hostAuth=credential.hostAuth;fromHex(hostAuth,32);const keys=await tableKeys(credential.privateKey),guestHash=await digestBytes(enc.encode(await guestAuth(key)));
 const generation=await host.tableGeneration(sid),tag=await tableTag(sid),base="/tables/"+room,controller=new AbortController(),jobs=new Map<string,ClaimJob>();let stopped=false,cleanup:Promise<void>|null=null,expires=0,readerProof=secret().slice(0,32),readerExpires=Date.now()+600000;
 const pin=local?await digestBytes(enc.encode(keys.publicKey)):"";let lanOrigin=native?.state==="ready"?native.host.lanOrigin:null;
 if(lanOrigin)retainNativeOwnerRoute(room+key,lanOrigin,pin);
 const info=()=>({token:room+key,expiresAt:new Date(expires).toISOString(),readerProof});
 function stop(preserve=false):Promise<void>{
  if(!stopped){stopped=true;controller.abort();signal.removeEventListener("abort",abortLobby);for(const j of jobs.values()){j.controller.abort();if(j.offerId)host.cancelOffer(j.offerId)}jobs.clear();}
  // Transient network failure/restart may keep the same owned QR row, but
  // a later explicit stop or rotation must still be able to remove it.
  if(cleanup)return cleanup;
  if(cloud&&preserve)return Promise.resolve();
  cleanup=rpc(endpoint,base,hostAuth,"DELETE").then(()=>undefined,()=>undefined);return cleanup;
 }
 const abortLobby=()=>{void stop()};
 signal.addEventListener("abort",abortLobby,{once:true});if(signal.aborted){await stop();throw Error("Table closed")}
 async function renew(){
  const renewal=exact(await rpc(endpoint,base,hostAuth,"PUT",undefined,controller.signal),["expires"],"table expiry");
  expires=expiry(renewal.expires);
 }
 async function register(){
  // Recover the persisted owner capability first. A refresh or a lost create
  // response must not delete an existing table or rotate the shared QR.
  const hostProof=cloud?await qrProof(key,"host:"+room+":"+tag,keys.publicKey):undefined;
  const body={table:room,guestHash,publicKey:keys.publicKey,tag,...(hostProof?{hostProof}:{})};
  if(cloud){
   let existing=false;
   try{await renew();existing=true}catch(e){if(!(e instanceof SignalingHttpError)||e.status!==404)throw e}
   if(existing){
    const metadata=exact(await rpc(endpoint,base,await guestAuth(key),"GET",undefined,controller.signal),["publicKey","tag","expires","hostProof"],"table identity");
    expiry(metadata.expires);
    if(metadata.tag!==tag)throw Error("Stored table belongs to a different session");
    if(metadata.publicKey===keys.publicKey&&metadata.hostProof===hostProof)return;
    // Owner renewal succeeded but the registered public key is stale (e.g.
    // an older build did not persist its ECDH key). Repair only this exact
    // owned lobby, never rotate the QR or overwrite another owner's table.
    await rpc(endpoint,base,hostAuth,"DELETE",undefined,controller.signal);
   }
  }
  try{const result=exact(await rpc(endpoint,"/tables",hostAuth,"POST",body,controller.signal),["ok"],"table");if(result.ok!==true)throw Error("Table unavailable")}
  catch(e){
   // POST may have committed even if the HTTP response was lost. Only this
   // exact owner capability can renew; a foreign collision still fails closed.
   if(!cloud||controller.signal.aborted||e instanceof SignalingHttpError&&e.status!==409&&!retryable(e))throw e;
   await renew();return;
  }
  await renew();
 }
 try{
  if(!cloud)await rpc(endpoint,base,hostAuth,"DELETE",undefined,controller.signal).catch(e=>{if(!(e instanceof SignalingHttpError)||e.status!==404)throw e});
  await register();
  if(cloud){
   // Offered/answered claims from a crashed Master have no live local job.
   // Preserve requested claims, remove only orphaned negotiations so guests
   // can immediately retry using their same pending device identity.
   const response=exact(await rpc(endpoint,base+"/claims",hostAuth,"GET",undefined,controller.signal),["claims"],"table claims");
   if(!Array.isArray(response.claims)||response.claims.length>12)throw Error("Table claim limit");
   for(const raw of response.claims){const c=exact(raw,["id","publicKey","request","phase"],"table claim");fromHex(c.id,16);
    if(c.phase==="offered"||c.phase==="answered")await rpc(endpoint,base+"/claims/"+c.id,hostAuth,"DELETE",undefined,controller.signal).catch(e=>{if(!(e instanceof SignalingHttpError)||e.status!==404)throw e});
   }
  }
  if(stopped)throw Error("Table closed");onStatus(info())
 }catch(e){await stop(cloud&&!signal.aborted&&retryable(e));throw e}
 async function process(raw:unknown,id:string,job:ClaimJob){
  const path=base+"/claims/"+id,scope=room+":"+id;let retainedDenial=false,cloudPeer:CloudPeer|null=null,cloudAccepted=false;
  try{
   const row=exact(raw,["id","publicKey","request","phase"],"table claim"),shared=await claimKey(keys.privateKey,row.publicKey,scope);
   const decoded=JSON.parse(await unseal(shared,scope,"request",row.request));
   const replacement=(local||cloud)&&decoded!==null&&typeof decoded==="object"&&Object.prototype.hasOwnProperty.call(decoded,"replacement");
   const request=exact(decoded,["role","name","readerProof","resume","resumeHash",...(local?["qrProof","candidate"]:cloud?["qrProof"]:[]),...(replacement?["replacement"]:[])],"table request");
   if((local||cloud)&&(local&&request.candidate!==expectedCandidate||typeof row.publicKey!=="string"||request.qrProof!==await qrProof(key,scope,row.publicKey)))throw Error("Table proof denied");
   const role=approvedRole(request.role),name=text(request.name,"device name",80);void name;
   fromHex(request.resumeHash,32);const resumeHash=request.resumeHash as string;let memberId:string|undefined,resumeSecret:string|undefined,newMemberId:string|undefined,replacesMemberId:string|undefined;
   if(replacement){
    const prior=exact(request.replacement,["room","memberId"],"retired device");
    fromHex(prior.room,16);if(prior.room===room)throw Error("A rotated table QR is required");
    replacesMemberId=uuid(prior.memberId);
   }
   if(request.resume!==null){const resume=exact(request.resume,["memberId","secret","pending"],"resume proof");memberId=uuid(resume.memberId);fromHex(resume.secret,32);resumeSecret=resume.secret as string;
    if(typeof resume.pending!=="boolean"||await digestBytes(enc.encode(resumeSecret))!==resumeHash)throw Error("Invalid resume proof");
    const result=await host.checkTableResume(sid,memberId,role,resumeSecret);
    if(result==="missing"&&resume.pending===true){newMemberId=memberId;memberId=undefined;resumeSecret=undefined}
    else if((result==="retired"||result==="missing")&&(local||cloud)){
      if(stopped||job.controller.signal.aborted||await host.tableGeneration(sid)!==generation)throw Error("Table closed");
      // Authenticated, encrypted negative result, never an SDP offer or permission.
      // Keep it readable until guest DELETE or the bounded claim TTL.
      const reply=exact(await rpc(endpoint,path+"/offer",hostAuth,"PUT",{value:await seal(shared,scope,"offer",result==="retired"?RETIRED_RESUME:MISSING_RESUME)},job.controller.signal),["ok"],"retired resume");
      retainedDenial=reply.ok===true;return;
     }
     else if(result!=="approved")throw Error("Rejoin denied")
   }
   if(!memberId&&role==="reader"&&(Date.now()>=readerExpires||!equalProof(request.readerProof,readerProof)))throw Error("Reader proof required");
   if(stopped||job.controller.signal.aborted)throw Error("Table closed");
   const claim={resumeHash,generation,...(memberId&&resumeSecret?{memberId,resumeSecret}:{}),...(newMemberId?{newMemberId}:{}),...(replacesMemberId?{replacesMemberId}:{})};
   if(cloud){
    const ownerAuth=cloudSecret(),guestAuth=cloudSecret(),relayId=cloudSecret().slice(0,32),inviteId=crypto.randomUUID(),actor=memberId??newMemberId??crypto.randomUUID();
    cloudPeer={ownerAuth,offer:{protocol:"sc-cloud-v1",sessionId:sid,memberId:actor,inviteId,capability:role,expiresAt:new Date(Date.now()+90000).toISOString(),relayId,secret:cloudSecret(),guestAuth}};
    const created=exact(await rpc(endpoint,path+"/peer",hostAuth,"POST",{id:relayId,ownerHash:await cloudHash(ownerAuth),guestHash:await cloudHash(guestAuth)},job.controller.signal),["ok"],"cloud peer");
    if(created.ok!==true||stopped||job.controller.signal.aborted)throw Error("Cloud peer unavailable");
   }
   const offer=cloudPeer?{offer:JSON.stringify(cloudPeer.offer),inviteId:cloudPeer.offer.inviteId}:await host.createOffer(sid,role,claim,job.controller.signal);if(!cloudPeer)job.offerId=offer.inviteId;
   if(stopped||job.controller.signal.aborted)throw Error("Table closed");
   const response=exact(await rpc(endpoint,path+"/offer",hostAuth,"PUT",{value:await seal(shared,scope,"offer",offer.offer)},job.controller.signal),["ok"],"table offer");if(response.ok!==true)throw Error("Offer denied");
   const deadline=Date.now()+65000;
   while(!stopped&&!job.controller.signal.aborted&&Date.now()<deadline){
    let value:unknown;try{value=exact(await rpc(endpoint,path+"/answer",hostAuth,"GET",undefined,job.controller.signal),["value"],"table answer").value}
    catch(e){if(!cloud||!retryable(e)||job.controller.signal.aborted)throw e;await delay(2000,job.controller.signal);continue;}
    if(value!==null){const decodedAnswer=await unseal(shared,scope,"answer",value);
     if(cloudPeer){const answer=exact(JSON.parse(decodedAnswer),["protocol","inviteId","memberId","relayId","name"],"cloud answer");if(answer.protocol!=="sc-cloud-v1"||answer.inviteId!==cloudPeer.offer.inviteId||answer.memberId!==cloudPeer.offer.memberId||answer.relayId!==cloudPeer.offer.relayId||answer.name!==name)throw Error("Cloud answer identity differs");await host.acceptCloudPeer(cloudPeer,name,claim,job.controller.signal);cloudAccepted=true;}
     else await host.acceptAnswer(decodedAnswer,job.controller.signal);delete job.offerId;return}await delay(750,job.controller.signal)
   }
  }catch{/* Failed/expired claim never produces an approved member. Guest receives claim removal or timeout. */}
  finally{if(job.offerId)host.cancelOffer(job.offerId);if(cloudPeer&&!cloudAccepted)void cloudRpc("/relay/"+cloudPeer.offer.relayId,cloudPeer.ownerAuth,"DELETE").catch(()=>undefined);if(jobs.get(id)===job)jobs.delete(id);if(!retainedDenial)await rpc(endpoint,path,hostAuth,"DELETE").catch(()=>undefined)}
 }
 const loop=(async()=>{let failures=0,nextAuthorityCheck=0;while(!stopped){try{
   if(Date.now()>=nextAuthorityCheck){
    if(await host.tableGeneration(sid)!==generation){await stop();onFailure(Error("Table admission changed"));return;}
    if(local){
     const ready=await probeNativeHost(controller.signal);
     if(ready.state!=="ready"||!ready.host.lanOrigin)throw Error("Local network unavailable; check Host and private network access");
     if(ready.host.candidate!==expectedCandidate)throw Error("Local application and installed Host versions differ; reopen the updated Host");
     if(ready.host.lanOrigin!==lanOrigin){lanOrigin=ready.host.lanOrigin;retainNativeOwnerRoute(room+key,lanOrigin,pin);readerProof=secret().slice(0,32);readerExpires=Date.now()+600000;onStatus(info())}
    }
    nextAuthorityCheck=Date.now()+15000
   }
   if(Date.now()>=readerExpires){readerProof=secret().slice(0,32);readerExpires=Date.now()+600000;onStatus(info())}
   if(expires-Date.now()<300000){await renew();onStatus(info())}
   const response=exact(await rpc(endpoint,base+"/claims",hostAuth,"GET",undefined,controller.signal),["claims"],"table claims");
   if(!Array.isArray(response.claims)||response.claims.length>12)throw Error("Table claim limit");
   for(const raw of response.claims){const claim=exact(raw,["id","publicKey","request","phase"],"table claim");fromHex(claim.id,16);const id=claim.id as string;if(claim.phase!=="requested"||jobs.has(id)||jobs.size>=5)continue;const job:ClaimJob={controller:new AbortController()};jobs.set(id,job);void process(raw,id,job)}
   failures=0;await delay(cloud&&jobs.size===0?1800:1000,controller.signal)
  }catch(e){if(stopped)return;if(e instanceof SignalingHttpError&&e.status===404){try{for(const job of jobs.values()){job.controller.abort();if(job.offerId)host.cancelOffer(job.offerId)}jobs.clear();await register();onStatus(info());failures=0;continue}catch{/* bounded retry below */}}
   if(++failures>=5||Date.now()>=expires){await stop(cloud&&retryable(e));onFailure(e instanceof Error?e:Error("Table pairing unavailable"));return}try{await delay(Math.min(10000,2500*failures),controller.signal)}catch{return}}
 }})();void loop.catch(async e=>{if(!stopped){await stop(cloud&&retryable(e));onFailure(e instanceof Error?e:Error("Table pairing unavailable"))}});
 return {status:info(),stop};
}
type ResumeIdentity={token:string;tag:string;role:GuestCapability;memberId:string;sessionId:string;secret:string;name:string;pending:boolean};
type ResumeRecord=ResumeIdentity&{previous?:ResumeIdentity};
const RESUME_KEY="sc-table-resume-v1";
// One outstanding table join per tab. Explicit scans take priority over background reconnects.
let activeJoin:{controller:AbortController;abort:()=>void}|null=null;
function resumeIdentity(value:unknown):ResumeIdentity{
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid resume identity");
 const x=exact({pending:false,...value},["token","tag","role","memberId","sessionId","secret","name","pending"],"resume");
 if(typeof x.pending!=="boolean")throw Error("Invalid pending credential");tableParts(x.token as string);fromHex(x.secret,32);fromHex(x.tag,32);
 return {token:x.token as string,tag:x.tag as string,role:approvedRole(x.role),memberId:uuid(x.memberId),sessionId:uuid(x.sessionId),secret:x.secret as string,name:text(x.name,"device name",80),pending:x.pending};
}
function parseResume(value:unknown):ResumeRecord|null{try{
 const decoded=value as Record<string,unknown>;if(!decoded||typeof decoded!=="object"||Array.isArray(decoded))return null;
 const {previous,...fields}=decoded,record=resumeIdentity(fields);
 if(previous===undefined)return record;
 const prior=resumeIdentity(previous);
 if(!record.pending||record.tag!==prior.tag||record.sessionId!==prior.sessionId||record.role!==prior.role||record.memberId===prior.memberId||record.token===prior.token)return null;
 return {...record,previous:prior};
 }catch{return null}}
function readTabResume(){try{const raw=sessionStorage.getItem(RESUME_KEY);return raw?parseResume(JSON.parse(raw)):null}catch{return null}}
function durableResume():ResumeRecord|null{
 const value=playerVaultValue();if(!value)return null;const record=parseResume(value.record);
 if(!record||record.role!=="player")throw new PlayerResumeUnavailable("Saved Player credential is invalid. Ask the Master to verify this device.");
 return record;
}
function readResume(role?:GuestCapability):ResumeRecord|null{
 const tab=readTabResume();
 if(role!=="player"&&tab&&tab.role!=="player")return tab;
 if(configuredSignaling()===CLOUD_ORIGIN&&playerVaultLoaded()){
  const durable=durableResume();if(durable)return durable;
 }
 return tab;
}
export class PlayerResumeUnavailable extends Error{constructor(message:string){super(message);this.name="PlayerResumeUnavailable"}}
/** Bootstrap only in the modern browser, never in the compatibility Reader. */
export async function savedPlayerSession():Promise<string|null>{
 if(configuredSignaling()!==CLOUD_ORIGIN)return null;
 try{await loadPlayerVault();const saved=readResume();return saved?.role==="player"?saved.sessionId:null}catch{return null}
}
async function saveResume(record:ResumeRecord,requireStored=false,durable=false){
 const bytes=JSON.stringify(record),strict=requireStored||!!record.previous;
 if(durable){
  try{
   // Migrate an outstanding legacy tab-scoped envelope before forgetting its
   // credential. Ciphertext is unchanged; the Master receipt is still exact.
   promoteStoredLanPending(record.sessionId,record.memberId);
   if(record.previous)promoteStoredLanPending(record.previous.sessionId,record.previous.memberId);
   const old=playerVaultValue(),prior=durableResume();
   await savePlayerVault({record,expiresAt:prior?.sessionId===record.sessionId?old!.expiresAt:playerResumeLifetime(),retired:false},old);
   // The new durable secret is never written to sessionStorage. The current
   // tab has explicitly joined as Player; other roles retain their tab-only path.
   sessionStorage.removeItem(RESUME_KEY);
   return;
  }catch{throw new PlayerResumeUnavailable("Cannot safely save Player recovery credentials. Enable browser site storage and retry the same device.")}
 }
 try{sessionStorage.setItem(RESUME_KEY,bytes);if(strict&&sessionStorage.getItem(RESUME_KEY)!==bytes)throw Error("Credential storage unavailable")}
 catch{if(strict)throw Error("Cannot safely retain the device recovery credentials.");/* Normal join retains existing storage fallback. */}
}
export async function updateTableResumeToken(sessionId:string,memberId:string,token:string){
 const saved=readResume();if(saved?.sessionId===sessionId&&saved.memberId===memberId){tableParts(token);if(saved.token===token||saved.role==="player"&&playerVaultValue()?.retired)return;const cloud=configuredSignaling()===CLOUD_ORIGIN;await saveResume({...saved,token},cloud,cloud&&saved.role==="player");updateNativeGuestToken(saved.token,token)}
}
/** An authenticated terminal response disables automatic reconnect but retains
 * the scoped recovery record until explicit leave, reviewed new-device
 * admission, or bounded expiry. Never discard an ambiguous command receipt. */
export async function retirePlayerResume(sessionId:string,memberId:string){
 await retirePlayerVault(value=>{const saved=parseResume(value.record);return saved?.role==="player"&&saved.sessionId===sessionId&&saved.memberId===memberId});
}
export async function clearTableResume(sessionId?:string,memberId?:string){
 activeJoin?.abort();activeJoin=null;clearNativeGuestRoute();
 const saved=readResume();if(sessionId&&(!saved||saved.sessionId!==sessionId||saved.memberId!==memberId))return;
 if(saved?.role==="player"&&durableResume()?.memberId===saved.memberId){
  // Confirmed leave may close the wire before its caller finishes. Acquire
  // the same browser lock if needed, then compare the exact member identity.
  const release=playerBrowserLockTicket()===null?await acquirePlayerBrowserLock():undefined;
  try{
   if(release)await loadPlayerVault();
   const current=durableResume();
   if(current?.sessionId===saved.sessionId&&current.memberId===saved.memberId&&current.secret===saved.secret){
    await clearPlayerVault(value=>{const candidate=parseResume(value.record);return candidate?.role==="player"&&candidate.sessionId===saved.sessionId&&candidate.memberId===saved.memberId&&candidate.secret===saved.secret});
    clearStoredLanPending(saved.sessionId,saved.memberId,undefined,true);
   }
  }finally{release?.()}
 }
 try{sessionStorage.removeItem(RESUME_KEY)}catch{/* No durable guest game state. */}
}
export function hasTableResume(sessionId:string){
 try{const saved=readResume();return saved?.sessionId===sessionId&&!(saved.role==="player"&&playerVaultValue()?.retired)}catch{return false}
}
/** A tab-local pending command key exists only for this exact retained Player.
 * No owner state, Reader credentials or plaintext resume secret leave this module. */
export async function tableGuestPendingKey(sessionId:string,memberId:string):Promise<CryptoKey|null>{
 const saved=readResume();if(!saved||saved.sessionId!==sessionId||saved.memberId!==memberId||saved.role!=="player")return null;
 const material=await crypto.subtle.importKey("raw",fromHex(saved.secret,32).buffer as ArrayBuffer,"HKDF",false,["deriveKey"]);
 return crypto.subtle.deriveKey({name:"HKDF",hash:"SHA-256",salt:enc.encode("sc-table-pending-v1"),info:enc.encode(JSON.stringify([sessionId,memberId]))},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
/** A role selection is encrypted per claim. Reader proof is never part of shared QR.
 * Rejoin only with the same locally retained credential; never fall back to new admission
 * after a denied resume. A fresh explicit scan after expiry is a separate choice. */
/** Only a negative result decrypted from the pinned local Host can offer this explicit recovery. */
export class TableCredentialRecovery extends Error{
 constructor(readonly token:string,readonly memberId:string,readonly mode:"new-device"|"pending-device",readonly canReadmit:boolean,unresolved=false){
  super((mode==="pending-device"?(canReadmit?"The previous admission was not confirmed. Resume the same pending device using this new QR.":"The previous device could not be verified. Ask the Master for the current QR."):(canReadmit?"The previous device access has ended. Join as a new device only if the Master has issued this new QR.":"Device access has ended. Ask the Master to rotate the table QR, then scan it."))+(unresolved?" An outstanding change belongs to the previous device; ask the Master to verify its result first.":""));this.name="TableCredentialRecovery";
 }
}
/** Advisory build mismatch: authorization still requires the pinned host key and encrypted proof. */
export class GuestBuildMismatch extends Error{constructor(){super("This public app and the installed Host are different versions. Close all Session Companion tabs on this device, reopen the current site and scan the QR again.");this.name="GuestBuildMismatch";}}
function requireNativeGuestCandidate(raw:unknown,expected:unknown){if(typeof expected!=="string"||! /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(expected)||!raw||typeof raw!=="object"||!("candidate" in raw)||raw.candidate!==expected)throw new GuestBuildMismatch();}
export async function joinTableAdmission(token:string,role:GuestCapability,rawName?:string,readerProof?:string,rawEndpoint=configuredSignaling(),signal?:AbortSignal,requiredResume?:ResumeRecord,readmit?:TableCredentialRecovery,readerFactory?:ReaderGuestFactory):Promise<LanGuest>{
 if(!rawEndpoint)throw Error("Online pairing is not configured");const cloud=rawEndpoint===CLOUD_ORIGIN,local=cloud?null:currentNativeGuestRoute(token);const endpoint=local&&rawEndpoint===local.endpoint?local.endpoint:origin(rawEndpoint),{room,key}=tableParts(token),base="/tables/"+room,id=secret().slice(0,32),claimAuth=secret(),scope=room+":"+id,path=base+"/claims/"+id,controller=new AbortController();
 let guest:LanGuest|null=null,confirmed=false,claimed=false,releasePlayer:(()=>void)|undefined;
 const abort=()=>{controller.abort();guest?.close()};
 signal?.throwIfAborted();
 if(requiredResume&&activeJoin&&!activeJoin.controller.signal.aborted)throw Error("Another table connection is already in progress");
 activeJoin?.abort();const attempt={controller,abort};activeJoin=attempt;
 signal?.addEventListener("abort",abort,{once:true});if(signal?.aborted)abort();
 try{
  if(cloud&&role==="player"){try{releasePlayer=await acquirePlayerBrowserLock();await loadPlayerVault()}catch(e){throw new PlayerResumeUnavailable(e instanceof Error?e.message:"Player recovery storage unavailable")}}
  controller.signal.throwIfAborted();const auth=await guestAuth(key);controller.signal.throwIfAborted();const rawTable=await rpc(endpoint,base,auth,"GET",undefined,controller.signal),candidate=import.meta.env.VITE_SC_BUILD_CANDIDATE as string|undefined;if(local)requireNativeGuestCandidate(rawTable,candidate);const table=exact(rawTable,["publicKey","tag","expires",...(local?["candidate"]:cloud?["hostProof"]:[])],"table");expiry(table.expires);fromHex(table.tag,32);if(cloud&&(typeof table.publicKey!=="string"||table.hostProof!==await qrProof(key,"host:"+room+":"+table.tag,table.publicKey)))throw Error("Cloud table identity proof differs");if(local&&(typeof table.publicKey!=="string"||await digestBytes(enc.encode(table.publicKey))!==local.pin))throw Error("Host identity differs; scan the current table QR");
  const keys=await tableKeys(),shared=await claimKey(keys.privateKey,table.publicKey,scope),saved=readResume(role);
  const matched=saved!==null&&saved.tag===table.tag&&saved.role===role?saved:null;
  if(cloud&&role==="player"&&saved?.role==="player"&&!matched&&!playerVaultValue()?.retired)throw new PlayerResumeUnavailable("A saved Player belongs to another table. Reconnect and leave that table before joining another.");
  if(saved?.previous&&!matched)throw Error("A pending device admission must be resolved at its original table and role");
  if(cloud&&saved&&!matched&&hasStoredLanPending(saved.sessionId,saved.memberId))throw Error("Resolve the outstanding change with the Master before joining another table or role");
  if(readmit&&(!(local||cloud)||requiredResume||!readmit.canReadmit||readmit.token!==token||!matched||matched.token===token||matched.memberId!==readmit.memberId||readmit.mode==="pending-device"&&!matched.pending))throw Error("Scan the current rotated QR and confirm device recovery");
  const newDevice=readmit?.mode==="new-device",pendingDevice=readmit?.mode==="pending-device";
  const resume=newDevice?null:matched;
  // A second authoritative retirement is a confirmed terminal outcome for the
  // pending replacement. Preserve the latest retired identity until its successor
  // is confirmed; any older unresolved command remains scoped to its original ID.
  const previous:ResumeIdentity|undefined=newDevice&&matched?{token:matched.token,tag:matched.tag,role:matched.role,memberId:matched.memberId,sessionId:matched.sessionId,secret:matched.secret,name:matched.name,pending:matched.pending}:resume?.previous;
  // Automatic reconnect is never a new admission, even if a stale route or
  // a different table returns a valid response. Match the retained identity.
  if(requiredResume&&(!resume||resume.token!==requiredResume.token||resume.sessionId!==requiredResume.sessionId||resume.memberId!==requiredResume.memberId||resume.secret!==requiredResume.secret||resume.tag!==requiredResume.tag||resume.role!==requiredResume.role))throw Error("Saved table identity changed; scan the current table QR");
  controller.signal.throwIfAborted();
  const name=text(rawName?.trim()||resume?.name||(role==="player"?"Player":role==="projection"?"Projection":"Reader"),"device name",80),resumeSecret=resume?.secret??secret();
  if(role==="reader"&&!resume&&!/^[a-f0-9]{32}$/.test(readerProof??""))throw Error("Private Reader proof required");
  const request={role:approvedRole(role),name,readerProof:readerProof??null,resume:resume?{memberId:resume.memberId,secret:resume.secret,pending:resume.pending&&(resume.token===token||pendingDevice===true)}:null,resumeHash:await digestBytes(enc.encode(resumeSecret)),...((local||cloud)?{qrProof:await qrProof(key,scope,keys.publicKey),...(local?{candidate}:{})}:{}),...(previous?{replacement:{room:tableParts(previous.token).room,memberId:previous.memberId}}:{})};
  claimed=true;const created=exact(await rpc(endpoint,base+"/claims",auth,"POST",{claim:id,guestHash:await digestBytes(enc.encode(claimAuth)),publicKey:keys.publicKey,request:await seal(shared,scope,"request",JSON.stringify(request))},controller.signal),["ok"],"table claim");if(created.ok!==true)throw Error("Table claim rejected");
  const deadline=Date.now()+65000;let offer:unknown=null;
  while(Date.now()<deadline&&!controller.signal.aborted){
   try{offer=exact(await rpc(endpoint,path+"/offer",claimAuth,"GET",undefined,controller.signal),["value"],"table offer").value}
   catch(e){if(!cloud||!retryable(e)||controller.signal.aborted)throw e;await delay(2000,controller.signal);continue;}
   if(offer!==null)break;await delay(750,controller.signal)
  }
  if(offer===null)throw Error("Table connection timed out");
  const decodedOffer=await unseal(shared,scope,"offer",offer);
  if((local||cloud)&&resume&&(decodedOffer===RETIRED_RESUME||decodedOffer===MISSING_RESUME)){
   const mode=decodedOffer===RETIRED_RESUME?"new-device":"pending-device";
   const allowed=resume.token!==token&&(mode==="new-device"||resume.pending);
   const unresolved=mode==="new-device"&&(hasStoredLanPending(resume.sessionId,resume.memberId)||!!resume.previous&&hasStoredLanPending(resume.previous.sessionId,resume.previous.memberId));
   if(cloud&&role==="player")await retirePlayerResume(resume.sessionId,resume.memberId);
   throw new TableCredentialRecovery(token,resume.memberId,mode,allowed,unresolved);
  }
  if(readerFactory){if(!cloud||role!=="reader")throw Error("Compatibility Reader only");guest=readerFactory(decodedOffer,name,controller.signal)}
  else{const service=await import("./lan-service.ts");guest=cloud?service.prepareCloudGuest(decodedOffer,name,controller.signal):await service.prepareLanGuest(decodedOffer,name,controller.signal);}
  controller.signal.throwIfAborted();if(guest.capability!==role||await tableTag(guest.sessionId)!==table.tag||resume&&(guest.memberId!==resume.memberId||guest.sessionId!==resume.sessionId))throw Error("Table identity differs");
  if(previous&&(guest.memberId===previous.memberId||guest.sessionId!==previous.sessionId))throw Error("New device identity differs");
  const record:ResumeRecord={token,tag:table.tag as string,role,memberId:guest.memberId,sessionId:guest.sessionId,secret:resumeSecret,name,pending:true,...(previous?{previous}:{})};
  // Retain the exact device credential before answer dispatch: an ambiguous hello
  // after durable admission can retry this identity, never silently create another.
  if(controller.signal.aborted||activeJoin!==attempt)throw Error("Connection cancelled");await saveResume(record,cloud||!!readmit,cloud&&role==="player");
  const answerCipher=await seal(shared,scope,"answer",guest.answer);
  // A lost answer response cannot create another device. Retry the identical
  // ciphertext against the existing idempotent slot, or accept a verified
  // encrypted hello if the Master already consumed and removed the claim.
  const answerDeadline=Date.now()+12000;
  for(;;){
   try{const reply=exact(await rpc(endpoint,path+"/answer",claimAuth,"PUT",{value:answerCipher},controller.signal),["ok"],"table answer");if(reply.ok!==true)throw Error("Table answer rejected");break;}
   catch(e){
    if(!cloud||controller.signal.aborted)throw e;
    if(e instanceof SignalingHttpError&&e.status===404){await guest.ready;break;}
    if(!retryable(e)||Date.now()>=answerDeadline)throw e;
    await delay(1000,controller.signal);
   }
  }
  const pair=await guest.ready;if(pair.status!=="approved"||controller.signal.aborted||activeJoin!==attempt)throw Error("Table admission not confirmed");
  // Only confirmed admission replaces the old credential. An ambiguous answer
  // retains both identities atomically; retry uses the exact pending member.
  const {previous:_previous,...confirmedRecord}=record;await saveResume({...confirmedRecord,pending:false},cloud,cloud&&role==="player");
  if(controller.signal.aborted||activeJoin!==attempt||guest.isClosed())throw Error("Table admission interrupted");
  if(releasePlayer){guest.subscribeClosed(releasePlayer);releasePlayer=undefined;}
  confirmed=true;return guest;
 }finally{signal?.removeEventListener("abort",abort);if(activeJoin===attempt)activeJoin=null;if(!confirmed){guest?.close();releasePlayer?.();if(claimed)void rpc(endpoint,path,claimAuth,"DELETE").catch(()=>undefined)}}
}
export async function resumeTableAdmission(sessionId:string,signal?:AbortSignal,readerFactory?:ReaderGuestFactory){const saved=readResume();if(!saved||saved.sessionId!==sessionId||saved.role==="player"&&playerVaultValue()?.retired||readerFactory&&saved.role!=="reader")throw Error("No saved device credential; scan the current table QR");return joinTableAdmission(saved.token,saved.role,saved.name,undefined,configuredSignaling(),signal,saved,undefined,readerFactory)}
