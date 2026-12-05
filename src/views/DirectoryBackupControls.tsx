import {useRef,useState} from "react";
import {Button,Status} from "../ui";
import {backupSelectedDirectory,type DirectoryCopyResult} from "../data/directory-repository";
/** Independent storage action for Preferences. Copy to a fresh physical folder; restore by selecting it. */
export function DirectoryBackupControls({disabled=false,onActivity}:{disabled?:boolean;onActivity?:(busy:boolean)=>void}){
 const active=useRef(false),[busy,setBusy]=useState(false),[result,setResult]=useState<DirectoryCopyResult|null>(null),[error,setError]=useState<string|null>(null);
 function backup(){if(active.current||disabled)return;active.current=true;setBusy(true);setError(null);setResult(null);onActivity?.(true);
 void backupSelectedDirectory().then(setResult,e=>{if(!(e instanceof DOMException&&e.name==="AbortError"))setError(e instanceof Error?e.message:"Backup not confirmed")}).finally(()=>{active.current=false;setBusy(false);onActivity?.(false)});}
 return <div className="sc-preferences-group"><h3>Complete directory backup</h3><p className="sc-meta">Copy every confirmed application namespace to a separate fresh folder. To restore, select that folder as the data directory. No overwrite or automatic switch.</p><Button icon="download" disabled={disabled||busy} onClick={backup}>{busy?"Copying verified data…":"Back up entire directory"}</Button>{result&&<Status tone="success">{result.namespaces} namespaces verified in {result.folder}. The current directory is unchanged.</Status>}{error&&<Status tone="error">{error}</Status>}</div>
}
