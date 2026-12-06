import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from "react";
import {chooseDirectory,directorySelectionEpoch,directoryStatus,reopenDirectory,requestDirectoryAccess,subscribeDirectory,reviewNativeHostTransfer,abandonNativeHostTransfer,type NativeTransferReview,type DirectoryRepository,type DirectoryStatus,type DiskPreimage} from "../data/directory-repository";
import {readDirectoryTheme,writeDirectoryTheme,writeTheme,type AppTheme,type ThemePreference} from "./preferences";
import {Button,IconButton,Status,ConfirmDialog} from "../ui";
import {useDMNavigationLock} from "./dm-navigation";
import {HostEntryPanel,hostLaunchMode,useHostLaunch} from "./host-launch";
import {requiresHostRegrant} from "./host-launch-contract";
export type MasterAccess={mode:"checking"|"required"|"directory"|"diagnostic";repository:DirectoryRepository|null;status:DirectoryStatus|null;epoch:number;error:string|null};
type Control=MasterAccess&{refresh:()=>void;openDiagnostic:()=>void};
const Context=createContext<MasterAccess|null>(null);
export const useMasterRepository=()=>useContext(Context)?.repository??undefined;
export const useMasterDiagnostic=()=>useContext(Context)?.mode==="diagnostic";
export function MasterStorageProvider({access,children}:{access:MasterAccess;children:ReactNode}){return <Context.Provider value={access}>{children}</Context.Provider>;}
function diagnosticRequested(){if(hostLaunchMode()==="owner"&&requiresHostRegrant(location.hash))return false;return import.meta.env.VITE_SC_DIAGNOSTIC_STORAGE==="browser"||new URLSearchParams(location.search).get("storage")==="browser-diagnostic";}
export function useMasterAccess():Control{
 const [access,setAccess]=useState<MasterAccess>(()=>({mode:"checking",repository:null,status:null,epoch:directorySelectionEpoch(),error:null}));
 const current=useRef<{repo:DirectoryRepository;epoch:number}|null>(null),life=useRef(0),mounted=useRef(false),seen=useRef(directorySelectionEpoch());
 const refresh=useCallback(():void=>{
  const ticket=++life.current;const epoch=directorySelectionEpoch();seen.current=epoch;
  if(current.current&&current.current.epoch!==epoch){current.current.repo.close();current.current=null;setAccess({mode:"checking",repository:null,status:null,epoch,error:null});}
  void (async()=>{
   let observed:DirectoryStatus|null=null;
   try{
    const status=await directoryStatus();observed=status;if(!mounted.current||ticket!==life.current)return;
    if(epoch!==directorySelectionEpoch()){refresh();return;}
    if(status.state!=="ready"){
     current.current?.repo.close();current.current=null;
     const diagnostic=diagnosticRequested()&&!status.name&&(status.state==="unselected"||status.state==="unsupported");
     setAccess(old=>{const mode=diagnostic?"diagnostic":"required",error=status.message??null;return old.mode===mode&&old.epoch===epoch&&old.error===error&&old.status?.state===status.state&&old.status?.name===status.name&&old.status?.lastSave===status.lastSave?old:{mode,repository:null,status,epoch,error};});return;
    }
    if(!current.current){const repo=await reopenDirectory();if(!mounted.current||ticket!==life.current||epoch!==directorySelectionEpoch()){repo.close();return;}current.current={repo,epoch};}
    const repo=current.current.repo;setAccess(old=>old.mode==="directory"&&old.repository===repo&&old.epoch===epoch&&old.status?.state===status.state&&old.status?.name===status.name&&old.status?.lastSave===status.lastSave?old:{mode:"directory",repository:repo,status,epoch,error:null});
   }catch(e){if(!mounted.current||ticket!==life.current)return;current.current?.repo.close();current.current=null;setAccess({mode:"required",repository:null,status:observed?{...observed,state:"error"}:null,epoch,error:e instanceof Error?e.message:"Directory access not confirmed."});}
  })();
 },[]);
 useEffect(()=>{mounted.current=true;refresh();const onSelection=()=>{if(seen.current!==directorySelectionEpoch()||!current.current)refresh();};const unsubscribe=subscribeDirectory(onSelection);
  const onFocus=()=>{if(document.visibilityState!=="hidden")refresh();};window.addEventListener("focus",onFocus);document.addEventListener("visibilitychange",onFocus);
  return()=>{mounted.current=false;life.current++;unsubscribe();window.removeEventListener("focus",onFocus);document.removeEventListener("visibilitychange",onFocus);current.current?.repo.close();current.current=null;};
 },[refresh]);
 const openDiagnostic=()=>{const url=new URL(location.href);url.searchParams.set("storage","browser-diagnostic");history.replaceState(history.state,"",url);refresh();};
 return {...access,refresh,openDiagnostic};
}
export function DirectoryGate({access,recovery}:{access:Control;recovery?:ReturnType<typeof useNativeTransferRecovery>}){
 const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);const active=useRef(false);const launch=useHostLaunch();
 const [confirmRecovery,setConfirmRecovery]=useState(false),[confirmNew,setConfirmNew]=useState(false),[confirmCloudRecovery,setConfirmCloudRecovery]=useState(false);
 useDMNavigationLock(busy||confirmNew||confirmRecovery||confirmCloudRecovery);
 function authorize(forcePicker=false,initialize=false,recoverFromStoppedHost=false){if(active.current||launch.busy||recovery?.busy)return;active.current=true;setBusy(true);setError(null);
  void (async()=>{try{const repo=!forcePicker&&access.status?.state==="permission"?await requestDirectoryAccess():await chooseDirectory({existingOnly:recoverFromStoppedHost||hostLaunchMode()==="owner"&&!initialize,...(recoverFromStoppedHost?{recoverFromStoppedHost:true as const}:{})});repo.close();}catch(e){if(!(e instanceof DOMException&&e.name==="AbortError"))setError(e instanceof Error?e.message:"Directory selection not confirmed.");}finally{active.current=false;setBusy(false);access.refresh();}})();
 }
 const unsupported=access.status?.state==="unsupported",publicEntry=hostLaunchMode()==="entry",requested=hostLaunchMode()==="owner"&&(requiresHostRegrant(location.hash)||launch.incomingState!=="none"||!!recovery?.review||!!recovery?.error);
 return <main className="sc-main" aria-label="Master data directory"><section className="sc-panel sc-preferences-content">
  <h1>{publicEntry?"Play locally":"Data folder"}</h1>
  {recovery?.checking&&<Status>Checking transferred directory…</Status>}
  {recovery?.error&&<Status tone="error">{recovery.error}<Button disabled={busy||recovery.busy} icon="reset" onClick={recovery.retry}>Check folder again</Button></Status>}
  {recovery?.review&&<><Status>{recovery.review.expired?"The automatic Play request has expired.":"An interrupted transfer was found."} Your data is already local; open it without replaying the old request.</Status><Button variant="primary" icon="check" disabled={busy||recovery.busy} onClick={()=>setConfirmRecovery(true)}>Recover existing local folder</Button></>}
  {confirmRecovery&&recovery?.review&&<ConfirmDialog title="Recover the existing local folder?" confirmLabel="Recover folder" pending={recovery.busy} onCancel={()=>setConfirmRecovery(false)} onConfirm={()=>void recovery.recover().then(ok=>{if(ok)setConfirmRecovery(false)})}><p><strong>{recovery.review.folder}</strong></p><p>Discard only the old automatic Play request. Campaigns, characters, saved sessions and the local ownership fence remain unchanged. You can then explicitly resume the exact campaign.</p></ConfirmDialog>}
  {confirmCloudRecovery&&<ConfirmDialog title="Recover the existing Host data folder?" confirmLabel="Host stopped — choose existing folder" pending={busy} onCancel={()=>setConfirmCloudRecovery(false)} onConfirm={()=>{setConfirmCloudRecovery(false);authorize(true,false,true)}}><p>Close every local Host browser tab, stop Session Companion Host, and close other Master tabs first. Then select the same existing folder. Only its ownership marker will change; saved campaigns, characters and sessions will remain. Do not reopen the old local workspace for play.</p></ConfirmDialog>}
  {confirmNew&&<ConfirmDialog title="Set up a new data folder?" confirmLabel="Choose new folder" pending={busy} onCancel={()=>setConfirmNew(false)} onConfirm={()=>{setConfirmNew(false);authorize(true,true)}}><p>Only choose this when starting a new library. To reopen a campaign or recover a transfer, cancel and open the existing folder instead.</p></ConfirmDialog>}
  {publicEntry&&<HostEntryPanel disabled={busy}/>}
  {requested&&<Status>{launch.incomingState==="verifying"?"Verifying the transferred folder and one-use Play request…":"Select the same transferred data folder. Do not create a new folder for a saved campaign."}</Status>}
  {launch.incomingError&&<Status tone="error">{launch.incomingError}</Status>}
  {launch.incomingState!=="none"&&<div className="sc-actions">{access.mode==="directory"&&launch.incomingState==="failed"&&<Button disabled={busy||launch.busy} icon="reset" onClick={()=>void launch.verifyIncoming(true)}>Retry transfer verification</Button>}<Button disabled={busy||launch.busy} onClick={launch.skipIncoming}>Continue manually (no automatic Play)</Button></div>}
  {publicEntry&&<p className="sc-meta">Use the local workspace for new campaigns. Open existing browser data only to access your previous archive.</p>}
  
  {access.mode==="checking"?<Status>Opening data folder…</Status>:<details open={!publicEntry||!!access.status?.name||!!error||!!access.error}><summary>{publicEntry?"Existing browser data":"Data folder access"}</summary>
   {unsupported?<Status tone="error">Use Chrome or Edge on desktop to choose a writable folder.</Status>:access.status?.name&&<p>{access.status.name}</p>}
   {(error||access.error)&&<Status tone="error">{error??access.error}</Status>}
   <div className="sc-actions">{!unsupported&&<Button variant="primary" icon="library" disabled={busy||launch.busy||recovery?.busy} onClick={()=>authorize(!!recovery?.review||launch.incomingState==="failed"&&access.status?.state==="ready")}>{access.status?.state==="permission"?"Grant folder access":hostLaunchMode()==="owner"?"Open existing data folder":"Choose data folder"}</Button>}{requested&&access.status?.state==="permission"&&!unsupported&&<Button disabled={busy||launch.busy||recovery?.busy} onClick={()=>authorize(true)}>Choose a different existing folder</Button>}{hostLaunchMode()==="owner"&&!requested&&!unsupported&&access.status?.state==="unselected"&&<Button disabled={busy||launch.busy||recovery?.busy} onClick={()=>setConfirmNew(true)}>Set up new data folder</Button>}<IconButton label="Retry folder access" icon="reset" disabled={busy||launch.busy||recovery?.busy} onClick={access.refresh}/><IconButton label="Preferences" icon="settings" disabled={busy||launch.busy||recovery?.busy} onClick={()=>{location.hash="#/settings";}}/></div>
   {!unsupported&&hostLaunchMode()==="preview"&&<Button disabled={busy} onClick={()=>setConfirmCloudRecovery(true)}>Recover existing Host folder</Button>}
   {!requested&&!access.status?.name&&(unsupported||access.status?.state==="unselected")&&<details><summary>Browser diagnostics (not durable Master storage)</summary><Button disabled={busy} onClick={access.openDiagnostic}>Open browser diagnostics</Button></details>}
  </details>}
 </section></main>;
}
export function useMasterTheme(access:MasterAccess,onPreference:(value:ThemePreference)=>void){
 const current=useRef<{repository:DirectoryRepository;preimage:DiskPreimage}|null>(null),life=useRef(0),active=useRef(false);
 const [saving,setSaving]=useState(false);
 const repo=access.repository;
 useDMNavigationLock(saving);
 useEffect(()=>{
  const ticket=++life.current;current.current=null;
  if(!repo)return;
  void readDirectoryTheme(repo).then(value=>{if(ticket===life.current){current.current={repository:repo,preimage:value.preimage};onPreference({theme:value.theme,warning:null});}},()=>{if(ticket===life.current)onPreference({theme:"light",warning:"Directory appearance could not be read. Recover the settings before saving."});});
  return()=>{life.current++;current.current=null;};
 },[repo,onPreference]);
 return (theme:AppTheme)=>{
  if(access.mode==="diagnostic"){onPreference(writeTheme(theme,()=>localStorage));return;}
  if(!repo){onPreference({theme,warning:"Appearance preview only. Authorize a data directory to save settings."});return;}
  if(active.current)return;
  const expected=current.current;if(!expected||expected.repository!==repo){onPreference({theme,warning:"Appearance is not saved. Directory settings readback is unavailable."});return;}
  const ticket=life.current;active.current=true;setSaving(true);
  void writeDirectoryTheme(repo,theme,expected.preimage).then(value=>{if(ticket===life.current){current.current={repository:repo,preimage:value.preimage};onPreference({theme:value.theme,warning:null});}},async()=>{if(ticket!==life.current)return;try{const latest=await readDirectoryTheme(repo);if(ticket===life.current){current.current={repository:repo,preimage:latest.preimage};onPreference({theme:latest.theme,warning:"Appearance save not confirmed. Current directory setting reloaded; review and retry."});}}catch{if(ticket===life.current){current.current=null;onPreference({theme,warning:"Appearance preview only. Directory save not confirmed."});}}}).finally(()=>{active.current=false;setSaving(false);});
 };
}

export function useNativeTransferRecovery(access:MasterAccess,incoming:boolean){
 const enabled=hostLaunchMode()==="owner"&&access.mode==="directory"&&!incoming;
 const [result,setResult]=useState<{epoch:number;review:NativeTransferReview|null;error:string|null}|null>(null),[busy,setBusy]=useState(false),[attempt,setAttempt]=useState(0);
 const life=useRef(0),working=useRef(false);
 useDMNavigationLock(busy);
 useEffect(()=>{const token=++life.current;setResult(null);if(!enabled)return;void reviewNativeHostTransfer().then(review=>{if(life.current===token)setResult({epoch:access.epoch,review,error:null})},e=>{if(life.current===token)setResult({epoch:access.epoch,review:null,error:e instanceof Error?e.message:"Transfer review unavailable."})});return()=>{life.current++};},[enabled,access.epoch,attempt]);
 const current=enabled&&result?.epoch===access.epoch?result:null;
 async function recover(){if(!current?.review||working.current)return false;const token=life.current;working.current=true;setBusy(true);try{await abandonNativeHostTransfer(current.review);if(life.current===token)setResult({epoch:access.epoch,review:null,error:null});return true;}catch(e){if(life.current===token)setResult({...current,error:e instanceof Error?e.message:"Recovery not confirmed."});return false;}finally{working.current=false;setBusy(false);}}
 return {checking:enabled&&!current,review:current?.review??null,error:current?.error??null,busy,retry:()=>setAttempt(n=>n+1),recover};
}
