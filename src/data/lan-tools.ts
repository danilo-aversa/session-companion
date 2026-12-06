import type {LanAuthority} from "./lan-authority.ts";
import type {DirectoryRepository} from "./directory-repository.ts";
import type {RemoteToolTransport,ToolContext,ToolCommand,RemoteToolSource,ToolSession} from "../domain/session-tools/contracts.ts";
import {validatePackageArchive} from "../domain/adventure/package.ts";
import {openSessionTools} from "./session-tools.ts";
import {remoteToolSource} from "./remote-session-tools.ts";
import {disclosureView} from "../domain/session-tools/engine.ts";
import {PackageError,LIMITS} from "../domain/adventure/contracts.ts";
import type {OwnerSnapshot,AdventureIdentity} from "../domain/live/contracts.ts";
import {compatRequest,sameCompatIdentity} from "../domain/adventure/reader-compat-contract.ts";
import {readerCompatView,readerCompatImage} from "./reader-compat-model.ts";
import {fail} from "../domain/session-tools/validate.ts";
/** A link is a canonical live slot in this exact authority, never a name or archive key. */
export function verifyLiveInitiative(state:ToolSession,owner:OwnerSnapshot){
 if(state.scope.sessionId!==owner.id)fail("initiative","Wrong live session");
 const slots=new Set(owner.characters.filter(c=>c.canonical===true).map(c=>c.id));
 for(const tool of state.tools)if(tool.kind==="initiative")for(const entry of tool.entries)if(entry.liveSlotId&&!slots.has(entry.liveSlotId))fail("initiative","Linked live character slot is not in this session");
}
type ReaderCompatTools={readerCompat(sid:string,uid:string,raw:unknown):Promise<unknown>;readerCompatAsset(sid:string,uid:string,identity:AdventureIdentity,assetId:string):Promise<Uint8Array>};
export function lanTools(authority:LanAuthority,repository?:DirectoryRepository):RemoteToolTransport&ReaderCompatTools{
 // Package is validated once per exact session identity, never from untrusted guest input.
 const contexts=new Map<string,Promise<{context:ToolContext;files:Map<string,Uint8Array>}>>(),loading=new Set<string>();
 async function access(sid:string,uid:string,owner=false,stateful=false){
 const result=await authority.snapshot(uid,sid);if(result.kind!=="snapshot"||result.snapshot.status!=="active"||owner&&result.snapshot.capability!=="owner")throw Error("Tools denied");
 const host=await authority.snapshot(authority.uid,sid);if(host.kind!=="snapshot"||host.snapshot.capability!=="owner"||!host.snapshot.packageReady||host.snapshot.status!=="active"||Date.parse(host.snapshot.expiresAt)<=Date.now())throw Error("Package unavailable or session expired");
 const ownerSnapshot=host.snapshot,identity=stateful?(ownerSnapshot.stateAdventure??ownerSnapshot.adventure):ownerSnapshot.adventure;
 const key=JSON.stringify([sid,identity.digest]);let pending=contexts.get(key);
 if(!pending){
  if(contexts.size>=2){const oldest=[...contexts.keys()].find(k=>!loading.has(k));if(oldest===undefined)throw Error("Package preparation busy");contexts.delete(oldest);}
  loading.add(key);
  pending=(async()=>{const pkg=await validatePackageArchive(stateful&&ownerSnapshot.stateAdventure?await authority.downloadStatePackage(sid,identity):await authority.download(authority.uid,sid,identity));if(pkg.digest!==identity.digest||pkg.bytes.length!==identity.bytes||pkg.adventure.manifest.id!==identity.id||pkg.adventure.manifest.revision!==identity.revision)throw Error("Package identity");return {context:{adventure:pkg.adventure,sourceDigest:pkg.digest,sessionId:sid},files:pkg.files}})();
  // Retain at most two exact validated packages. Never reuse a cached
  // context after the authoritative package identity changes.
  contexts.set(key,pending);const task=pending;void task.then(()=>{loading.delete(key)},()=>{loading.delete(key);if(contexts.get(key)===task)contexts.delete(key)});
 }else{contexts.delete(key);contexts.set(key,pending)}
 return {...await pending,ownerSnapshot};
 }
 async function use<T>(sid:string,uid:string,owner:boolean,fn:(store:Awaited<ReturnType<typeof openSessionTools>>,context:ToolContext,files:Map<string,Uint8Array>)=>Promise<T>){const {context,files,ownerSnapshot}=await access(sid,uid,owner,true),store=await openSessionTools(context,undefined,repository,state=>verifyLiveInitiative(state,ownerSnapshot),async action=>{const review=action.review,entry=review&&action.entries.find(e=>e.id===review.entryId);if(!review||!entry?.liveSlotId||uid!==authority.uid)fail("initiative","Owner review required");if(review.expectedLiveVersion!==ownerSnapshot.version)fail("initiative","Live sheet changed; review the roll again");let total:number;try{total=(await authority.initiativeTotal(uid,sid,entry.liveSlotId,review.expectedLiveVersion,review.d20)).total;}catch{fail("initiative","Canonical modifier unavailable or stale; review the sheet or enter a manual total");}const {review:_review,...manual}=action;return {...manual,entries:manual.entries.map(e=>e.id===entry.id?{...e,initiative:total}:e)};});try{return await fn(store,context,files)}finally{store.close()}}
 async function readerAccess(sid:string,uid:string,identity:AdventureIdentity){
  const guest=await authority.snapshot(uid,sid);
  if(guest.kind!=="snapshot"||guest.snapshot.capability!=="reader"||guest.snapshot.status!=="active"||Date.parse(guest.snapshot.expiresAt)<=Date.now()||!guest.snapshot.packageReady||!sameCompatIdentity(guest.snapshot.adventure,identity))throw Error("Reader access denied");
  return guest.snapshot;
 }
 function same(a:RemoteToolSource,b:RemoteToolSource){if(JSON.stringify(a)!==JSON.stringify(b))throw Error("Tool source mismatch")}
 return {native:true,
 async readerCompat(sid,uid,raw){
  const request=compatRequest(raw);await readerAccess(sid,uid,request.identity);
  const {context,ownerSnapshot}=await access(sid,uid);
  if(!sameCompatIdentity(ownerSnapshot.adventure,request.identity)||context.sourceDigest!==request.identity.digest)throw Error("Reader package identity differs");
  const view=readerCompatView(context.adventure,request);await readerAccess(sid,uid,request.identity);return view;
 },
 async readerCompatAsset(sid,uid,identity,assetId){
  await readerAccess(sid,uid,identity);const {context,files,ownerSnapshot}=await access(sid,uid);
  if(!sameCompatIdentity(ownerSnapshot.adventure,identity)||context.sourceDigest!==identity.digest)throw Error("Reader package identity differs");
  const asset=context.adventure.assets.find(a=>a.id===assetId),bytes=asset&&files.get(asset.path);if(!asset||!bytes)throw Error("Reader image unavailable");
  const converted=await readerCompatImage(bytes,asset.mediaType);await readerAccess(sid,uid,identity);return converted;
 },
 async snapshot(sid,uid){try{return await use(sid,uid,false,async(store,context)=>uid===authority.uid?await store.exists()?{kind:"owner",state:await store.get()}:{kind:"uninitialized"}:{kind:"guest",disclosure:disclosureView(context.adventure,await store.get())})}catch{return {kind:"denied"}}},
 async init(sid,source,uid){return use(sid,uid,true,async(store,c)=>{same(source,remoteToolSource(c));return {kind:"owner",state:await store.initialize()}})},
 // Only the local owner wrapper exposes this method. The context is derived
 // from the authoritative package, not from caller-provided adventure data.
 async initNative(sid,sourceDigest,uid){return use(sid,uid,true,async(store,c)=>{if(sourceDigest!==c.sourceDigest)throw Error("Tool source identity differs");return {kind:"owner",state:await store.initialize()}})},
 async command(sid,cmd:ToolCommand,uid){if(uid!==authority.uid)return {kind:"denied"};try{return await use(sid,uid,true,async store=>{if(!await store.exists())return {kind:"invalid"};return store.apply(cmd)})}catch(e){if(e instanceof PackageError)return {kind:"invalid"};throw e}},
 async backup(){throw Error("Use native LAN backup")},async restore(){throw Error("Use native LAN restore")},
 nativeBackup:(sid,uid)=>use(sid,uid,true,store=>store.exportBackup()),
 restoreNative:(sid,bytes,uid)=>use(sid,uid,true,async store=>({kind:"owner",state:await store.restoreFresh(bytes)})),
 asset:(sid,assetId,uid)=>use(sid,uid,false,async(store,c,files)=>{const d=disclosureView(c.adventure,await store.get());if(!d.handouts.some(h=>h.assetIds.includes(assetId)))throw Error("Asset denied");const asset=c.adventure.assets.find(a=>a.id===assetId&&a.visibility==="public"),bytes=asset&&files.get(asset.path);if(!bytes||!bytes.length||bytes.length>LIMITS.asset)throw Error("Asset unavailable");const final=await authority.snapshot(uid,sid);if(final.kind!=="snapshot"||!disclosureView(c.adventure,await store.get()).handouts.some(h=>h.assetIds.includes(assetId)))throw Error("Asset revoked");return Uint8Array.from(bytes)})
 }
}
