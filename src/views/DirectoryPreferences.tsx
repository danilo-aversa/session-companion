import {useCallback,useEffect,useRef,useState} from "react";
import {Button,ConfirmDialog,FileInput,Status,requestDownload} from "../ui";
import {chooseDirectory,directoryStatus,reopenDirectory,requestDirectoryAccess,subscribeDirectory,sameDiskPreimage,directorySelectionEpoch,type DiskPreimage,type DirectoryRepository,type DirectoryStatus} from "../data/directory-repository";
import {DirectoryBackupControls} from "./DirectoryBackupControls";
import {openNativeLibrary} from "../data/native-library";
import {migrateNativeLibraryToDirectory} from "../data/directory-native-library";
import type {NativeStore} from "../domain/adventure/contracts";
type ArchiveStatus=DiskPreimage&{epoch:number;lastSave:string|null;count:number};
type Confirmation={kind:"switch"}|{kind:"migrate";expected:ArchiveStatus}|{kind:"recover";expected:ArchiveStatus}|{kind:"restore";expected:ArchiveStatus;file:File};
const sameArchive=(a:ArchiveStatus|null,b:ArchiveStatus)=>!!a&&a.epoch===b.epoch&&b.epoch===directorySelectionEpoch()&&sameDiskPreimage(a,b);
const namespace="adventures";
const formatDate=(value:string|null)=>value?new Date(value).toLocaleString():"No confirmed archive save";
async function withArchive<T>(work:(repo:DirectoryRepository,store:NativeStore)=>Promise<T>,expected?:ArchiveStatus):Promise<T>{
 const repo=await reopenDirectory();let store:NativeStore|undefined;
 try{
  // Use the canonical adapter and reject a restore against a generation not reviewed by the user.
  const guarded:DirectoryRepository=expected===undefined?repo:{...repo,async read(key){const snapshot=await repo.read(key);if(key===namespace&&(expected.epoch!==directorySelectionEpoch()||!sameDiskPreimage(snapshot,expected)))throw Error("Directory archive changed. Refresh and review the current generation.");return snapshot;}};
  store=await openNativeLibrary(guarded);return await work(repo,store);
 }finally{store?.close();repo.close();}
}
export function DirectoryPreferences({onActivity}:{onActivity:(busy:boolean)=>void}){
 const [status,setStatus]=useState<DirectoryStatus|null>(null),[archive,setArchive]=useState<ArchiveStatus|null>(null),[busy,setBusy]=useState(false),[backupBusy,setBackupBusy]=useState(false),[error,setError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null),[confirmation,setConfirmation]=useState<Confirmation|null>(null);
 const active=useRef(false),mounted=useRef(false),generation=useRef(0);
 async function refresh(){
  const token=++generation.current;setArchive(null);
  try{
   const next=await directoryStatus();if(!mounted.current||generation.current!==token)return;
   setStatus(next);
   if(next.state!=="ready")return;
   const verified=await withArchive(async(repo,store)=>{const epoch=directorySelectionEpoch(),before=await repo.read(namespace);const rows=await store.list();const after=await repo.read(namespace);if(epoch!==directorySelectionEpoch()||!sameDiskPreimage(before,after))throw Error("Archive changed while checking the directory. Refresh.");return {epoch,generation:after.generation,token:after.token,lastSave:after.lastSave,recovered:after.recovered,count:rows.length};});
   if(mounted.current&&generation.current===token)setArchive(verified);
  }catch(e){if(mounted.current&&generation.current===token)setError(e instanceof Error?e.message:"Directory readback failed.");}
 }
 useEffect(()=>{mounted.current=true;void refresh();const update=()=>{if(!active.current&&document.visibilityState!=="hidden")void refresh();};const unsubscribe=subscribeDirectory(update);window.addEventListener("focus",update);document.addEventListener("visibilitychange",update);return()=>{mounted.current=false;generation.current++;unsubscribe();window.removeEventListener("focus",update);document.removeEventListener("visibilitychange",update);};},[]);
 async function perform(task:()=>Promise<string|void>){
  if(active.current||backupBusy)return;active.current=true;setBusy(true);onActivity(true);setError(null);setNotice(null);generation.current++;
  try{const message=await task();if(mounted.current&&message)setNotice(message);}
  catch(e){if(mounted.current&&!(e instanceof DOMException&&e.name==="AbortError"))setError(e instanceof Error?e.message:"Directory operation not confirmed.");}
  finally{if(mounted.current){await refresh();setBusy(false);setConfirmation(null);onActivity(false);}active.current=false;}
 }
 function select(){void perform(async()=>{const repo=await chooseDirectory();try{return "Directory selected. Verified archive status is shown below.";}finally{repo.close();}});}
 function reconnect(){void perform(async()=>{const repo=await requestDirectoryAccess();try{return "Directory permission granted. Checking the archive."; }finally{repo.close();}});}
 function confirm(){
  const target=confirmation;if(!target)return;
  if(target.kind==="switch"){select();return;}
  if(!sameArchive(archive,target.expected)){setError("Directory archive changed. Refresh and review.");setConfirmation(null);return;}
  const expected=target.expected;
  if(target.kind==="migrate")void perform(async()=>{const legacy=await openNativeLibrary();try{const repo=await reopenDirectory();try{const disk=await repo.read(namespace);if(expected.epoch!==directorySelectionEpoch()||!sameDiskPreimage(disk,expected))throw Error("Archive changed. Review migration again.");const result=await migrateNativeLibraryToDirectory(legacy,repo);return result.revisions+" native adventure revisions migrated and read back from disk. Legacy browser data remains untouched.";}finally{repo.close();}}finally{legacy.close();}});
  else if(target.kind==="recover")void perform(()=>withArchive(async(repo)=>{const recovered=await repo.recover(namespace,expected);return "Verified previous adventure generation recovered as generation "+recovered.generation+".";},expected));
  else if(target.kind==="restore")void perform(()=>withArchive(async(_repo,store)=>{await store.restoreBackup(target.file);return "Native adventure backup restored to the selected directory.";},expected));
 }
 const reportBackup=useCallback((value:boolean)=>{setBackupBusy(value);onActivity(value);},[onActivity]);
 const permitted=status?.state==="ready"&&!!archive;
 const writable=!!archive&&permitted&&!archive.recovered&&!busy&&!backupBusy;
 return <section className="sc-preferences-group" aria-label="Data directory">
  <h3>Data directory</h3>
  <p className="sc-meta">Select a dedicated folder on a drive of your choice. The selected directory is the Master repository. The archive controls below apply only to native adventures. Legacy browser data is not migrated automatically.</p>
  {!status?<Status>Checking directory access…</Status>:<>
   <dl className="sc-pref-facts"><div><dt>Selected folder</dt><dd>{status.name??"No folder selected"}</dd></div><div><dt>Authorization</dt><dd>{status.state==="unsupported"?"Unsupported in this browser":status.state==="unselected"?"Not selected":status.state==="permission"?"Permission required":status.state==="error"?"Access unconfirmed":"Read/write permission granted"}</dd></div>
    <div><dt>Adventure archive</dt><dd>{archive?archive.recovered?"Recovery required":archive.count+" verified revision(s)":status.state==="ready"?"Disk readback not confirmed":"Unavailable"}</dd></div>
    <div><dt>Last confirmed adventure save</dt><dd>{formatDate(archive?.lastSave??null)}</dd></div></dl>
   {status.state==="unsupported"?<Status>Use a compatible desktop browser such as Chrome or Edge for the Master directory. Guests do not need filesystem permission. No folder write was attempted.</Status>:<div className="sc-actions">
    <Button variant="primary" icon="library" disabled={busy||backupBusy} onClick={()=>status.name?setConfirmation({kind:"switch"}):select()}>{status.name?"Change data folder":"Choose data folder"}</Button>
    {status.state==="permission"&&<Button disabled={busy||backupBusy} onClick={reconnect}>Grant folder access</Button>}
    <Button icon="reset" disabled={busy||backupBusy} onClick={()=>{setError(null);void refresh();}}>Refresh directory status</Button>
   </div>}
   {status.message&&<Status tone="error">{status.message}</Status>}
  </>}
  {busy&&<Status>Working with the selected directory…</Status>}
  {error&&<Status tone="error">{error}</Status>}{notice&&<Status>{notice}</Status>}
  {status?.state==="ready"&&<DirectoryBackupControls disabled={busy||!!confirmation||!!archive?.recovered} onActivity={reportBackup}/>}
  {archive&&<div className="sc-preferences-group"><h3>Native adventure archive</h3><p className="sc-meta">These actions affect only the verified native adventure namespace. They do not merge unrelated folders, delete legacy data or claim to back up characters or shared sessions.</p>
   <div className="sc-actions"><Button icon="upload" disabled={!writable||archive.generation!==0} onClick={()=>setConfirmation({kind:"migrate",expected:archive})}>Migrate native browser archive</Button>
    <Button icon="download" disabled={!permitted||busy||backupBusy} onClick={()=>void perform(()=>withArchive(async(_repo,store)=>{const bytes=await store.exportBackup();requestDownload(new Blob([Uint8Array.from(bytes).buffer],{type:"application/zip"}),"adventures.scbackup");return "Native adventure backup download requested.";},archive))}>Export native archive backup</Button>
    {archive.recovered&&<Button disabled={busy||backupBusy} onClick={()=>setConfirmation({kind:"recover",expected:archive})}>Recover verified generation</Button>}</div>
   <FileInput label="Restore native archive backup" accept=".scbackup,application/zip" description="Replaces the selected native adventure archive after validation. Existing conflicting revisions are rejected." disabled={!writable} onFile={file=>{if(writable&&!active.current)setConfirmation({kind:"restore",expected:archive,file});}}/>
  </div>}
  {confirmation&&<ConfirmDialog title={confirmation.kind==="switch"?"Change data folder?":confirmation.kind==="migrate"?"Migrate native adventure archive?":confirmation.kind==="recover"?"Recover verified generation?":"Restore native archive backup?"} confirmLabel={confirmation.kind==="switch"?"Choose folder":confirmation.kind==="migrate"?"Migrate native archive":confirmation.kind==="recover"?"Recover generation":"Restore native archive"} pending={busy} confirmDisabled={confirmation.kind!=="switch"&&!sameArchive(archive,confirmation.expected)} onCancel={()=>setConfirmation(null)} onConfirm={confirm}>
    <p>{confirmation.kind==="switch"?"Opens or initializes the selected directory. No automatic copy or merge; the previous folder remains unchanged. Changing the folder stops the current browser host.":confirmation.kind==="migrate"?"Copies the native browser archive to an empty adventure namespace, with disk verification. Does not remove browser data.":confirmation.kind==="recover"?"Republishes the last verified native adventure generation. The damaged generation is not treated as current.":"Restore "+confirmation.file.name+" into the selected folder and exact reviewed generation. Export a backup first."}</p>
  </ConfirmDialog>}
 </section>;
}
