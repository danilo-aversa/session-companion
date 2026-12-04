// Temporary functional integration view; CHAT 02 owns production UI in src/views.
import {useEffect,useState,type ChangeEvent} from "react";
import type {FoundationViewProps} from "./App";
import {type AdventureManifest,MANIFEST_BYTES,BACKUP_BYTES,readJsonFile} from "../domain/manifest";
function message(e:unknown):string{return e instanceof Error?e.message:String(e);}
export function IntegrationView({store,route,go,offlineReady}:FoundationViewProps){
  const [items,setItems]=useState<AdventureManifest[]>([]);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [status,setStatus]=useState("");
  async function refresh(){setItems(await store.list());}
  useEffect(()=>{let active=true;void store.list().then(a=>{if(active)setItems(a);},e=>{if(active)setError(message(e));}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[store]);
  async function action(run:()=>Promise<void>){setBusy(true);setError("");setStatus("");try{await run();await refresh();}catch(e){setError(message(e));try{await refresh();}catch{/* Preserve the original operation error. */}}finally{setBusy(false);}}
  function importFile(e:ChangeEvent<HTMLInputElement>,restore:boolean){
    const file=e.currentTarget.files?.[0];e.currentTarget.value="";
    if(!file||busy)return;
    void action(async()=>{
      const text=await readJsonFile(file,restore?BACKUP_BYTES:MANIFEST_BYTES);
      if(restore){if(!window.confirm("Replace the entire local library with this backup?"))return;await store.restoreBackup(text);go({page:"library"});setStatus("Backup restored");}
      else{const a=await store.importManifest(text);setStatus("Adventure imported");go({page:"detail",id:a.id});}
    });
  }
  async function download(){const text=await store.exportBackup();const url=URL.createObjectURL(new Blob([text],{type:"application/json"}));const anchor=document.createElement("a");anchor.href=url;anchor.download="session-companion-backup.json";document.body.append(anchor);anchor.click();anchor.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);setStatus("Backup exported");}
  const item=route.page==="detail"?items.find(a=>a.id===route.id):undefined;
  return <main>
    <h1>Session Companion</h1>
    <nav aria-label="Main"><a href="#/library" aria-current={route.page!=="settings"?"page":undefined}>Library</a>{" · "}<a href="#/settings" aria-current={route.page==="settings"?"page":undefined}>Settings</a></nav>
    <p>Foundation — local only. {offlineReady?"Offline assets ready.":"Offline assets not confirmed; first launch requires a connection."}</p>
    <p>Browser storage can be cleared or evicted. Export backups regularly.</p>
    {error&&<p role="alert">{error}</p>}{status&&<p role="status">{status}</p>}
    {loading?<p aria-busy="true">Loading library…</p>:route.page==="settings"?<section><h2>Settings and backup</h2><button disabled={busy} onClick={()=>void action(download)}>Export backup</button><label>Restore backup <input type="file" accept=".json,application/json" disabled={busy} onChange={e=>importFile(e,true)}/></label></section>:route.page==="detail"?<section><a href="#/library">Back to Library</a>{item?<><h2>{item.title}</h2><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{item.summary}</p><button disabled={busy} onClick={()=>{if(window.confirm("Delete this adventure?"))void action(async()=>{await store.remove(item.id,item);go({page:"library"});setStatus("Adventure deleted");});}}>Delete adventure</button></>:<p role="status">Adventure not found.</p>}</section>:<section><h2>Library</h2><label>Import adventure <input type="file" accept=".json,application/json" disabled={busy} onChange={e=>importFile(e,false)}/></label>{items.length===0?<p>No adventures yet.</p>:<ul>{items.map(a=><li key={a.id}><a href={"#/library/"+a.id}>{a.title}</a></li>)}</ul>}</section>}
  </main>;
}
