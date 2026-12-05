import { useEffect, useRef, useState } from "react";
import type { Adventure, NativeStore, RevisionSummary } from "../../domain/adventure/contracts";
import { validatePackageBytes } from "../../domain/adventure/package";
import type { CharacterStore, CharacterSummary } from "../../domain/character/contracts";
import { initialCharacterSession } from "../../domain/character/session";
import { playerSheet } from "../../domain/character/player";
import { LIVE_LIMITS,type LiveSeed,type LiveService,type OwnerSnapshot } from "../../domain/live/contracts";
import { TextInput, Button,ChoiceField,ConfirmDialog,Field,FileInput,Status } from "../../ui";
import { LivePanel } from "../../ui/live/LivePrimitives";
import { openNativeLibrary } from "../../data/native-library";
import { openCharacterStore } from "../../data/character-store";
import type {DirectoryRepository} from "../../data/directory-repository";
import {hostDirectory,type LanHostService} from "../../data/lan-service";
import {createBrowserSessionFromRevision} from "../../data/browser-host";

export async function exactLocalPackage(identity:LiveSeed["adventure"],repository?:DirectoryRepository):Promise<{bytes:Uint8Array;adventure:Adventure}>{
 const store=await openNativeLibrary(repository);
 try{
  const bytes=await store.exportPackage({id:identity.id,revision:identity.revision});
  const result=await validatePackageBytes(bytes);
  if(result.digest!==identity.digest||bytes.length!==identity.bytes||result.adventure.manifest.id!==identity.id||result.adventure.manifest.revision!==identity.revision)throw Error("Local package does not match the authorized revision.");
  return {bytes,adventure:result.adventure};
 }finally{store.close();}
}
export async function exactSessionPackage(service:LiveService,snapshot:OwnerSnapshot){if(service.transport!=="lan"||!snapshot.packageReady)return exactLocalPackage(snapshot.adventure,hostDirectory(service));const bytes=await service.downloadPackage(snapshot.id,snapshot.adventure),pkg=await validatePackageBytes(bytes);if(pkg.digest!==snapshot.adventure.digest||pkg.bytes.length!==snapshot.adventure.bytes)throw Error("Session package differs");return {bytes,adventure:pkg.adventure}}
const key=(r:{id:string;revision:string})=>JSON.stringify([r.id,r.revision]);
type LocalCatalog={adventures:RevisionSummary[];characters:CharacterSummary[]};
export function CreateLiveSession({service,onCreated,onActivity}:{service:LiveService;onCreated:(snapshot:OwnerSnapshot)=>void;onActivity?:(busy:boolean)=>void}){
 const [catalog,setCatalog]=useState<LocalCatalog|null>(null),[selection,setSelection]=useState(""),[characters,setCharacters]=useState<string[]>([]),[title,setTitle]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[confirmation,setConfirmation]=useState(false);
 const active=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{onActivity?.(busy);return()=>onActivity?.(false);},[busy,onActivity]);
 useEffect(()=>{
  let alive=true;let library:NativeStore|undefined,archive:CharacterStore|undefined;
  void (async()=>{try{const repository=hostDirectory(service);library=await openNativeLibrary(repository);archive=await openCharacterStore(repository);const result={adventures:await library.list(),characters:await archive.list()};if(alive){setCatalog(result);if(service.transport==="lan"&&result.adventures.length===1)setSelection(key(result.adventures[0]!));}}catch{if(alive)setError("Local archive unavailable.");}finally{library?.close();archive?.close();}})();
  return()=>{alive=false;};
 },[service]);
 const adventure=catalog?.adventures.find(item=>key(item)===selection);
 async function create(){
  if(!adventure||active.current)return;
  active.current=true;setBusy(true);setError(null);
  let archive:CharacterStore|undefined;
  try{
   const identity={id:adventure.id,revision:adventure.revision,digest:adventure.digest,bytes:adventure.bytes};
   if(service.transport==="lan"){
    const selected=characters.map(value=>{const found=catalog!.characters.find(c=>key(c)===value);if(!found)throw Error("Character revision unavailable.");return found});
    const created=await createBrowserSessionFromRevision(service as LanHostService,{adventure,characters:selected,title});if(mounted.current)onCreated(created);return;
   }
   const repository=hostDirectory(service),{bytes}=await exactLocalPackage(identity,repository);
   archive=await openCharacterStore(repository);
   const sheets=[];
   for(const selected of characters){
    const summary=catalog!.characters.find(c=>key(c)===selected);
    if(!summary)throw Error("Character revision unavailable.");
    const record=await archive.get({id:summary.id,revision:summary.revision});
    if(!record||record.digest!==summary.digest)throw Error("Character revision changed. Reload archive.");
    const state=initialCharacterSession(record,{id:summary.id,revision:summary.revision,sessionId:"live-seed"});
    sheets.push(playerSheet(record,state));
   }
   const seed:LiveSeed={title:title.trim()||adventure.title,adventure:identity,characters:sheets};
   const created=await service.create(seed);
   // Legacy diagnostic transport only: its existing two-stage upload remains explicit.
   try{await service.uploadPackage(created.id,bytes);}catch{/* Director shows actual package-ready state and retry. */}
   if(mounted.current)onCreated(created);
  }catch(e){setError(e instanceof Error&&e.message==="Character revision changed. Reload archive."?e.message:"Unable to create the shared session. Refresh the session list before trying again.");}
  finally{archive?.close();active.current=false;setBusy(false);setConfirmation(false);}
 }
 return <LivePanel title="Create live session">
  {error&&<Status tone="error">{error}</Status>}
  {!catalog&&!error?<Status>Loading local archive…</Status>:catalog&&<div className="sc-d-form">
   <Field label="Session title"><TextInput value={title} maxLength={256} disabled={busy} onChange={e=>setTitle(e.currentTarget.value)}/></Field>
   <ChoiceField label="Adventure revision" value={selection} disabled={busy} options={[{value:"",label:"Select a local revision"},...catalog.adventures.map(item=>({value:key(item),label:item.title+" · "+item.revision}))]} onChange={setSelection}/>
   {adventure&&<p className="sc-meta">{(adventure.bytes/1048576).toFixed(2)} MiB · exact revision {adventure.revision}</p>}
   <h3>Character revisions ({characters.length}/{LIVE_LIMITS.characters})</h3>
   {!catalog.characters.length?<p className="sc-meta">No local characters.</p>:<div className="sc-d-character-picker">{catalog.characters.map(c=><Button key={key(c)} aria-pressed={characters.includes(key(c))} disabled={busy||!characters.includes(key(c))&&characters.length>=LIVE_LIMITS.characters} onClick={()=>setCharacters(old=>old.includes(key(c))?old.filter(x=>x!==key(c)):[...old,key(c)])}>{c.name} · {c.revision}</Button>)}</div>}
   <p className="sc-meta">Limits: {LIVE_LIMITS.packageBytes/1048576} MiB package · {LIVE_LIMITS.characters} shared characters · {LIVE_LIMITS.sessionHours} h session lifetime.</p>
   <p className="sc-d-private-warning">The selected adventure includes private DM content for approved Reader devices. Only filtered character sheets are shared. Original actor files, private notes and local archive records stay local.</p>
   <Button variant="primary" icon="upload" disabled={busy||(!title.trim()&&service.transport!=="lan")||!adventure} onClick={()=>service.transport==="lan"?void create():setConfirmation(true)}>{service.transport==="lan"?"Start session":"Create and upload"}</Button>
  </div>}
  {confirmation&&<ConfirmDialog title="Create shared session?" confirmLabel="Create and upload" pending={busy} onCancel={()=>setConfirmation(false)} onConfirm={()=>void create()}><p>{adventure?.title} · {adventure?.revision}</p><p>{characters.length} filtered character sheet(s). Uploads the exact selected adventure, including its private Reader content, to the configured service.</p></ConfirmDialog>}
 </LivePanel>;
}

export function RestoreLiveSession({service,onCreated,onActivity}:{service:LiveService;onCreated:(snapshot:OwnerSnapshot)=>void;onActivity?:(busy:boolean)=>void}){
 const [backup,setBackup]=useState<File|null>(null),[pkg,setPkg]=useState<File|null>(null),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState(false),[error,setError]=useState(false);
 const active=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{onActivity?.(busy);return()=>onActivity?.(false);},[busy,onActivity]);
 async function restore(){
  if(!backup||!pkg||active.current)return;active.current=true;setBusy(true);setError(false);
  try{
   if(backup.size>LIVE_LIMITS.backupBytes||pkg.size>LIVE_LIMITS.packageBytes||!backup.size||!pkg.size)throw Error("File size");
   const bytes=new Uint8Array(await pkg.arrayBuffer());
   await validatePackageBytes(bytes);
   const result=await service.restoreBackup(new Uint8Array(await backup.arrayBuffer()),bytes);
   if(mounted.current)onCreated(result);
  }catch{setError(true);}
  finally{active.current=false;setBusy(false);setConfirm(false);}
 }
 return <LivePanel title="Restore shared session">
  <FileInput label="Live backup" disabled={busy} onFile={setBackup}/>{backup&&<p className="sc-meta">Backup selected</p>}
  <FileInput label="Exact adventure package" accept=".scadventure,application/zip" disabled={busy} onFile={setPkg}/>{pkg&&<p className="sc-meta">Package selected</p>}
  {error&&<Status tone="error">Restore could not be confirmed. Refresh your session list before retrying, then verify the exact package.</Status>}
  <Button disabled={busy||!backup||!pkg} onClick={()=>setConfirm(true)}>Restore as new session</Button>
  {confirm&&<ConfirmDialog title="Restore as new session?" confirmLabel="Restore new session" pending={busy} onCancel={()=>setConfirm(false)} onConfirm={()=>void restore()}><p>Creates a new shared identity. Old invitations and participants do not regain access.</p></ConfirmDialog>}
 </LivePanel>;
}
