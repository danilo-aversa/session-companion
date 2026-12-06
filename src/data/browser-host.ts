import {directorySelectionEpoch,directorySelectionIdentity,directoryStatus,subscribeDirectory,reopenDirectory,reviewNativeHostTransfer,type DirectoryRepository} from "./directory-repository.ts";
import {isNativeHostOrigin,probeNativeHost,type NativeHostProbe} from "./native-host.ts";
import {compatibleHostCandidate} from "../app/host-launch-contract.ts";
import {discardLanGuestPending} from "./live-connection.ts";
import {openLanHostService,requireLanOwner,type LanGuest,type LanHostService} from "./lan-service.ts";
import type {OwnerSnapshot} from "../domain/live/contracts.ts";
import {exact} from "../domain/character/validate.ts";
import {uuid,version} from "../domain/live/validate.ts";
import {parseStrictJson} from "../domain/adventure/json.ts";
import {CLOUD_ORIGIN} from "./cloud-config.ts";
import {configuredSignaling,newTableLobbyCredential,ensureTableKey,checkedTableKey,openTableLobby,clearTableResume,hasTableResume,resumeTableAdmission,updateTableResumeToken,TableCredentialRecovery,type TableLobby,type TableLobbyCredential,type TableLobbyStatus} from "./lan-signaling.ts";

let host:LanHostService|null=null,opening:Promise<LanHostService>|null=null,closing:Promise<void>|null=null,permissionTimer:ReturnType<typeof setTimeout>|null=null;
const expectedNativeCandidate:unknown=import.meta.env.VITE_SC_BUILD_CANDIDATE;
const matchesNative=(probe:NativeHostProbe)=>probe.state==="ready"&&compatibleHostCandidate(expectedNativeCandidate,probe.host.candidate);
 function monitorHostPermission(service:LanHostService){if(permissionTimer)clearTimeout(permissionTimer);permissionTimer=setTimeout(async()=>{
  if(host!==service)return;const status=await directoryStatus().catch(()=>null);
  if(host!==service)return;if(status?.state!=="ready"){void stopBrowserHost().catch(()=>undefined);return}
  // A stopped process/network interruption is not a different executable.
  // A positively identified incompatible build must release the old writer.
  if(isNativeHostOrigin()){const probe=await probeNativeHost();if(host!==service)return;if(probe.state!=="unreachable"&&!matchesNative(probe)){void stopBrowserHost().catch(()=>undefined);return}}
  monitorHostPermission(service)
 },5000)}
let guest:LanGuest|null=null,epoch=directorySelectionEpoch(),intent=0;
const listeners=new Set<()=>void>();
const notify=()=>{for(const fn of listeners)try{fn()}catch{/* observers do not own transport */}};
export const subscribeBrowserHost=(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn)}};
export const currentBrowserHost=()=>host;
export const currentBrowserGuest=()=>guest;
let detachGuest:(()=>void)|null=null,guestTimer:ReturnType<typeof setTimeout>|null=null,guestRetry:ReturnType<typeof setTimeout>|null=null,guestOpening:{sessionId:string;controller:AbortController;promise:Promise<LanGuest|null>}|null=null,guestAbort:AbortController|null=null,guestIntent=0,terminalGuest:LanGuest|null=null,terminalResume:{sessionId:string;error:TableCredentialRecovery}|null=null;
 function scheduleRejoin(value:LanGuest,attempt=0){
  if(guest!==value||terminalGuest===value||!value.isClosed()||!hasTableResume(value.sessionId)||attempt>=8)return;
  // Do not repeatedly hit the relay when the browser is offline or retry an
  // authenticated terminal denial. A fresh explicit QR is then required.
  if(value.service.cloudRelay&&(typeof navigator!=="undefined"&&navigator.onLine===false||typeof document!=="undefined"&&document.visibilityState==="hidden"))return;
  if(guestRetry)clearTimeout(guestRetry);guestRetry=setTimeout(()=>{guestRetry=null;if(guest!==value||terminalGuest===value||value.service.cloudRelay&&(typeof navigator!=="undefined"&&navigator.onLine===false||typeof document!=="undefined"&&document.visibilityState==="hidden"))return;
   void ensureBrowserGuest(value.sessionId).then(result=>{if(!result)scheduleRejoin(value,attempt+1)},e=>{if(e instanceof TableCredentialRecovery)terminalGuest=value;else scheduleRejoin(value,attempt+1)});
  },Math.min(30000,1000*2**attempt))
 }
 export function retainBrowserGuest(value:LanGuest){if(guest===value)return;guestIntent++;guestAbort?.abort();guestAbort=null;detachGuest?.();if(guestTimer)clearTimeout(guestTimer);if(guestRetry)clearTimeout(guestRetry);guestTimer=guestRetry=null;const previous=guest;guest=value;terminalGuest=null;terminalResume=null;previous?.close();const id=value.sessionId;detachGuest=value.subscribeClosed(()=>{notify();scheduleRejoin(value)});async function refreshToken(){if(guest!==value||value.isClosed()||!hasTableResume(id))return;try{const token=await value.currentTableToken();if(token&&guest===value)updateTableResumeToken(id,value.memberId,token)}catch{/* confirmed peer status is independently fenced */}finally{if(guest===value&&!value.isClosed())guestTimer=setTimeout(()=>void refreshToken(),15000)}}void refreshToken();notify()}
export function closeBrowserGuest(){guestIntent++;guestAbort?.abort();guestAbort=null;detachGuest?.();detachGuest=null;if(guestTimer)clearTimeout(guestTimer);if(guestRetry)clearTimeout(guestRetry);guestTimer=guestRetry=null;const previous=guest;guest=null;terminalGuest=null;terminalResume=null;if(previous){discardLanGuestPending(previous.sessionId,previous.memberId);previous.close()}clearTableResume();notify()}
 /** Explicit exit confirms release of the character on the local authority before forgetting the device. */
 export async function leaveBrowserGuest(sessionId?:string){const target=sessionId??guest?.sessionId;let current=guest;if(target&&(!current||current.sessionId!==target||current.isClosed())){if(!hasTableResume(target))throw Error("Cannot confirm release. Ask the Director to remove this device.");current=await ensureBrowserGuest(target)}if(!current||current.isClosed()||target&&current.sessionId!==target)throw Error("Reconnect before leaving. Character release is not confirmed.");await current.leave();if(guest===current)closeBrowserGuest()}
 export function ensureBrowserGuest(sessionId:string):Promise<LanGuest|null>{if(guest?.sessionId===sessionId&&!guest.isClosed())return Promise.resolve(guest);if(!hasTableResume(sessionId))return Promise.resolve(null);if(terminalResume?.sessionId===sessionId)return Promise.reject(terminalResume.error);if(typeof navigator!=="undefined"&&navigator.onLine===false&&configuredSignaling()===CLOUD_ORIGIN)return Promise.resolve(null);if(guestOpening?.sessionId===sessionId&&!guestOpening.controller.signal.aborted)return guestOpening.promise;guestAbort?.abort();const ticket=++guestIntent,controller=new AbortController();guestAbort=controller;const job=resumeTableAdmission(sessionId,controller.signal).then(value=>{if(ticket!==guestIntent||controller.signal.aborted||value.sessionId!==sessionId){value.close();return null}if(guestAbort===controller)guestAbort=null;retainBrowserGuest(value);return value}).catch(e=>{if(e instanceof TableCredentialRecovery&&ticket===guestIntent){terminalResume={sessionId,error:e};if(guest?.sessionId===sessionId)terminalGuest=guest;}throw e});const request={sessionId,controller,promise:job};guestOpening=request;void job.finally(()=>{if(guestOpening===request)guestOpening=null;if(guestAbort===controller)guestAbort=null}).catch(()=>undefined);return job}
export function stopBrowserHost(){
 intent++;if(permissionTimer)clearTimeout(permissionTimer);permissionTimer=null;stopTableAdmission();detachAdmission?.();detachAdmission=null;activeSession=null;
 const current=host,pending=opening,previous=closing;host=null;
 // Transfer/regrant must wait for an in-flight authority open to observe the
 // cancelled intent and release its lock, even when no Host was mounted yet.
 if(current||pending){
  const stopped=current?current.shutdown().finally(()=>current.repository?.close()):previous??Promise.resolve();
  const job=Promise.allSettled([stopped,pending?.then(()=>undefined,()=>undefined)??Promise.resolve()]).then(results=>{const failed=results.find(result=>result.status==="rejected");if(failed?.status==="rejected")throw failed.reason}).finally(()=>{if(closing===job)closing=null});
  closing=job;
 }
 notify();return closing??Promise.resolve()
}
subscribeDirectory(()=>{const next=directorySelectionEpoch();if(next!==epoch){epoch=next;void stopBrowserHost().catch(()=>undefined)}});
/** Module lifetime, not route lifetime. Never opens a host from a guest link. */
export function startBrowserHost():Promise<LanHostService>{
 if(host)return Promise.resolve(host);if(opening)return opening;
 const token=++intent,selectedEpoch=directorySelectionEpoch();
 const job=(async()=>{if(closing)await closing;if(isNativeHostOrigin()){if(!matchesNative(await probeNativeHost()))throw Error("Open the matching installed Host before starting Play.");if(await reviewNativeHostTransfer())throw Error("Finish the transferred data folder recovery in Library before starting Play.");}if(token!==intent||selectedEpoch!==directorySelectionEpoch())throw Error("Data directory changed while starting the host");const repository=await reopenDirectory();let opened:LanHostService|undefined;try{opened=await openLanHostService({repository});if(token!==intent||selectedEpoch!==directorySelectionEpoch()){await opened.shutdown();throw Error("Data directory changed while starting the host")}const selection=await readSelection(repository);if(!selection||selection.selectionIdentity!==directorySelectionIdentity())await opened.fenceTableResumes();if(token!==intent||selectedEpoch!==directorySelectionEpoch()){await opened.shutdown();throw Error("Data directory changed while starting the host")}
 host=opened;monitorHostPermission(opened);detachAdmission=opened.subscribeAdmissionClosed((sid,reason)=>{if(sid===null||sid===activeSession){const target=activeSession;stopTableAdmission();if(reason==="end"){activeSession=null;notify()}else if(reason==="rotate"&&target)void ensureTableAdmission(target)}});notify();return opened}catch(e){await opened?.shutdown().catch(()=>undefined);repository.close();throw e}})();
 opening=job;void job.finally(()=>{if(opening===job)opening=null}).catch(()=>undefined);return job;
}

/** Exact selected revisions, not a global archive selection or implicit party. */
export interface BrowserSessionSelection{
 adventure:{id:string;revision:string;digest:string};
 characters:readonly {id:string;revision:string;digest:string;sessionId?:string;expectedVersion?:number}[];
 title?:string;
}
/** Single validated local create path shared by Live setup and the selected-adventure action. */
export async function createBrowserSessionFromRevision(service:LanHostService,selection:BrowserSessionSelection){
 const repo=service.repository;if(!repo)throw Error("Authorize the host data directory first");
 const {validatePackageBytes}=await import("../domain/adventure/package.ts");
 const {openNativeLibrary}=await import("./native-library.ts"),{LIVE_LIMITS}=await import("../domain/live/contracts.ts");
 const chosen={adventure:{...selection.adventure},characters:selection.characters.map(c=>({...c})),title:selection.title};
 if(chosen.characters.length>LIVE_LIMITS.characters||new Set(chosen.characters.map(c=>JSON.stringify([c.id,c.revision]))).size!==chosen.characters.length)throw Error("Invalid character selection");
 const library=await openNativeLibrary(repo);
 try{
 const bytes=await library.exportPackage({id:chosen.adventure.id,revision:chosen.adventure.revision}),pkg=await validatePackageBytes(bytes),manifest=pkg.adventure.manifest;
 if(pkg.digest!==chosen.adventure.digest||manifest.id!==chosen.adventure.id||manifest.revision!==chosen.adventure.revision)throw Error("Selected adventure revision changed. Review the archive.");
 const members=await loadCanonicalMembers(repo,chosen.characters);
 return await service.createCanonicalWithPackage({title:chosen.title?.trim()||manifest.title,adventure:{id:manifest.id,revision:manifest.revision,digest:pkg.digest,bytes:bytes.length}},members,bytes);
 }finally{library.close()}
}
async function loadCanonicalMembers(repo:DirectoryRepository,characters:BrowserSessionSelection["characters"]){
 const {openCharacterStore}=await import("./character-store.ts"),{initialCharacterSession}=await import("../domain/character/session.ts");
 const archive=await openCharacterStore(repo);
 try{
 const members:import("../domain/character/canonical-live.ts").CanonicalSeedMember[]=[];
 for(const selected of characters){
 const key={id:selected.id,revision:selected.revision};const record=await archive.get(key);if(!record||record.digest!==selected.digest)throw Error("Character revision changed. Reload archive.");
 const scope=selected.sessionId!==undefined?{...key,sessionId:selected.sessionId}:null;if(scope&&!(await archive.listSessions(key)).some(saved=>saved.sessionId===scope.sessionId&&saved.id===key.id&&saved.revision===key.revision))throw Error("Selected character session no longer exists. Review the party.");const state=scope?await archive.getSession(scope):initialCharacterSession(record,{...key,sessionId:"live-seed"});if(selected.expectedVersion!==undefined&&state.version!==selected.expectedVersion)throw Error("Saved party changed. Review the current state.");if(state.digest!==selected.digest||state.scope.id!==key.id||state.scope.revision!==key.revision||selected.sessionId!==undefined&&state.scope.sessionId!==selected.sessionId)throw Error("Saved character session changed. Review the party.");members.push({record,state,sourceSession:scope!==null});
 }

 return members;
 }finally{archive.close()}
}
/** Explicit Master request to append only the saved campaign party's missing
 * exact revisions. Not used by automatic resume and not callable by guests. */
export async function addBrowserSavedParty(service:LanHostService,reviewed:OwnerSnapshot){
 if(service!==host||!service.localAuthority||!service.repository||reviewed.capability!=="owner"||reviewed.status!=="active")throw Error("Active local Master required");
 const identity=structuredClone(reviewed.adventure),expected=reviewed.version,sid=reviewed.id,repo=service.repository;
 const {loadCampaignParty}=await import("./campaign-parties.ts"),{sameDiskPreimage}=await import("./directory-repository.ts");
 const selection=await loadCampaignParty(repo,identity),refs=selection.characters;
 if(!refs.length)throw Error("Select and save the campaign party in Library first.");
 const members=await loadCanonicalMembers(repo,refs);
 const current=await loadCampaignParty(repo,identity);if(!sameDiskPreimage(selection.preimage,current.preimage)||JSON.stringify(refs)!==JSON.stringify(current.characters))throw Error("Saved party changed. Review it in Library.");
 if(service!==host||activeSession!==sid)throw Error("Live session changed");
 return service.addCanonicalMembers(sid,expected,identity,members);
}
let launching=false;
export type BrowserPlaySelection=Omit<BrowserSessionSelection,"characters">&{characters?:BrowserSessionSelection["characters"]};
/** Load saved campaign refs only when actually creating a new session. Existing Play must not depend on a damaged/changed setup. */
export async function startBrowserSessionFromRevision(selection:BrowserPlaySelection){
 if(launching)throw Error("A browser session launch is already in progress");launching=true;
 try{const copy:BrowserPlaySelection={adventure:{...selection.adventure},...(selection.characters!==undefined?{characters:selection.characters.map(c=>({...c}))}:{}),...(selection.title!==undefined?{title:selection.title}:{})};const service=await startBrowserHost(),repo=service.repository!;const saved=await readSelection(repo),matches:OwnerSnapshot[]=[];
 for(const row of await service.list()){if(row.status!=="active")continue;const candidate=requireLanOwner(await service.snapshot(row.id));if(candidate.adventure.id===copy.adventure.id&&candidate.adventure.revision===copy.adventure.revision&&candidate.adventure.digest===copy.adventure.digest&&candidate.packageReady)matches.push(candidate)}
 const current=matches.find(x=>x.id===saved?.sessionId);if(!current&&matches.length>1)throw Error("More than one saved session for this revision. Select the session to resume.");
 const existing=current??matches[0];let result:OwnerSnapshot;if(existing)result=await service.resume(existing.id);else{const characters=copy.characters??await (await import("./campaign-parties.ts")).readCampaignParty(repo,copy.adventure);result=await createBrowserSessionFromRevision(service,{...copy,characters})}await activateBrowserSession(service,result);return result}finally{launching=false}
}

/** Active session and its reusable table credential live in the selected directory.
 * The current handle-selection identity fences copied/restored folders and reselects.
 * A table generation is committed with revocation, before any credential can be reused. */
type ActiveSelection={schemaVersion:1;selectionIdentity:string;sessionId:string;generation:number;credential:TableLobbyCredential};
async function readSelection(repo:DirectoryRepository):Promise<ActiveSelection|null>{
 const disk=await repo.read("live-selection");return decodeSelection(disk)}
function decodeSelection(disk:import("./directory-repository.ts").DiskSnapshot):ActiveSelection|null{if(disk.recovered)throw Error("Recover the active session selection first");if(!disk.bytes)return null;
 const x=exact(parseStrictJson(disk.bytes,"active session"),["schemaVersion","selectionIdentity","sessionId","generation","credential"],"active session"),rawCredential=x.credential as Record<string,unknown>,hasKey=!!rawCredential&&Object.hasOwn(rawCredential,"privateKey"),c=exact(rawCredential,["token","hostAuth",...(hasKey?["privateKey"]:[])],"table credential");
 if(hasKey&&typeof c.privateKey!=="string")throw Error("Invalid private table credential");
 if(x.schemaVersion!==1||typeof x.selectionIdentity!=="string"||! /^[a-f0-9-]{36}$/.test(x.selectionIdentity)||typeof c.token!=="string"||! /^[a-f0-9]{64}$/.test(c.token)||typeof c.hostAuth!=="string"||! /^[a-f0-9]{64}$/.test(c.hostAuth))throw Error("Invalid active session selection");
 return {schemaVersion:1,selectionIdentity:x.selectionIdentity,sessionId:uuid(x.sessionId),generation:version(x.generation),credential:{token:c.token,hostAuth:c.hostAuth,...(hasKey&&typeof c.privateKey==="string"?(checkedTableKey(c.privateKey),{privateKey:c.privateKey}):{})}};
}
let selectionTail:Promise<unknown>=Promise.resolve();
async function prepareSelection(service:LanHostService,sid:string):Promise<ActiveSelection>{
 const job=selectionTail.then(async()=>{if(currentBrowserHost()!==service||!service.repository)throw Error("Host changed");const repo=service.repository,identity=directorySelectionIdentity();if(!identity)throw Error("Data directory selection not confirmed");
  const generation=await service.tableGeneration(sid),disk=await repo.read("live-selection"),old=decodeSelection(disk);
  const same=old!==null&&old.sessionId===sid&&old.selectionIdentity===identity;
  if(same&&old.generation===generation&&old.credential.privateKey)return old;
  const credential=await ensureTableKey(same&&old.generation===generation?old.credential:{...newTableLobbyCredential(),...(same&&old.credential.privateKey?{privateKey:old.credential.privateKey}:{})});
  const next:ActiveSelection={schemaVersion:1,selectionIdentity:identity,sessionId:sid,generation,credential};
  if(currentBrowserHost()!==service||identity!==directorySelectionIdentity())throw Error("Host changed");
  await repo.commit("live-selection",disk,new TextEncoder().encode(JSON.stringify(next)));return next;
 });selectionTail=job.catch(()=>undefined);return job;
}
let activeSession:string|null=null,detachAdmission:(()=>void)|null=null;
export const currentActiveBrowserSession=()=>activeSession;
export async function activateBrowserSession(service:LanHostService,snapshot:OwnerSnapshot){
 if(snapshot.status!=="active")throw Error("Session ended");await prepareSelection(service,snapshot.id);
 if(host!==service)throw Error("Host changed");if(activeSession!==snapshot.id){stopTableAdmission();activeSession=snapshot.id;notify()}
 void ensureTableAdmission(snapshot.id);return snapshot;
}
/** Used by Play/Live entry on reload. Never guess when multiple sessions exist. */
export async function resumeActiveBrowserSession():Promise<OwnerSnapshot|null>{
 const service=await startBrowserHost(),repo=service.repository!,saved=await readSelection(repo),rows=(await service.list()).filter(x=>x.status==="active");
 const selected=rows.find(x=>x.id===saved?.sessionId)??(rows.length===1?rows[0]:undefined);
 if(!selected)return null;return activateBrowserSession(service,await service.resume(selected.id));
}
export async function resumeBrowserSession(sessionId:string):Promise<OwnerSnapshot>{const service=await startBrowserHost();return activateBrowserSession(service,await service.resume(sessionId))}
export type TableAdmissionState={sessionId:string;status:"loading"|"ready"|"error";token?:string;expiresAt?:string;readerProof?:string;message?:string};
let tableState:TableAdmissionState|null=null,tableController:AbortController|null=null,tableLobby:TableLobby|null=null,tableTicket=0,tableWork:Promise<void>=Promise.resolve(),tableRetry:ReturnType<typeof setTimeout>|null=null;
const tableListeners=new Set<()=>void>();
export const subscribeTableAdmission=(fn:()=>void)=>{tableListeners.add(fn);return()=>{tableListeners.delete(fn)}};
export const currentTableAdmission=()=>tableState;
function publishTable(value:TableAdmissionState|null){tableState=value;for(const fn of tableListeners)try{fn()}catch{/* observers */}}
function stopTableAdmissionInternal(preserve=false){if(activeSession&&host)host.suspendTableAdmission(activeSession);tableTicket++;if(tableRetry)clearTimeout(tableRetry);tableRetry=null;tableController?.abort();tableController=null;const old=tableLobby;tableLobby=null;if(old){const previous=tableWork;tableWork=previous.catch(()=>undefined).then(()=>old.stop(preserve))}publishTable(null)}
export function stopTableAdmission(){stopTableAdmissionInternal()}
/** Network work never delays local play. Exactly one lifecycle per active host. */
export function ensureTableAdmission(sessionId:string):Promise<void>{
 if(!host||activeSession!==sessionId)return Promise.resolve();
 if(tableState?.sessionId===sessionId&&(tableState.status==="loading"||tableState.status==="ready"))return tableWork;
 const preserve=tableState?.sessionId===sessionId&&tableState.status==="error";stopTableAdmissionInternal(preserve);const service=host,ticket=tableTicket,controller=new AbortController();tableController=controller;publishTable({sessionId,status:"loading"});
 const alive=()=>ticket===tableTicket&&host===service&&activeSession===sessionId&&!controller.signal.aborted;
 function fail(error:unknown){if(!alive())return;service.setTableToken(sessionId,null);publishTable({sessionId,status:"error",message:error instanceof Error?error.message:"Pairing unavailable"});let configured=false;try{configured=!!configuredSignaling()}catch{/* invalid build config */}if(configured&&(typeof navigator==="undefined"||navigator.onLine!==false))tableRetry=setTimeout(()=>{if(alive())void ensureTableAdmission(sessionId)},20000)}
 function status(value:TableLobbyStatus){if(alive()){service.setTableToken(sessionId,value.token);publishTable({sessionId,status:"ready",...value})}}
 const previous=tableWork;const job=previous.catch(()=>undefined).then(async()=>{if(!alive())return;try{
  const selection=await prepareSelection(service,sessionId);if(!alive())return;
  const lobby=await openTableLobby(service,sessionId,status,fail,controller.signal,undefined,selection.credential);
  if(!alive()){await lobby.stop();return}tableLobby=lobby;
 }catch(e){fail(e)}});
 tableWork=job;return job;
}
if(typeof window!=="undefined"){
 const wake=()=>{
  if(typeof document!=="undefined"&&document.visibilityState==="hidden"||typeof navigator!=="undefined"&&navigator.onLine===false)return;
  if(activeSession&&tableState?.status==="error")void ensureTableAdmission(activeSession);
  const current=guest;
  if(current?.isClosed()&&terminalGuest!==current&&hasTableResume(current.sessionId)){
   if(guestRetry)clearTimeout(guestRetry);guestRetry=null;
   void ensureBrowserGuest(current.sessionId).then(result=>{if(!result)scheduleRejoin(current)},e=>{if(e instanceof TableCredentialRecovery)terminalGuest=current;else scheduleRejoin(current)});
  }
 };
 window.addEventListener("online",wake);window.addEventListener("pageshow",wake);window.addEventListener("focus",wake);
 if(typeof document!=="undefined")document.addEventListener("visibilitychange",wake);
}
