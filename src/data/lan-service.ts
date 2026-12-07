import {timingStart,timingEnd} from "./live-timing.ts";
import type {CanonicalSeedMember} from "../domain/character/canonical-live.ts";
import {validateDetailPage,validateDetailRequest} from "../domain/character/detail-read.ts";
import type {LiveService,GuestCapability,PairRequest,OwnerSnapshot,SnapshotResult,CommandResult,LiveSeed,InvitationStatus} from "../domain/live/contracts.ts";
import {LIVE_LIMITS} from "../domain/live/contracts.ts";
import {uuid,validateSnapshotResult,validateCommand,validateCommandResult,validatePair,validateAdventureIdentity,version} from "../domain/live/validate.ts";
import {exact,text} from "../domain/character/validate.ts";
import {verifyLivePackage} from "./live-service.ts";
import {openLanAuthority,type TableAdmissionClaim} from "./lan-authority.ts";
import {lanTools} from "./lan-tools.ts";
import {compatRequest,sameCompatIdentity} from "../domain/adventure/reader-compat-contract.ts";
import {reopenDirectory,type DirectoryRepository} from "./directory-repository.ts";
import {cloudWire,type CloudPeer} from "./cloud-channel.ts";
import {openCloudGuest} from "./cloud-guest.ts";
import {channel,decodeOffer,decodeAnswer,encodeToken,gathered,opened,peer,proof,secret,selectedIcePath,type Offer,type Answer} from "./lan-channel.ts";
type Path=Awaited<ReturnType<typeof selectedIcePath>>;
export interface LanHostService extends LiveService{
 readonly repository?:DirectoryRepository;
 createWithPackage(seed:LiveSeed,bytes:Uint8Array):Promise<OwnerSnapshot>;
 reviewRevision(sid:string,expectedVersion:number,source:OwnerSnapshot["adventure"],target:OwnerSnapshot["adventure"],bytes:Uint8Array):Promise<import("../domain/live/contracts.ts").LiveRevisionReview>;
 migrateRevision(review:import("../domain/live/contracts.ts").LiveRevisionReview,bytes:Uint8Array):Promise<OwnerSnapshot>;
 downloadStatePackage(sid:string,identity:OwnerSnapshot["adventure"]):Promise<Uint8Array>;
 createCanonicalWithPackage(seed:Omit<LiveSeed,"characters">,members:readonly CanonicalSeedMember[],bytes:Uint8Array):Promise<OwnerSnapshot>;
 addCanonicalMembers(sid:string,expectedVersion:number,identity:OwnerSnapshot["adventure"],members:readonly CanonicalSeedMember[]):Promise<{added:number;snapshot:OwnerSnapshot}>;
 removeCanonicalMember(sid:string,expectedVersion:number,identity:OwnerSnapshot["adventure"],slotId:string):Promise<OwnerSnapshot>;
 resume(sessionId:string):Promise<OwnerSnapshot>;
 checkTableResume(sessionId:string,memberId:string,role:GuestCapability,secret:string):Promise<"approved"|"missing"|"denied"|"retired">;
 suspendTableAdmission(sessionId:string):void;
 subscribeAdmissionClosed(listener:(sessionId:string|null,reason:"rotate"|"end"|"shutdown")=>void):()=>void;
 fenceTableResumes():Promise<void>;
 tableGeneration(sessionId:string):Promise<number>;
 setTableToken(sessionId:string,token:string|null):void;
 createOffer(sessionId:string,capability:GuestCapability,claim?:TableAdmissionClaim,signal?:AbortSignal):Promise<{offer:string;inviteId:string;expiresAt:string;capability:GuestCapability}>;
 acceptAnswer(answer:string,signal?:AbortSignal):Promise<PairRequest>;
 acceptCloudPeer(peer:CloudPeer,name:string,claim:TableAdmissionClaim,signal:AbortSignal):Promise<PairRequest>;
 icePath(memberId:string):Promise<Path>;
 cancelOffer(inviteId:string):void;
 onOfferCancelled(inviteId:string,callback:()=>void):()=>void;
 shutdown():Promise<void>;
}
export interface LanGuest {answer:string;sessionId:string;memberId:string;capability:GuestCapability;service:LiveService;ready:Promise<PairRequest>;icePath():Promise<Path>;listAvailableCharacters():Promise<{id:string;name:string}[]>;claimCharacter(id:string):Promise<void>;isClosed():boolean;subscribeClosed(listener:()=>void):()=>void;currentTableToken():Promise<string|null>;leave():Promise<void>;close():void;readReaderCompat?(request:unknown):Promise<unknown>;readReaderCompatAsset?(identity:unknown,assetId:string):Promise<Uint8Array>}
const unsupported=async():Promise<never>=>{throw Error("Operation not available for this LAN role")};
function scope(expected:string,actual:string){if(expected!==actual)throw Error("LAN scope denied")}
function snapshotFor(result:SnapshotResult,sid:string,role:GuestCapability){if(result.kind==="snapshot"){scope(sid,result.snapshot.id);if(result.snapshot.capability!==role)throw Error("LAN role mismatch")}return result}
function receiptFor(result:CommandResult,sid:string,role:GuestCapability){if(result.kind==="conflict"&&result.snapshot){scope(sid,result.snapshot.id);if(result.snapshot.capability!==role)throw Error("LAN role mismatch")}return result}
export async function openLanHostService(options:{repository?:DirectoryRepository;diagnosticIndexedDb?:true}={}):Promise<LanHostService>{
 if(options.repository&&options.diagnosticIndexedDb)throw Error("Choose one authority repository");const repository=options.repository??(options.diagnosticIndexedDb?undefined:await reopenDirectory());
 const ownsRepository=!options.repository&&!options.diagnosticIndexedDb;
 const authority=await openLanAuthority(repository).catch(e=>{if(ownsRepository)repository?.close();throw e}),uid=authority.uid,rawTools=lanTools(authority,repository);
 const invitations=new Map<string,{offer:Offer;pc:RTCPeerConnection;dc:RTCDataChannel;claim?:TableAdmissionClaim;epoch:number}>(),peers=new Map<string,{pc:RTCPeerConnection;close:()=>void;sid:string;terminal?:ReturnType<typeof setTimeout>}>();
 const cloudPeers=new Map<string,{sid:string;wire:ReturnType<typeof cloudWire>;terminal?:ReturnType<typeof setTimeout>}>();
 const gathering=new Map<string,{sid:string;abort:()=>void}>(),negotiating=new Map<string,{sid:string;actor:string;abort:()=>void}>();
 const admissionListeners=new Set<(sid:string|null,reason:"rotate"|"end"|"shutdown")=>void>(),admissionEpoch=new Map<string,number>(),tableTokens=new Map<string,string>();
 const epoch=(sid:string)=>admissionEpoch.get(sid)??0;
 function closeAdmission(sid:string|null,reason:"rotate"|"end"|"shutdown"){if(sid!==null){admissionEpoch.set(sid,epoch(sid)+1);tableTokens.delete(sid)}else tableTokens.clear();for(const fn of admissionListeners)try{fn(sid,reason)}catch{/* observer */}}
 const inviteStatus=new Map<string,{status:InvitationStatus;expires:number;listeners:Set<(status:InvitationStatus)=>void>}>();
 function publishInvite(id:string,status:InvitationStatus){const row=inviteStatus.get(id);if(!row)return;row.status=status;for(const listener of row.listeners)try{listener(status)}catch{/* UI observers do not own pairing */}}
 function pruneInvites(){const now=Date.now();for(const [id,row] of inviteStatus)if(row.expires<=now||row.status!=="waiting"&&!row.listeners.size)inviteStatus.delete(id)}
 function retirePeer(id:string){const entry=peers.get(id);if(entry&&!entry.terminal)entry.terminal=setTimeout(()=>{if(peers.get(id)===entry)entry.close()},LIVE_LIMITS.leaseMs+1000);
  const cloud=cloudPeers.get(id);if(cloud&&!cloud.terminal)cloud.terminal=setTimeout(()=>{if(cloudPeers.get(id)===cloud)cloud.wire.close()},LIVE_LIMITS.leaseMs+1000);
 }
 let closed=false,shutdown:Promise<void>|null=null,tail:Promise<unknown>=Promise.resolve();const cancellation=new Map<string,()=>void>();
 const queue=<T>(fn:()=>Promise<T>):Promise<T>=>{if(closed)return Promise.reject(Error("LAN host closed"));const job=tail.then(()=>{if(closed)throw Error("LAN host closed");return fn()});tail=job.catch(()=>undefined);return job};
 const tools:NonNullable<LiveService["tools"]>={native:true,snapshot:(sid,uid)=>queue(()=>rawTools.snapshot(sid,uid)),init:(sid,source,uid)=>queue(()=>rawTools.init(sid,source,uid)),initNative:(sid,digest,uid)=>queue(()=>rawTools.initNative!(sid,digest,uid)),command:(sid,cmd,uid)=>queue(()=>rawTools.command(sid,cmd,uid)),backup:(sid,uid)=>queue(()=>rawTools.backup(sid,uid)),restore:(sid,source,events,uid)=>queue(()=>rawTools.restore(sid,source,events,uid)),nativeBackup:(sid,uid)=>queue(()=>rawTools.nativeBackup!(sid,uid)),restoreNative:(sid,bytes,uid)=>queue(()=>rawTools.restoreNative!(sid,bytes,uid)),asset:(sid,asset,uid)=>queue(()=>rawTools.asset!(sid,asset,uid))};
 const requireHost=(expected?:string)=>{if(closed||expected!==undefined&&expected!==uid)throw Error("LAN host unavailable")};
 const cancelOffer=(id:string)=>{const entry=invitations.get(id);if(entry){invitations.delete(id);entry.pc.close()}gathering.get(id)?.abort();negotiating.get(id)?.abort();const fn=cancellation.get(id);cancellation.delete(id);fn?.()};
 const clearInvites=(sid?:string)=>{for(const [id,p] of invitations)if(!sid||p.offer.sessionId===sid)cancelOffer(id);for(const [id,p] of gathering)if(!sid||p.sid===sid)cancelOffer(id);for(const [id,p] of negotiating)if(!sid||p.sid===sid)cancelOffer(id)};
 // Expensive immutable Reader preparation must not hold the global live
 // mutation queue. Bound the total work and one operation per exact member.
 // Both checks run through the current peer fence; no detached work can send
 // private bytes to a replaced, revoked or expired peer.
 const preparingReaders=new Set<string>();
 async function prepareReader<T>(sid:string,actor:string,identity:OwnerSnapshot["adventure"],peerQueue:<V>(fn:()=>Promise<V>)=>Promise<V>,prepare:()=>Promise<T>):Promise<T>{
  const key=JSON.stringify([sid,actor]);if(preparingReaders.has(key)||preparingReaders.size>=3)throw Error("Reader preparation busy");
  preparingReaders.add(key);
  async function check(){const result=await authority.snapshot(actor,sid);if(result.kind!=="snapshot"||result.snapshot.capability!=="reader"||result.snapshot.status!=="active"||Date.parse(result.snapshot.expiresAt)<=Date.now()||!result.snapshot.packageReady||!sameCompatIdentity(result.snapshot.adventure,identity))throw Error("Reader access denied");}
  try{
   await peerQueue(check);
   const result=await prepare();
   await peerQueue(check);
   return result;
  }finally{preparingReaders.delete(key);}
 }
 const dispatchPeer=async(sid:string,actor:string,capability:GuestCapability,peerQueue:<T>(fn:()=>Promise<T>)=>Promise<T>,value:unknown,scopedNegotiated=false)=>{
 const req=exact(value,["method","args"],"request");const args=req.args;if(!Array.isArray(args))throw Error("Invalid arguments");
 switch(req.method){
 case "pairing":if(args.length!==0)throw Error("Arguments");return peerQueue(()=>authority.pairing(sid,actor));
 case "snapshot":if(args.length!==1)throw Error("Arguments");return peerQueue(()=>authority.snapshot(actor,sid,args[0]===null?undefined:version(args[0])));
 case "leave":if(args.length!==0)throw Error("Arguments");return peerQueue(async()=>{await authority.leave(sid,actor);retirePeer(actor);return true});
 case "table-token":if(args.length!==0)throw Error("Arguments");return peerQueue(async()=>{const result=await authority.snapshot(actor,sid);return result.kind==="snapshot"?tableTokens.get(sid)??null:null});
 case "available-characters":if(args.length!==0)throw Error("Arguments");return peerQueue(()=>authority.available(sid,actor));
 case "claim-character":if(args.length!==1||typeof args[0]!=="string")throw Error("Arguments");return peerQueue(async()=>{await authority.claimCharacter(sid,actor,args[0] as string);return true});
 case "character-detail":{if(args.length!==2||capability!=="player")throw Error("Reference denied");const slot=uuid(args[0]),request=validateDetailRequest(args[1]);return peerQueue(()=>authority.detail(actor,sid,slot,request))}
 case "command-with-view":{
  if(capability!=="player"||args.length!==1)throw Error("Arguments");
  const cmd=validateCommand(args[0]);scope(sid,cmd.sessionId);if(cmd.writeScope&&!scopedNegotiated)throw Error("Scoped command not negotiated");
  const queued=timingStart();return peerQueue(()=>{timingEnd("host.queue",queued);return authority.commandWithView(actor,cmd)});
 }
 case "command":{if(args.length!==1)throw Error("Arguments");const cmd=validateCommand(args[0]);scope(sid,cmd.sessionId);if(cmd.writeScope)throw Error("Scoped command requires negotiated receipt transport");return peerQueue(()=>authority.command(actor,cmd))}
 case "tools-snapshot":if(args.length!==0)throw Error("Arguments");return peerQueue(()=>rawTools.snapshot(sid,actor));
 case "asset":if(args.length!==1||typeof args[0]!=="string"||args[0].length>128)throw Error("Arguments");return peerQueue(()=>rawTools.asset!(sid,args[0] as string,actor));
 case "reader-compat-view":{if(capability!=="reader"||args.length!==1)throw Error("Reader access denied");const request=compatRequest(args[0]);return prepareReader(sid,actor,request.identity,peerQueue,()=>rawTools.readerCompat(sid,actor,request));}
 case "reader-compat-asset":{if(capability!=="reader"||args.length!==2||typeof args[1]!=="string"||! /^[A-Za-z0-9_-]{1,128}$/.test(args[1]))throw Error("Reader image denied");const identity=validateAdventureIdentity(args[0]),assetId=args[1];return prepareReader(sid,actor,identity,peerQueue,()=>rawTools.readerCompatAsset(sid,actor,identity,assetId));}
 case "package":if(args.length!==1)throw Error("Arguments");const identity=validateAdventureIdentity(args[0]);return peerQueue(()=>authority.download(actor,sid,identity));
 default:throw Error("Forbidden method")
 }};
 const service:LanHostService={transport:"lan",localAuthority:true,tools,...(repository?{repository}:{}),
 async identity(){return closed?null:{uid,anonymous:false}},
 signIn:unsupported,signInGuest:unsupported,signOut:async()=>{await service.shutdown()},
 list:()=>queue(()=>authority.list()),resume:sid=>queue(()=>authority.resume(sid)),fenceTableResumes:()=>queue(()=>authority.fenceTableResumes()),tableGeneration:sid=>queue(()=>authority.tableGeneration(sid)),suspendTableAdmission(sid){admissionEpoch.set(sid,epoch(sid)+1);tableTokens.delete(sid);clearInvites(sid)},setTableToken(sid,token){if(token===null)tableTokens.delete(sid);else{requireHost();if(!/^[a-f0-9]{64}$/.test(token))throw Error("Invalid table token");tableTokens.set(sid,token)}},checkTableResume:(sid,mid,role,secret)=>queue(()=>authority.checkTableResume(sid,mid,role,secret)),subscribeAdmissionClosed(fn){admissionListeners.add(fn);return()=>{admissionListeners.delete(fn)}},reviewRevision:(sid,expected,source,target,bytes)=>queue(()=>authority.reviewRevision(sid,expected,structuredClone(source),structuredClone(target),Uint8Array.from(bytes))),
 migrateRevision:(review,bytes)=>queue(async()=>{const plan=structuredClone(review),payload=Uint8Array.from(bytes),before=requireLanOwner(await authority.snapshot(uid,plan.sessionId));
  let attempted=false;try{return await authority.migrateRevision(plan,payload,()=>{attempted=true})}finally{
   // Stop queued/in-flight private Reader responses even if the authoritative
   // disk commit succeeded but acknowledgement was interrupted. Existing
   // device credentials, role, QR and session remain valid for reconnect.
   if(attempted)for(const member of before.members)if(member.capability==="reader"){const rtc=peers.get(member.id),cloud=cloudPeers.get(member.id);if(rtc?.sid===plan.sessionId)rtc.close();if(cloud?.sid===plan.sessionId)cloud.wire.close();}
  }
 }),downloadStatePackage:(sid,identity)=>queue(()=>authority.downloadStatePackage(sid,structuredClone(identity))),create:seed=>queue(()=>authority.create(seed)),createWithPackage:(seed,bytes)=>queue(()=>authority.createWithPackage(seed,Uint8Array.from(bytes))),createCanonicalWithPackage:(seed,members,bytes)=>queue(()=>authority.createCanonicalWithPackage(seed,members,Uint8Array.from(bytes))),addCanonicalMembers:(sid,expected,identity,members)=>queue(()=>authority.addCanonicalMembers(sid,expected,structuredClone(identity),structuredClone(members))),removeCanonicalMember:(sid,expected,identity,slotId)=>queue(()=>authority.removeCanonicalMember(sid,expected,structuredClone(identity),slotId)),async invite(sid,role){requireHost();const {createOnlineLanInvite,verifyConfiguredSignaling}=await import("./lan-signaling.ts");const endpoint=await verifyConfiguredSignaling();pruneInvites();if(inviteStatus.size>=24)throw Error("Invitation status capacity");const invite=await createOnlineLanInvite(service,sid,role,endpoint);inviteStatus.set(invite.inviteId,{status:"waiting",expires:Date.parse(invite.expiresAt),listeners:new Set()});void invite.ready.then(()=>publishInvite(invite.inviteId,"paired"),()=>publishInvite(invite.inviteId,"failed"));return {id:invite.inviteId,nonce:invite.token,code:invite.token,capability:invite.capability,expiresAt:invite.expiresAt}},
 watchInvitation(id,listener){const row=inviteStatus.get(id);if(!row){listener("failed");return ()=>{}}row.listeners.add(listener);listener(row.status);return ()=>{row.listeners.delete(listener);pruneInvites()}},pair:unsupported,
 async pairing(mid){requireHost();for(const s of await authority.list()){const p=await authority.pairing(s.id,mid);if(p)return p}return null},
 async readCharacterDetail(sid,slot,request,expected){requireHost(expected);const validated=validateDetailRequest(request);return queue(()=>authority.detail(uid,sid,uuid(slot),validated))},
 async snapshot(sid,since,expected){requireHost(expected);return queue(()=>authority.snapshot(uid,sid,since))},
 async command(cmd,expected){requireHost(expected);const result=await queue(()=>authority.command(uid,cmd));if(result.kind==="applied"||result.kind==="duplicate"){
 const action=cmd.action;if(action.kind==="revoke"||action.kind==="deny"){
 // A Master revocation is already durable: never keep sending a private
 // Reader package or an in-flight handout during a terminal grace period.
 const cloud=cloudPeers.get(action.memberId);if(cloud?.sid===cmd.sessionId)cloud.wire.close();
 retirePeer(action.memberId);if(result.kind==="applied"&&action.kind==="revoke"){closeAdmission(cmd.sessionId,"rotate");clearInvites(cmd.sessionId)}}
 if(action.kind==="rotate-invites"||action.kind==="end"){if(result.kind==="applied"||action.kind==="end"){closeAdmission(cmd.sessionId,action.kind==="end"?"end":"rotate");clearInvites(cmd.sessionId)}
  if(action.kind==="end"){for(const [id,p] of peers)if(p.sid===cmd.sessionId)retirePeer(id);for(const p of cloudPeers.values())if(p.sid===cmd.sessionId)p.wire.close()}
  else{try{const current=await authority.snapshot(uid,cmd.sessionId);if(current.kind==="snapshot"&&current.snapshot.capability==="owner")for(const m of current.snapshot.members)if(m.status==="expired"||m.status==="revoked"||m.status==="denied"){const cloud=cloudPeers.get(m.id);if(cloud?.sid===cmd.sessionId)cloud.wire.close();retirePeer(m.id)}}catch{/* Already committed receipt remains definitive. Authorization still fences RPCs. */}}
 }
 }return result},
 uploadPackage:(sid,bytes)=>queue(()=>authority.upload(sid,bytes)),
 downloadPackage:(sid,identity)=>queue(()=>authority.download(uid,sid,identity)),
 exportBackup:sid=>queue(()=>authority.export(sid)),restoreBackup:(bytes,pkg)=>queue(()=>authority.restore(bytes,pkg)),
 cancelOffer,onOfferCancelled(id,fn){if(!invitations.has(id))throw Error("Invitation unavailable");cancellation.set(id,fn);return ()=>{if(cancellation.get(id)===fn)cancellation.delete(id)}},
 async createOffer(sid,capability,claim,signal){
 requireHost();signal?.throwIfAborted();const startedEpoch=epoch(sid);if(!["reader","projection","player"].includes(capability))throw Error("Invalid role");if(claim&&await authority.tableGeneration(sid)!==claim.generation)throw Error("Admission changed");
 const state=await authority.snapshot(uid,sid);if(state.kind!=="snapshot"||state.snapshot.capability!=="owner"||state.snapshot.status!=="active"||Date.parse(state.snapshot.expiresAt)<=Date.now())throw Error("Session unavailable");
 requireHost();signal?.throwIfAborted();if(startedEpoch!==epoch(sid))throw Error("Admission changed");
 for(const [id,p] of invitations)if(Date.parse(p.offer.expiresAt)<=Date.now())cancelOffer(id)
 if(invitations.size+gathering.size+negotiating.size>=LIVE_LIMITS.invites||peers.size>=LIVE_LIMITS.members&&!claim?.memberId)throw Error("LAN peer capacity");
 const pc=peer(),inviteId=crypto.randomUUID(),controller=new AbortController(),abort=()=>{controller.abort();pc.close()};gathering.set(inviteId,{sid,abort});signal?.addEventListener("abort",abort,{once:true});if(signal?.aborted)abort();
 try{controller.signal.throwIfAborted();const dc=pc.createDataChannel("sc-lan-v1",{ordered:true});const offer:Offer={schemaVersion:1,sessionId:sid,inviteId,...(claim?{memberId:claim.memberId??claim.newMemberId??crypto.randomUUID()}:{}),secret:secret(),capability,expiresAt:new Date(Date.now()+LIVE_LIMITS.inviteMinutes*60000).toISOString(),description:await gathered(pc,await pc.createOffer(),controller.signal)};requireHost();controller.signal.throwIfAborted();if(startedEpoch!==epoch(sid)||invitations.has(offer.inviteId))throw Error("Admission changed");invitations.set(offer.inviteId,{offer,pc,dc,epoch:startedEpoch,...(claim?{claim}:{})});return {offer:encodeToken(offer),inviteId:offer.inviteId,expiresAt:offer.expiresAt,capability}}catch(e){pc.close();throw e}finally{gathering.delete(inviteId);signal?.removeEventListener("abort",abort)}
 },
 async acceptAnswer(token,signal){
 requireHost();signal?.throwIfAborted();const answer=decodeAnswer(token),entry=invitations.get(answer.inviteId);if(!entry)throw Error("Invitation unavailable");
 const {offer,pc,dc}=entry;scope(offer.sessionId,answer.sessionId);if(Date.parse(offer.expiresAt)<=Date.now()||await proof(offer,answer)!==answer.proof)throw Error("Invalid or expired answer");
 if(invitations.get(answer.inviteId)!==entry)throw Error("Invitation consumed");signal?.throwIfAborted();invitations.delete(answer.inviteId);
 const actor=offer.memberId??offer.inviteId,sid=offer.sessionId;let wire:ReturnType<typeof channel>|null=null;
 const controller=new AbortController(),abort=()=>{controller.abort();wire?.close();pc.close()};
 // Consumed offers remain cancellable until hello is delivered. A newer
 // verified answer for the same identity supersedes unfinished negotiation.
 for(const [id,job] of negotiating)if(job.sid===sid&&job.actor===actor)cancelOffer(id);
 negotiating.set(offer.inviteId,{sid,actor,abort});signal?.addEventListener("abort",abort,{once:true});if(signal?.aborted)abort();
 const confirm=()=>{requireHost();controller.signal.throwIfAborted();if(entry.epoch!==epoch(sid)||dc.readyState!=="open")throw Error("Admission closed")};
 try{
 controller.signal.throwIfAborted();await pc.setRemoteDescription(answer.description);await opened(dc,controller.signal);confirm();if(peers.size>=LIVE_LIMITS.members&&!peers.has(actor))throw Error("Peer capacity");
 let outstanding=0;
 const pending=await queue(()=>{confirm();return entry.claim?authority.admit(sid,actor,answer.name,offer.capability,Date.parse(offer.expiresAt),entry.claim):authority.pending(sid,actor,answer.name,offer.capability,Date.parse(offer.expiresAt))});
 // A committed but unconfirmed identity remains recoverable with its exact
 // pending proof. A cancelled negotiation never installs a late peer.
 confirm();const previous=peers.get(actor);previous?.close();cloudPeers.get(actor)?.wire.close();
 // The old DataChannel may have enqueued RPCs before a same-identity rejoin.
 // Recheck the transport instance inside the serialized operation, not just at receive time.
 const peerQueue=<T>(fn:()=>Promise<T>):Promise<T>=>queue(()=>{if(peers.get(actor)?.pc!==pc||dc.readyState!=="open")throw Error("Peer replaced");return fn()});
 const dispatch=(value:unknown)=>dispatchPeer(sid,actor,offer.capability,peerQueue,value);
 wire=channel(dc,1024*1024,(id,value)=>{if(closed||++outstanding>8){wire?.close();return}void dispatch(value).then(value=>wire?.send(id,value instanceof Uint8Array?value:{ok:true,value}),()=>wire?.send(id,{ok:false})).catch(()=>wire?.close()).finally(()=>outstanding--)},()=>{pc.close();const entry=peers.get(actor);if(entry?.pc===pc){if(entry.terminal)clearTimeout(entry.terminal);peers.delete(actor)}});
 peers.set(actor,{pc,sid,close:()=>{wire?.close();pc.close()}});
 pc.addEventListener("connectionstatechange",()=>{if(pc.connectionState==="failed"||pc.connectionState==="closed")wire?.close()});
 await wire.send(actor,{ok:true,value:pending});confirm();return pending;
 }catch(e){wire?.close();pc.close();throw e}finally{negotiating.delete(offer.inviteId);cancellation.delete(offer.inviteId);signal?.removeEventListener("abort",abort)}
 },
 async acceptCloudPeer(peer,name,claim,signal){
  requireHost();signal.throwIfAborted();const offer=peer.offer,sid=offer.sessionId,actor=offer.memberId,started=epoch(sid),expires=Date.parse(offer.expiresAt);
  const confirm=()=>{requireHost();signal.throwIfAborted();if(epoch(sid)!==started||Date.now()>=expires)throw Error("Cloud admission closed")};
  const admitted=await queue(()=>{confirm();if(cloudPeers.size+peers.size>=LIVE_LIMITS.members&&!cloudPeers.has(actor)&&!peers.has(actor))throw Error("Peer capacity");return authority.admit(sid,actor,text(name,"name",80),offer.capability,expires,claim)});
  confirm();peers.get(actor)?.close();cloudPeers.get(actor)?.wire.close();
  let outstanding=0,scopedNegotiated=false;let entry:{sid:string;wire:ReturnType<typeof cloudWire>;terminal?:ReturnType<typeof setTimeout>};
  const peerQueue=<T>(fn:()=>Promise<T>)=>queue(()=>{if(cloudPeers.get(actor)!==entry)throw Error("Cloud peer replaced");return fn()});
  const wire:ReturnType<typeof cloudWire>=cloudWire(offer,"o",peer.ownerAuth,1024*1024,(id,value)=>{
   if(closed||++outstanding>8){wire.close();return;}
   const dispatch=async()=>{
    // Feature negotiation is encrypted and tied to the exact admitted peer.
    // Old guests never request it; old hosts deny it without ending the wire.
    const request=exact(value,["method","args"],"cloud request");
    if(request.method==="relay-features"&&Array.isArray(request.args)&&request.args.length===0){
     return peerQueue(async()=>{wire.enableMultiplex();scopedNegotiated=true;return {multiplex:true,receiptView:true,scopedPlayerWrites:true}});
    }
    return dispatchPeer(sid,actor,offer.capability,peerQueue,value,scopedNegotiated);
   };
   void dispatch().then(v=>wire.send(id,v instanceof Uint8Array?v:{ok:true,value:v}),()=>wire.send(id,{ok:false})).catch(()=>wire.close()).finally(()=>outstanding--);
  },()=>{if(cloudPeers.get(actor)===entry){if(entry.terminal)clearTimeout(entry.terminal);cloudPeers.delete(actor)}});
  entry={sid,wire};cloudPeers.set(actor,entry);const abort=()=>wire.close();signal.addEventListener("abort",abort,{once:true});
  try{confirm();await wire.send(actor,{ok:true,value:admitted});confirm();return admitted}catch(e){wire.close();throw e}finally{signal.removeEventListener("abort",abort)}
 },
 async icePath(mid){if(cloudPeers.has(mid))return {local:"cloud",remote:"cloud",protocol:"https"};const p=peers.get(mid);if(!p)throw Error("Peer unavailable");return selectedIcePath(p.pc)},
 shutdown(){if(shutdown)return shutdown;closed=true;closeAdmission(null,"shutdown");admissionListeners.clear();clearInvites();for(const p of peers.values())p.close();peers.clear();for(const p of cloudPeers.values())p.wire.close();cloudPeers.clear();for(const id of inviteStatus.keys())publishInvite(id,"failed");inviteStatus.clear();shutdown=tail.then(()=>authority.shutdown()).finally(()=>{if(ownsRepository)repository?.close()});return shutdown},
 close(){void service.shutdown().catch(()=>undefined)}
 };
 return service
}
export async function prepareLanGuest(token:string,rawName:string,signal?:AbortSignal):Promise<LanGuest>{
 signal?.throwIfAborted();const offer=decodeOffer(token),name=text(rawName,"name",80),pc=peer(),sid=offer.sessionId,uid=offer.memberId??offer.inviteId;
 let closed=false,wire:ReturnType<typeof channel>|null=null,paired=false;const closeListeners=new Set<()=>void>();
 const requests=new Map<string,{resolve:(v:unknown)=>void;reject:(e:unknown)=>void;timer:ReturnType<typeof setTimeout>}>();
 let resolveReady!:(v:PairRequest)=>void,rejectReady!:(e:unknown)=>void;
 const ready=new Promise<PairRequest>((r,j)=>{resolveReady=r;rejectReady=j});void ready.catch(()=>undefined);
 const timeout=setTimeout(()=>close(),60000),abort=()=>close();
 signal?.addEventListener("abort",abort,{once:true});if(signal?.aborted)abort();
 function close(){if(closed)return;closed=true;signal?.removeEventListener("abort",abort);clearTimeout(timeout);wire?.close();pc.close();rejectReady(Error("LAN peer closed"));for(const p of requests.values()){clearTimeout(p.timer);p.reject(Error("LAN peer closed"))}requests.clear();for(const listener of closeListeners)try{listener()}catch{/* observer */}closeListeners.clear()}
 function receive(id:string,value:unknown){try{
 if(id===uid&&!paired){const o=exact(value,["ok","value"],"hello");if(o.ok!==true)throw Error("Pairing denied");const p=validatePair(o.value);scope(sid,p.sessionId);scope(uid,p.memberId);if(p.status!=="pending"&&p.status!=="approved")throw Error("Invalid initial pairing");paired=true;clearTimeout(timeout);resolveReady(p);return}
 const request=requests.get(id);if(!request)throw Error("Unknown response");requests.delete(id);clearTimeout(request.timer);
 if(value instanceof Uint8Array){request.resolve(value);return}
 const o=value as {ok?:unknown;value?:unknown};if(o?.ok===true)request.resolve(exact(value,["ok","value"],"response").value);else if(o?.ok===false){exact(value,["ok"],"response");request.reject(Error("LAN request denied"))}else throw Error("Invalid response")
 }catch{close()}}
 pc.addEventListener("connectionstatechange",()=>{if(pc.connectionState==="failed"||pc.connectionState==="closed")close()});
 pc.addEventListener("datachannel",event=>{const dc=event.channel;if(closed||wire||dc.label!=="sc-lan-v1"||!dc.ordered){close();return}wire=channel(dc,LIVE_LIMITS.packageBytes,receive,close)});
 async function call(method:string,args:unknown[],ms=10000){await ready;if(closed||!wire||requests.size>=8)throw Error("LAN peer unavailable");const id=crypto.randomUUID();return new Promise<unknown>((resolve,reject)=>{const timer=setTimeout(()=>{requests.delete(id);reject(Error("LAN request outcome unknown"));close()},ms);requests.set(id,{resolve,reject,timer});void wire!.send(id,{method,args}).catch(()=>close())})}
 try{signal?.throwIfAborted();await pc.setRemoteDescription(offer.description);signal?.throwIfAborted();const d=await gathered(pc,await pc.createAnswer(),signal);const bare:Omit<Answer,"proof">={schemaVersion:1,sessionId:sid,inviteId:offer.inviteId,name,description:d};const answer=encodeToken({...bare,proof:await proof(offer,bare)});signal?.throwIfAborted();if(closed)throw Error("LAN peer closed");
 return guestView(offer,sid,uid,ready,call,close,()=>closed,closeListeners,answer,()=>selectedIcePath(pc));
 }catch(e){close();throw e}finally{signal?.removeEventListener("abort",abort)}
}
function guestView(offer:Pick<Offer,"capability">,sid:string,uid:string,ready:Promise<PairRequest>,call:(method:string,args:unknown[],ms?:number)=>Promise<unknown>,close:()=>void,isClosed:()=>boolean,closeListeners:Set<()=>void>,answer:string,icePath:()=>Promise<Path>,cloud=false,supportsReceiptView:()=>boolean=()=>false,supportsScopedPlayerWrites:()=>boolean=()=>false):LanGuest{
 const service:LiveService={transport:"lan",...(cloud?{cloudRelay:true as const}:{}),supportsScopedPlayerWrites:()=>offer.capability==="player"&&supportsReceiptView()&&supportsScopedPlayerWrites(),tools:{native:true,snapshot:async(sessionId,expected)=>{scope(sid,sessionId);scope(uid,expected);return call("tools-snapshot",[])},init:unsupported,command:unsupported,backup:unsupported,restore:unsupported,asset:async(sessionId,assetId,expected)=>{scope(sid,sessionId);scope(uid,expected);const bytes=await call("asset",[assetId],60000);if(!(bytes instanceof Uint8Array))throw Error("Invalid asset");return bytes}},
 async identity(){await ready;return isClosed()?null:{uid,anonymous:true}},
 signIn:unsupported,async signInGuest(){await ready;if(isClosed())throw Error("LAN peer closed");return {uid,anonymous:true}},async signOut(){close()},
 list:unsupported,create:unsupported,invite:unsupported,pair:unsupported,
 async pairing(mid){scope(uid,mid);const p=await call("pairing",[]);if(p===null)return null;const result=validatePair(p);scope(uid,result.memberId);scope(sid,result.sessionId);return result},
 async snapshot(sessionId,since,expected){scope(sid,sessionId);if(expected!==undefined)scope(uid,expected);return snapshotFor(validateSnapshotResult(await call("snapshot",[since??null])),sid,offer.capability)},
 async readCharacterDetail(sessionId,slot,request,expected){scope(sid,sessionId);if(expected!==undefined)scope(uid,expected);if(offer.capability!=="player")throw Error("Reference denied");const checked=validateDetailRequest(request);return validateDetailPage(await call("character-detail",[uuid(slot),checked]),checked)},
 async command(raw,expected){if(expected!==undefined)scope(uid,expected);const cmd=validateCommand(raw);scope(sid,cmd.sessionId);if(cmd.writeScope)throw Error("Scoped command requires negotiated receipt transport");return receiptFor(validateCommandResult(await call("command",[cmd])),sid,offer.capability)},
 async commandWithView(raw,expected){
  if(expected!==undefined)scope(uid,expected);const cmd=validateCommand(raw);scope(sid,cmd.sessionId);
  if(cmd.writeScope&&!service.supportsScopedPlayerWrites?.())throw Error("Scoped receipt recovery requires compatible Master");
  if(!supportsReceiptView()||offer.capability!=="player")return {receipt:await service.command(cmd,expected),view:null};
  // Negotiate before first dispatch. Never fall back after an ambiguous send.
  const reply=exact(await call("command-with-view",[cmd]),["receipt","view"],"command reply");
  const receipt=receiptFor(validateCommandResult(reply.receipt),sid,offer.capability);
  const view=reply.view===null?null:snapshotFor(validateSnapshotResult(reply.view),sid,offer.capability);
  if(view&&(receipt.kind!=="applied"&&receipt.kind!=="duplicate"||view.kind==="unchanged"||view.kind==="snapshot"&&view.snapshot.version<receipt.version))throw Error("Invalid receipt view");
  return {receipt,view};
 },
 uploadPackage:unsupported,async downloadPackage(sessionId,identity){scope(sid,sessionId);const bytes=await call("package",[validateAdventureIdentity(identity)],60000);if(!(bytes instanceof Uint8Array))throw Error("Invalid package");await verifyLivePackage(bytes,identity);return bytes},
 exportBackup:unsupported,restoreBackup:unsupported,close
 };
 return {answer,sessionId:sid,memberId:uid,capability:offer.capability,service,ready,icePath,isClosed,subscribeClosed(listener){if(isClosed()){listener();return()=>{}}closeListeners.add(listener);return()=>{closeListeners.delete(listener)}},async currentTableToken(){const result=await call("table-token",[]);if(result!==null&&(typeof result!=="string"||! /^[a-f0-9]{64}$/.test(result)))throw Error("Invalid table token");return result as string|null},async listAvailableCharacters(){const rows=await call("available-characters",[]);if(!Array.isArray(rows)||rows.length>LIVE_LIMITS.characters)throw Error("Invalid roster");return rows.map(raw=>{const x=exact(raw,["id","name"],"character choice");return {id:uuid(x.id),name:text(x.name,"name",256)}})},async claimCharacter(id){if(await call("claim-character",[id])!==true)throw Error("Character claim not confirmed")},async leave(){if(await call("leave",[])!==true)throw Error("Leave not confirmed")},close}
}
export function prepareCloudGuest(token:string,rawName:string,signal?:AbortSignal):LanGuest{
 const g=openCloudGuest(token,rawName,signal);
 return guestView(g.offer,g.sid,g.uid,g.ready,g.call,g.close,g.isClosed,g.closeListeners,g.answer,async()=>({local:"cloud",remote:"cloud",protocol:"https"}),true,g.supportsReceiptView,g.supportsScopedPlayerWrites);
}

export function requireLanOwner(snapshot:SnapshotResult):OwnerSnapshot{if(snapshot.kind!=="snapshot"||snapshot.snapshot.capability!=="owner")throw Error("LAN owner snapshot unavailable");return snapshot.snapshot}

/** The live host and local catalog must use the same selected physical directory. */
export function hostDirectory(service:LiveService):DirectoryRepository|undefined{if(service.transport!=="lan")return undefined;const repo=(service as LanHostService).repository;if(!repo)throw Error("Authorize the host data directory first");return repo}
