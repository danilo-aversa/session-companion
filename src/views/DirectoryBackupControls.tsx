import {useRef,useState} from "react";
import {Button,Status} from "../ui";
import {backupSelectedDirectory,type DirectoryCopyResult} from "../data/directory-repository";
import {migrateLegacyBrowserData} from "../data/directory-migration";
/** Independent storage action for Preferences. Copy to a fresh physical folder; restore by selecting it. */
export function DirectoryBackupControls({disabled=false,onActivity}:{disabled?:boolean;onActivity?:(busy:boolean)=>void}){
 const active=useRef(false),[busy,setBusy]=useState(false),[result,setResult]=useState<DirectoryCopyResult|null>(null),[error,setError]=useState<string|null>(null);
 function perform(task:()=>Promise<DirectoryCopyResult>){if(active.current||disabled)return;active.current=true;setBusy(true);setError(null);setResult(null);onActivity?.(true);
 void task().then(setResult,e=>{if(!(e instanceof DOMException&&e.name==="AbortError"))setError(e instanceof Error?e.message:"Backup not confirmed")}).finally(()=>{active.current=false;setBusy(false);onActivity?.(false)});}
 return <div className="sc-preferences-group"><h3>Complete directory backup</h3><p className="sc-meta">Copy every confirmed application namespace to a separate fresh folder. To restore, select that folder as the data directory. No overwrite or automatic switch.</p><Button icon="download" disabled={disabled||busy} onClick={()=>perform(backupSelectedDirectory)}>{busy?"Copying verified data…":"Back up entire directory"}</Button><Button disabled={disabled||busy} onClick={()=>perform(migrateLegacyBrowserData)}>Migrate browser archives to new folder</Button><p className="sc-meta">Migration copies native adventures, characters, Studio, matching map/tool sessions and theme. Legacy JSON and diagnostic shared sessions remain separate; close other editing tabs before migrating.</p>{result&&<Status tone="success">{result.namespaces} namespaces verified in {result.folder}. The current directory is unchanged.</Status>}{error&&<Status tone="error">{error}</Status>}</div>
}
