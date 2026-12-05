import {useCallback,useRef,useState} from "react";
import {useMasterRepository,useMasterDiagnostic} from "../app/master-storage";
import {useDMNavigationLock} from "../app/dm-navigation";
import {Button,IconButton,ConfirmDialog,FileInput,Status,requestDownload} from "../ui";
import {startBrowserHost,currentActiveBrowserSession,currentBrowserHost,activateBrowserSession} from "../data/browser-host";
import {navigateLive} from "../app/live-router";
import type {LanHostService} from "../data/lan-service";
import {RestoreLiveSession,exactSessionPackage} from "./live/SessionSetup";
import {restoreRemoteSessionTools} from "../data/remote-session-tools";
import {requireLanOwner} from "../data/lan-service";
type Kind="characters"|"drafts";
const names={characters:"Characters",drafts:"Studio drafts"} as const;
const filenames={characters:"session-companion-characters-backup.json",drafts:"session-companion-drafts.scdraftbackup"} as const;
/** Advanced archive operations live in Storage, not in the play workspaces.
 * Open exact selected repository lazily, retain original store validation. */
export function ArchiveBackups({disabled,onActivity}:{disabled:boolean;onActivity:(busy:boolean)=>void}){
 const repo=useMasterRepository(),diagnostic=useMasterDiagnostic();
 const [busy,setBusy]=useState(false),[restoreBusy,setRestoreBusy]=useState(false),[error,setError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null),[confirm,setConfirm]=useState<{kind:Kind;file:File}|null>(null),[host,setHost]=useState<LanHostService|null>(null),[toolsFile,setToolsFile]=useState<File|null>(null);
 const active=useRef(false);
 useDMNavigationLock(busy||restoreBusy);
 const available=!!repo||diagnostic;
 async function restoreTools(file:File){await operate(async()=>{if(file.size>1024*1024)throw Error("Tools backup exceeds size limit.");const service=currentBrowserHost(),sessionId=currentActiveBrowserSession();if(!service||!sessionId)throw Error("Open the matching live session first");const snapshot=requireLanOwner(await service.snapshot(sessionId));const {adventure}=await exactSessionPackage(service,snapshot);if(currentActiveBrowserSession()!==sessionId||currentBrowserHost()!==service)throw Error("Active session changed");await restoreRemoteSessionTools(service,{adventure,sourceDigest:snapshot.adventure.digest,sessionId},new Uint8Array(await file.arrayBuffer()));setToolsFile(null);setNotice("Tools backup restored.")})}
 const reportRestore=useCallback((value:boolean)=>{setRestoreBusy(value);onActivity(value)},[onActivity]);
 async function operate(task:()=>Promise<void>){if(active.current||disabled||restoreBusy)return;active.current=true;setBusy(true);onActivity(true);setError(null);setNotice(null);try{await task()}catch(e){setError(e instanceof Error?e.message:"Backup operation failed")}finally{active.current=false;setBusy(false);onActivity(false)}}
 async function withStore(kind:Kind,file?:File){
  const store=kind==="characters"?await (await import("../data/character-store")).openCharacterStore(repo):await (await import("../data/draft-store")).openDraftStore(repo);
  try{if(file){await store.restoreBackup(file);setNotice(names[kind]+" restored.");}else{const bytes=await store.exportBackup();requestDownload(new Blob([Uint8Array.from(bytes).buffer]),filenames[kind]);setNotice("Download requested.");}}finally{store.close()}
 }
 return <details className="sc-preferences-group"><summary>Individual archive backups</summary>
  {error&&<Status tone="error">{error}</Status>}{notice&&<Status>{notice}</Status>}
  {(["characters","drafts"] as const).map(kind=><div key={kind} className="sc-preferences-group"><div className="sc-panel-heading"><h3>{names[kind]}</h3><IconButton label={"Export "+names[kind]+" backup"} icon="download" disabled={!available||disabled||busy||restoreBusy||!!confirm} onClick={()=>void operate(()=>withStore(kind))}/></div><FileInput label={"Restore "+names[kind]+" backup"} disabled={!available||disabled||busy||restoreBusy||!!confirm} onFile={file=>setConfirm({kind,file})}/></div>)}
  <div className="sc-preferences-group"><h3>Live session</h3><div className="sc-actions"><IconButton label="Export active session" icon="download" disabled={!currentActiveBrowserSession()||disabled||busy||restoreBusy} onClick={()=>void operate(async()=>{const sid=currentActiveBrowserSession(),service=currentBrowserHost();if(!sid||!service)throw Error("No active session");const bytes=await service.exportBackup(sid);requestDownload(new Blob([Uint8Array.from(bytes).buffer],{type:"application/json"}),"session-companion-live-backup.json");setNotice("Download requested.")})}/></div>{host?<RestoreLiveSession service={host} onActivity={reportRestore} onCreated={snapshot=>{void activateBrowserSession(host,snapshot).then(result=>navigateLive({page:"live-session",sessionId:result.id})).catch(e=>setError(e instanceof Error?e.message:"Could not resume restored session"))}}/>:<Button disabled={!repo||disabled||busy||restoreBusy} onClick={()=>void operate(async()=>setHost(await startBrowserHost()))}>Restore session backup</Button>}<FileInput label="Restore shared tools backup" accept=".json,application/json" disabled={!currentActiveBrowserSession()||disabled||busy||restoreBusy||!!toolsFile} onFile={setToolsFile}/></div>
  {toolsFile&&<ConfirmDialog title="Restore shared tools?" confirmLabel="Restore" pending={busy} onCancel={()=>setToolsFile(null)} onConfirm={()=>void restoreTools(toolsFile)}><p>Only a fresh matching session can accept this backup.</p></ConfirmDialog>}
  {confirm&&<ConfirmDialog title={"Restore "+names[confirm.kind]+"?"} confirmLabel="Restore backup" pending={busy} onCancel={()=>setConfirm(null)} onConfirm={()=>{const selected=confirm;if(!selected||!available)return;void operate(async()=>{await withStore(selected.kind,selected.file);setConfirm(null)})}}><p>Replaces existing archive data. Keep a backup before restoring.</p></ConfirmDialog>}
 </details>;
}
