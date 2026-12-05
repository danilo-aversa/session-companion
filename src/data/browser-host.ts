import {directorySelectionEpoch,subscribeDirectory,reopenDirectory} from "./directory-repository.ts";
import {openLanHostService,type LanGuest,type LanHostService} from "./lan-service.ts";
import {verifyConfiguredSignaling} from "./lan-signaling.ts";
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
 const job=(async()=>{if(closing)await closing;await verifyConfiguredSignaling();const repository=await reopenDirectory();try{const opened=await openLanHostService({repository});if(token!==intent||selectedEpoch!==directorySelectionEpoch()){await opened.shutdown();throw Error("Data directory changed while starting the host")}host=opened;notify();return opened}catch(e){repository.close();throw e}})();
 opening=job;void job.finally(()=>{if(opening===job)opening=null}).catch(()=>undefined);return job;
}
