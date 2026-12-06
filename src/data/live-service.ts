import type {LiveService,LiveConfig,Identity,OwnerSnapshot,AdventureIdentity,LiveBackup,LiveCommand} from "../domain/live/contracts.ts";
import {LIVE_LIMITS} from "../domain/live/contracts.ts";
import {validateLiveConfig,validateSeed,validateSnapshotResult,validateCommand,validateCommandResult,validateSummary,validatePair,validateInvite,uuid,validateAdventureIdentity,hash} from "../domain/live/validate.ts";
import {exact,object,arr,text,invalid} from "../domain/character/validate.ts";
import {digestBytes} from "../domain/adventure/zip.ts";
import {validatePackageBytes} from "../domain/adventure/package.ts";
import {parseStrictJson} from "../domain/adventure/json.ts";
const encoder=new TextEncoder();
const json=(v:unknown)=>JSON.stringify(v);
const CONFIG_KEY="session-companion:live-public-config:v1";
export class LiveError extends Error{constructor(readonly code:string,readonly status=0){super("Live service: "+code);this.name="LiveError";}}
export function saveLiveConfig(config:LiveConfig){localStorage.setItem(CONFIG_KEY,json(validateLiveConfig(config)));}
export function loadLiveConfig():LiveConfig|null{try{const v=localStorage.getItem(CONFIG_KEY);return v?validateLiveConfig(JSON.parse(v)):null;}catch{return null;}}
export function clearLiveConfig(){localStorage.removeItem(CONFIG_KEY);}
type AuthSession={access:string;refresh:string;expires:number;identity:Identity};
function parseIdentity(v:unknown):Identity{const o=object(v,"auth/user");if(typeof o.is_anonymous!=="boolean")throw new LiveError("AUTH_IDENTITY");return {uid:uuid(o.id),anonymous:o.is_anonymous};}
function parseAuth(v:unknown):AuthSession{const o=object(v,"auth");if(typeof o.access_token!=="string"||o.access_token.length>8192||typeof o.refresh_token!=="string"||o.refresh_token.length>4096||typeof o.expires_in!=="number"||!Number.isFinite(o.expires_in)||o.expires_in<=0||o.expires_in>86400)throw new LiveError("AUTH_RESPONSE");return {access:o.access_token,refresh:o.refresh_token,expires:Date.now()+o.expires_in*1000,identity:parseIdentity(o.user)};}
function parseStored(v:unknown):AuthSession{const o=exact(v,["access","refresh","expires","identity"],"auth/cache"),i=exact(o.identity,["uid","anonymous"],"auth/cache/identity");if(typeof o.access!=="string"||o.access.length>8192||typeof o.refresh!=="string"||o.refresh.length>4096||typeof o.expires!=="number"||!Number.isFinite(o.expires)||typeof i.anonymous!=="boolean")throw new LiveError("AUTH_CACHE");return {access:o.access,refresh:o.refresh,expires:o.expires,identity:{uid:uuid(i.uid),anonymous:i.anonymous}};}
async function boundedResponse(response:Response,limit:number):Promise<Uint8Array>{
 const declared=response.headers.get("content-length");if(declared&&Number(declared)>limit)throw new LiveError("RESPONSE_LIMIT");
 if(!response.body){const bytes=new Uint8Array(await response.arrayBuffer());if(bytes.length>limit)throw new LiveError("RESPONSE_LIMIT");return bytes;}
 const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw new LiveError("RESPONSE_LIMIT");}chunks.push(value);}const result=new Uint8Array(size);let offset=0;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length;}return result;}finally{reader.releaseLock();}
}
export async function verifyLivePackage(bytes:Uint8Array,identity:AdventureIdentity){const expected=validateAdventureIdentity(identity);if(bytes.byteLength!==expected.bytes||bytes.byteLength>LIVE_LIMITS.packageBytes)throw new LiveError("PACKAGE_SIZE");const validated=await validatePackageBytes(bytes);if(validated.digest!==expected.digest||validated.adventure.manifest.id!==expected.id||validated.adventure.manifest.revision!==expected.revision)throw new LiveError("PACKAGE_IDENTITY");return validated;}
export async function makeLiveBackup(snapshot:OwnerSnapshot):Promise<Uint8Array>{const seed=validateSeed({title:snapshot.title,adventure:snapshot.adventure,characters:snapshot.characters.map(c=>({...c.sheet,resources:c.sheet.resources.map(r=>{const {id,...rest}=r;void id;return rest;})}))});const body={format:"session-companion-live" as const,schemaVersion:1 as const,seed,packageDigest:seed.adventure.digest};const digest=await digestBytes(encoder.encode(json(body)));const bytes=encoder.encode(json({...body,digest}));if(bytes.length>LIVE_LIMITS.backupBytes)throw new LiveError("BACKUP_LIMIT");return bytes;}
export async function parseLiveBackup(bytes:Uint8Array):Promise<LiveBackup>{if(bytes.length===0||bytes.length>LIVE_LIMITS.backupBytes)throw new LiveError("BACKUP_LIMIT");const o=exact(parseStrictJson(bytes,"live-backup"),["format","schemaVersion","seed","packageDigest","digest"],"backup");if(o.format!=="session-companion-live"||o.schemaVersion!==1)invalid("backup","Unknown format");const seed=validateSeed(o.seed),packageDigest=hash(o.packageDigest),digest=hash(o.digest);if(packageDigest!==seed.adventure.digest)throw new LiveError("BACKUP_PACKAGE");const body={format:"session-companion-live" as const,schemaVersion:1 as const,seed,packageDigest};if(await digestBytes(encoder.encode(json(body)))!==digest)throw new LiveError("BACKUP_DIGEST");return {...body,digest};}
/** Actual Supabase HTTPS/loopback Auth, PostgREST RPC and private Storage transport.
 * No hosted defaults, privileged keys, generic table access, network caching or auto-replay.
 * SDK candidate is qualified separately; registry lock unavailable in the authoring environment. */
export function openLiveService(input:LiveConfig):LiveService{
 const config=validateLiveConfig(input),key="session-companion:live-auth:v1:"+config.url;
 let closed=false,memory:AuthSession|null=null,refreshing:Promise<AuthSession>|null=null,authIntent=0;
 const controllers=new Set<AbortController>();
 const load=()=>{try{const raw=localStorage.getItem(key);return raw?parseStored(JSON.parse(raw)):null;}catch{return memory;}};
 const save=(value:AuthSession|null)=>{memory=value;try{if(value)localStorage.setItem(key,json(value));else localStorage.removeItem(key);}catch{/* ephemeral fallback; never log auth */}};
 const sameSession=(a:AuthSession|null,b:AuthSession|null)=>!!a&&!!b&&a.identity.uid===b.identity.uid&&a.refresh===b.refresh;
 const ensureIntent=(intent:number,prior:AuthSession|null)=>{const current=load();if(closed||intent!==authIntent||!(prior===null&&current===null||sameSession(current,prior)))throw new LiveError("AUTH_IDENTITY");};
 const clearIfSame=(prior:AuthSession|null)=>{if(sameSession(load(),prior))save(null);};
 const currentUid=()=>{const uid=load()?.identity.uid;if(!uid)throw new LiveError("AUTH_REQUIRED",401);return uid;};
 const requireUid=(uid:string)=>{if(closed||load()?.identity.uid!==uid)throw new LiveError("AUTH_REQUIRED",401);};
 const abortAll=()=>{for(const controller of controllers)controller.abort();controllers.clear();};
 async function request(path:string,options:{method?:string;body?:string|Blob;access?:string;max?:number;timeout?:number;headers?:Record<string,string>}={}):Promise<Uint8Array>{
 if(closed)throw new LiveError("CLOSED");const controller=new AbortController();controllers.add(controller);const timer=setTimeout(()=>controller.abort(),options.timeout??5000);
 try{
 const headers:Record<string,string>={apikey:config.publishableKey,"Cache-Control":"no-store",...(options.access?{Authorization:"Bearer "+options.access}:{}),...(options.body!==undefined?{"Content-Type":typeof options.body==="string"?"application/json":"application/octet-stream"}:{}),...options.headers};
 const response=await fetch(config.url+path,{method:options.method??"GET",headers,...(options.body===undefined?{}:{body:options.body}),credentials:"omit",redirect:"error",cache:"no-store",referrerPolicy:"no-referrer",signal:controller.signal});
 if(!response.ok){try{await response.body?.cancel();}catch{/* no error payload */}throw new LiveError(response.status===401?"AUTH_REQUIRED":response.status===403?"DENIED":response.status===429?"RATE_LIMITED":"HTTP_FAILURE",response.status);}
 return await boundedResponse(response,options.max??LIVE_LIMITS.backupBytes);
 }catch(e){if(e instanceof LiveError)throw e;throw new LiveError(controller.signal.aborted?"TIMEOUT":"NETWORK");}finally{clearTimeout(timer);controllers.delete(controller);}
 }
 async function requestJson(path:string,body?:unknown,access?:string,method?:string):Promise<unknown>{const bytes=await request(path,{...(body===undefined?{}:{body:json(body)}),...(access?{access}:{}),...(method?{method}:body===undefined?{}:{method:"POST"})});if(!bytes.length)return null;try{return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)) as unknown;}catch{throw new LiveError("INVALID_RESPONSE");}}
 async function refreshAuth():Promise<AuthSession>{
 const refresh=async()=>{const old=load();if(!old)throw new LiveError("AUTH_REQUIRED",401);if(old.expires>Date.now()+60000)return old;
 try{const fresh=parseAuth(await requestJson("/auth/v1/token?grant_type=refresh_token",{refresh_token:old.refresh}));if(fresh.identity.uid!==old.identity.uid)throw new LiveError("AUTH_IDENTITY");const current=load();if(!current||current.identity.uid!==old.identity.uid||current.refresh!==old.refresh)throw new LiveError("AUTH_IDENTITY");save(fresh);return fresh;}catch(e){if(e instanceof LiveError&&[400,401,403].includes(e.status))clearIfSame(old);throw e;}};
 if(typeof navigator!=="undefined"&&navigator.locks)return navigator.locks.request(key,refresh);return refresh();
 }
 async function auth():Promise<AuthSession>{const old=load();if(!old)throw new LiveError("AUTH_REQUIRED",401);if(old.expires>Date.now()+60000)return old;if(!refreshing)refreshing=refreshAuth().finally(()=>{refreshing=null;});return refreshing;}
 async function authFor(uid:string):Promise<AuthSession>{requireUid(uid);const s=await auth();if(s.identity.uid!==uid)throw new LiveError("AUTH_REQUIRED",401);requireUid(uid);return s;}
 async function rpc(name:string,args:unknown={},expectedUid?:string):Promise<unknown>{const uid=expectedUid??currentUid(),s=await authFor(uid);const result=await requestJson("/rest/v1/rpc/"+name,args,s.access);requireUid(uid);return result;}
 function failResult(value:unknown){if(value&&typeof value==="object"&&Object.hasOwn(value,"kind")){const k=(value as {kind:unknown}).kind;if(k==="denied"||k==="invalid"||k==="rate-limited")throw new LiveError(k.toUpperCase());}}
 async function ownerSnapshot(sessionId:string,uid:string):Promise<OwnerSnapshot>{const result=validateSnapshotResult(await rpc("sc_snapshot",{p_session:uuid(sessionId),p_since:null},uid));if(result.kind!=="snapshot"||result.snapshot.capability!=="owner")throw new LiveError("DENIED",403);return result.snapshot;}
 const storagePath=(sessionId:string)=>"/storage/v1/object/sc-adventures/"+uuid(sessionId)+"/adventure.scadventure";
 async function download(sessionId:string,identity:AdventureIdentity,uid:string){const s=await authFor(uid);const bytes=await request("/storage/v1/object/authenticated/sc-adventures/"+uuid(sessionId)+"/adventure.scadventure",{access:s.access,max:LIVE_LIMITS.packageBytes,timeout:60000});await verifyLivePackage(bytes,identity);requireUid(uid);return bytes;}
 async function createFor(seed:Parameters<LiveService["create"]>[0],uid:string){const value=await rpc("sc_create",{p_seed:validateSeed(seed)},uid);failResult(value);const result=validateSnapshotResult(value);if(result.kind!=="snapshot"||result.snapshot.capability!=="owner")throw new LiveError("INVALID_RESPONSE");return result.snapshot;}
 async function uploadFor(sessionId:string,bytes:Uint8Array,uid:string){const owner=await ownerSnapshot(sessionId,uid);await verifyLivePackage(bytes,owner.adventure);requireUid(uid);if(owner.status!=="active")throw new LiveError("SESSION_ENDED");if(owner.packageReady)return;
 const s=await authFor(uid);try{await request(storagePath(sessionId),{method:"POST",body:new Blob([Uint8Array.from(bytes).buffer],{type:"application/octet-stream"}),access:s.access,timeout:60000,headers:{"x-upsert":"false"}});}catch(e){if(!(e instanceof LiveError)||![400,409].includes(e.status))throw e;await download(sessionId,owner.adventure,uid);}
 await download(sessionId,owner.adventure,uid);
 for(let i=0;i<2;i++){const latest=await ownerSnapshot(sessionId,uid);if(latest.packageReady)return;const command:LiveCommand={schemaVersion:1,sessionId,requestId:crypto.randomUUID(),expectedVersion:latest.version,action:{kind:"package-ready"}};const result=await service.command(command,uid);if(result.kind==="applied"||result.kind==="duplicate")return;if(result.kind!=="conflict")throw new LiveError("PACKAGE_READY_"+result.kind);}
 throw new LiveError("PACKAGE_READY_CONFLICT");
 }
 const service:LiveService={
 tools:{snapshot:(sid,uid)=>rpc("sc_f_snapshot",{p_session:uuid(sid)},uid),init:(sid,source,uid)=>rpc("sc_f_init",{p_session:uuid(sid),p_source:source},uid),command:(sid,command,uid)=>rpc("sc_f_command",{p_session:uuid(sid),p_command:command},uid),backup:(sid,uid)=>rpc("sc_f_backup",{p_session:uuid(sid)},uid),restore:(sid,source,events,uid)=>rpc("sc_f_restore",{p_session:uuid(sid),p_source:source,p_events:events},uid)},
 async identity(){const prior=load();if(!prior)return null;let attempted=prior;try{const s=await authFor(prior.identity.uid);attempted=s;const i=parseIdentity(await requestJson("/auth/v1/user",undefined,s.access));if(i.uid!==s.identity.uid||load()?.identity.uid!==s.identity.uid)throw new LiveError("AUTH_IDENTITY");return i;}catch(e){if(e instanceof LiveError&&e.status===401){clearIfSame(attempted);if(!load())return null;throw new LiveError("AUTH_IDENTITY");}throw e;}},
 async signIn(email,password){if(typeof email!=="string"||!email.trim()||email.length>320||typeof password!=="string"||!password||password.length>1024)throw new LiveError("AUTH_INPUT");const intent=++authIntent,prior=load();const s=parseAuth(await requestJson("/auth/v1/token?grant_type=password",{email,password}));if(s.identity.anonymous)throw new LiveError("OWNER_IDENTITY");ensureIntent(intent,prior);abortAll();save(s);return s.identity;},
 async signInGuest(captchaToken){const intent=++authIntent,current=await service.identity();if(closed||intent!==authIntent)throw new LiveError("AUTH_IDENTITY");if(current){if(load()?.identity.uid!==current.uid)throw new LiveError("AUTH_IDENTITY");if(!current.anonymous)throw new LiveError("SIGN_OUT_OWNER_FIRST");return current;}ensureIntent(intent,null);const s=parseAuth(await requestJson("/auth/v1/signup",{data:{},...(captchaToken?{gotrue_meta_security:{captcha_token:captchaToken}}:{})}));if(!s.identity.anonymous)throw new LiveError("GUEST_IDENTITY");ensureIntent(intent,null);save(s);return s.identity;},
 async signOut(){const intent=++authIntent,prior=load();if(!prior)return;const uid=prior.identity.uid;try{const s=await authFor(uid);await requestJson("/auth/v1/logout?scope=local",{},s.access,"POST");}finally{if(intent===authIntent&&load()?.identity.uid===uid){abortAll();save(null);}}},
 async list(){return arr(await rpc("sc_list"),"sessions",12).map(validateSummary);},
 async create(seed){return createFor(seed,currentUid());},
 async invite(sessionId,capability){if(!["reader","projection","player"].includes(capability))throw new LiveError("INVITE_INPUT");const value=await rpc("sc_invite",{p_session:uuid(sessionId),p_capability:capability});failResult(value);return validateInvite(value);},
 async pair(secret,capability,name){if(!/^([a-f0-9]{10}|[a-f0-9]{64})$/.test(secret)||!["reader","projection","player"].includes(capability))throw new LiveError("PAIR_DENIED");const value=await rpc("sc_pair",{p_secret:secret,p_capability:capability,p_name:text(name,"name",80)});failResult(value);return validatePair(value);},
 async pairing(memberId){const value=await rpc("sc_pairing",{p_member:uuid(memberId)});return value===null?null:validatePair(value);},
 async snapshot(sessionId,since,expectedUid){try{const result=validateSnapshotResult(await rpc("sc_snapshot",{p_session:uuid(sessionId),p_since:since??null},expectedUid));if(result.kind==="snapshot"&&result.snapshot.id!==sessionId)throw new LiveError("SCOPE_MISMATCH");return result;}catch(e){if(e instanceof LiveError&&(e.status===401||e.status===403))return {kind:"denied"};throw e;}},
 async command(command,expectedUid){try{const envelope=validateCommand(command);if(envelope.writeScope)throw Error("Scoped writes require the local Master");const result=validateCommandResult(await rpc("sc_command",{p_command:envelope},expectedUid));if(result.kind==="conflict"&&result.snapshot&&result.snapshot.id!==envelope.sessionId)throw new LiveError("SCOPE_MISMATCH");return result;}catch(e){if(e instanceof LiveError&&(e.status===401||e.status===403))return {kind:"denied"};throw e;}},
 async uploadPackage(sessionId,bytes){return uploadFor(sessionId,bytes,currentUid());},
 async downloadPackage(sessionId,identity){const uid=currentUid(),before=await service.snapshot(sessionId,undefined,uid);if(before.kind!=="snapshot"||!(before.snapshot.capability==="owner"||before.snapshot.capability==="reader")||!before.snapshot.packageReady||json(validateAdventureIdentity(identity))!==json(before.snapshot.adventure))throw new LiveError("DENIED",403);const bytes=await download(sessionId,identity,uid);const after=await service.snapshot(sessionId,undefined,uid);if(after.kind!=="snapshot"||!(after.snapshot.capability==="owner"||after.snapshot.capability==="reader")||!after.snapshot.packageReady||after.snapshot.adventure.digest!==identity.digest)throw new LiveError("DENIED",403);requireUid(uid);return bytes;},
 async exportBackup(sessionId){const uid=currentUid(),bytes=await makeLiveBackup(await ownerSnapshot(sessionId,uid));requireUid(uid);return bytes;},
 async restoreBackup(bytes,packageBytes){const uid=currentUid(),b=await parseLiveBackup(bytes);await verifyLivePackage(packageBytes,b.seed.adventure);requireUid(uid);const owner=await createFor(b.seed,uid);await uploadFor(owner.id,packageBytes,uid);return ownerSnapshot(owner.id,uid);},
 close(){closed=true;abortAll();memory=null;}
 };
 return service;
}

export {createLiveConnection} from "./live-connection.ts";
export {inviteQrMatrix} from "../domain/live/qr.ts";
