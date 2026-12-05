import {directorySelectionEpoch,subscribeDirectory,reopenDirectory} from "./directory-repository.ts";
import {openLanHostService,type LanGuest,type LanHostService} from "./lan-service.ts";

let host:LanHostService|null=null,opening:Promise<LanHostService>|null=null,closing:Promise<void>|null=null;
let guest:LanGuest|null=null,epoch=directorySelectionEpoch(),intent=0;
const listeners=new Set<()=>void>();
const notify=()=>{for(const fn of listeners)try{fn()}catch{/* observers do not own transport */}};
export const subscribeBrowserHost=(fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn)}};
export const currentBrowserHost=()=>host;
export const currentBrowserGuest=()=>guest;
export function retainBrowserGuest(value:LanGuest){if(guest!==value)guest?.close();guest=value;notify()}
export function closeBrowserGuest(){guest?.close();guest=null;notify()}
export function stopBrowserHost(){intent++;const current=host;host=null;notify();if(current){const job=current.shutdown().finally(()=>{current.repository?.close();if(closing===job)closing=null});closing=job}return closing??Promise.resolve()}
subscribeDirectory(()=>{const next=directorySelectionEpoch();if(next!==epoch){epoch=next;void stopBrowserHost().catch(()=>undefined)}});
/** Module lifetime, not route lifetime. Never opens a host from a guest link. */
export function startBrowserHost():Promise<LanHostService>{
 if(host)return Promise.resolve(host);if(opening)return opening;
 const token=++intent,selectedEpoch=directorySelectionEpoch();
 const job=(async()=>{if(closing)await closing;const repository=await reopenDirectory();try{const opened=await openLanHostService({repository});if(token!==intent||selectedEpoch!==directorySelectionEpoch()){await opened.shutdown();throw Error("Data directory changed while starting the host")}host=opened;notify();return opened}catch(e){repository.close();throw e}})();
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
 const {openNativeLibrary}=await import("./native-library.ts"),{openCharacterStore}=await import("./character-store.ts");
 const {initialCharacterSession}=await import("../domain/character/session.ts"),{playerSheet}=await import("../domain/character/player.ts"),{LIVE_LIMITS}=await import("../domain/live/contracts.ts");
 const chosen={adventure:{...selection.adventure},characters:selection.characters.map(c=>({...c})),title:selection.title};
 if(chosen.characters.length>LIVE_LIMITS.characters||new Set(chosen.characters.map(c=>JSON.stringify([c.id,c.revision]))).size!==chosen.characters.length)throw Error("Invalid character selection");
 const library=await openNativeLibrary(repo);
 try{
 const bytes=await library.exportPackage({id:chosen.adventure.id,revision:chosen.adventure.revision}),pkg=await validatePackageBytes(bytes),manifest=pkg.adventure.manifest;
 if(pkg.digest!==chosen.adventure.digest||manifest.id!==chosen.adventure.id||manifest.revision!==chosen.adventure.revision)throw Error("Selected adventure revision changed. Review the archive.");
 const archive=await openCharacterStore(repo);
 try{
 const sheets=[];
 for(const selected of chosen.characters){
 const key={id:selected.id,revision:selected.revision};const record=await archive.get(key);if(!record||record.digest!==selected.digest)throw Error("Character revision changed. Reload archive.");
 const scope=selected.sessionId!==undefined?{...key,sessionId:selected.sessionId}:null;if(scope&&!(await archive.listSessions(key)).some(saved=>saved.sessionId===scope.sessionId&&saved.id===key.id&&saved.revision===key.revision))throw Error("Selected character session no longer exists. Review the party.");const state=scope?await archive.getSession(scope):initialCharacterSession(record,{...key,sessionId:"live-seed"});if(selected.expectedVersion!==undefined&&state.version!==selected.expectedVersion)throw Error("Saved party changed. Review the current state.");if(state.digest!==selected.digest||state.scope.id!==key.id||state.scope.revision!==key.revision||selected.sessionId!==undefined&&state.scope.sessionId!==selected.sessionId)throw Error("Saved character session changed. Review the party.");sheets.push(playerSheet(record,state));
 }
 return await service.createWithPackage({title:chosen.title?.trim()||manifest.title,adventure:{id:manifest.id,revision:manifest.revision,digest:pkg.digest,bytes:bytes.length},characters:sheets},bytes);
 }finally{archive.close()}
 }finally{library.close()}
}
let launching=false;
/** UI calls this once, then navigates to the returned authoritative session id. */
export async function startBrowserSessionFromRevision(selection:BrowserSessionSelection){
 if(launching)throw Error("A browser session launch is already in progress");launching=true;
 try{const copy:BrowserSessionSelection={adventure:{...selection.adventure},characters:selection.characters.map(c=>({...c})),...(selection.title!==undefined?{title:selection.title}:{})};const service=await startBrowserHost();return await createBrowserSessionFromRevision(service,copy)}finally{launching=false}
}
