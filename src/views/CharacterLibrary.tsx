import { useEffect, useRef, useState } from "react";
import { CHARACTER_LIMITS, characterKey, type CharacterRecord, type CharacterSource, type CharacterStore, type CharacterSummary, type CharacterScope, type FoundryOptions } from "../domain/character/contracts";
import { PackageError, validId } from "../domain/adventure/contracts";
import type { CharacterRoute } from "../app/character-router";
import { TextInput, Button, IconButton, ChoiceField, ConfirmDialog, Field, FileInput, Status, requestDownload } from "../ui";
import { errorText } from "../ui/presentation";
import { CharacterArchiveSummary, CharacterList } from "../ui/character/CharacterLibraryPrimitives";
import {characterRevisionLabel} from "../ui/character/revision-label";
import { SheetPanel } from "../ui/character/SheetPrimitives";
import {nativeBytes,parseCharacterJson} from "../domain/character/importer";
import {digestBytes} from "../domain/adventure/zip";
import {embedSelectedArtwork} from "../domain/character/import-artwork";
import {useMasterRepository} from "../app/master-storage";

export interface CharacterLibraryProps {store:CharacterStore;onNavigate:(r:CharacterRoute)=>void;onActivity:(busy:boolean)=>void}
const keyOf=(item:{id:string;revision:string})=>({id:item.id,revision:item.revision});
const diagnosticText=(e:unknown)=>e instanceof PackageError?e.diagnostic.code+" · "+e.diagnostic.path+(e.diagnostic.line===undefined?"":":"+e.diagnostic.line)+" — "+e.diagnostic.message:errorText(e);
type Selection={record:CharacterRecord;sessions:CharacterScope[]};
export function CharacterLibrary({store,onNavigate,onActivity}:CharacterLibraryProps){
 const repository=useMasterRepository();
 const [items,setItems]=useState<CharacterSummary[]|null>(null);
 const [selected,setSelected]=useState<Selection|null>(null);
 const [query,setQuery]=useState("");
 const [mode,setMode]=useState<"auto"|"native"|"foundry">("auto");
 const [importOpen,setImportOpen]=useState<boolean|null>(null);
 const showImport=importOpen===true;
 const importInput=useRef<HTMLInputElement>(null),artInput=useRef<HTMLInputElement>(null);
 const [downloadCooling,setDownloadCooling]=useState(false);
 const cooldownTimer=useRef<number|null>(null),detailAnchor=useRef<HTMLDivElement>(null);
 const [foundryId,setFoundryId]=useState("");
 const [revision,setRevision]=useState("");
 const [error,setError]=useState<string|null>(null);
 const [notice,setNotice]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [retry,setRetry]=useState(0);
 const [confirmation,setConfirmation]=useState<{kind:"delete";record:CharacterRecord}|{kind:"restore";file:File}|null>(null);
 const [forceDelete,setForceDelete]=useState(false);
 const active=useRef(false),generation=useRef(0),lastDownload=useRef(-Infinity);
 const selectionToken=useRef(0);
 useEffect(()=>{
  let live=true;const token=++generation.current;
  setError(null);setLoading(true);setSelected(null);
  void store.list().then(rows=>{if(live&&generation.current===token)setItems(rows);}).catch(e=>{if(live){setError(diagnosticText(e));setItems(null);}}).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;generation.current++;selectionToken.current++;};
 },[store,retry]);
 useEffect(()=>onActivity(busy),[busy,onActivity]);
 useEffect(()=>()=>{if(cooldownTimer.current!==null)window.clearTimeout(cooldownTimer.current);},[]);
 useEffect(()=>{if(selected&&window.matchMedia("(max-width: 900px)").matches)detailAnchor.current?.scrollIntoView({block:"start"});},[selected]);
 async function select(item:CharacterSummary){
  const token=++selectionToken.current;setError(null);setSelected(null);
  try{
   const record=await store.get(keyOf(item)),sessions=await store.listSessions(keyOf(item));
   const exact=await store.get(keyOf(item));
   if(token!==selectionToken.current)return;
   if(!record||record.digest!==item.digest||exact?.digest!==record.digest)throw Error("Character revision changed. Reload the library.");
   setSelected({record,sessions});
  }catch(e){if(token===selectionToken.current)setError(diagnosticText(e));}
 }
 async function refresh(){
  selectionToken.current++;setSelected(null);const rows=await store.list();setItems(rows);return rows;
 }
 async function operate(operation:()=>Promise<void>){
  if(active.current)return;active.current=true;setBusy(true);setError(null);setNotice(null);
  const token=generation.current;
  try{await operation();}catch(e){if(generation.current===token)setError(diagnosticText(e));}
  finally{active.current=false;if(generation.current===token){setBusy(false);setConfirmation(null);}}
 }
 const foundryReady=(!foundryId||validId(foundryId))&&(!revision||validId(revision));
 const ready=!loading&&items!==null;
 function importFile(file:File,importMode:typeof mode=mode){
  if(!ready||active.current)return;
  void operate(async()=>{
   if(file.size===0||file.size>CHARACTER_LIMITS.file)throw Error("Character file is empty or exceeds the size limit.");
   if(importMode==="foundry"&&!foundryReady)throw Error("Enter valid archive and revision IDs.");
   let options:FoundryOptions|undefined;
   if(importMode!=="native"){
    const bytes=new Uint8Array(await file.arrayBuffer()),parsed=parseCharacterJson(bytes);
    const actor=parsed&&typeof parsed==="object"&&!Array.isArray(parsed)?parsed as Record<string,unknown>:null;
    if(actor?.format!=="session-companion-character"){
     const digest=await digestBytes(bytes),actorId=actor?._id;
     const identity=typeof actorId==="string"&&/^[A-Za-z0-9]{16}$/.test(actorId)?"foundry-"+await digestBytes(new TextEncoder().encode("foundry:Actor:"+actorId)):digest;
     const automatic=importMode!=="foundry"||!foundryId&&!revision;
     const existing=automatic?(await store.list()).filter(row=>row.origin==="foundry"&&row.digest===digest):[];
     const canonical=existing.find(row=>row.id===identity&&row.revision===digest)??(existing.length===1?existing[0]:undefined);
     if(existing.length&&!canonical)throw Error("This file matches multiple archived revisions. Choose the archive in Import options.");
     if(canonical){const exact=await store.get(keyOf(canonical));if(!exact||exact.digest!==digest)throw Error("Character revision changed. Reload the library.");const rows=await refresh();const row=rows.find(item=>characterKey(item)===characterKey(canonical)&&item.digest===digest);if(!row)throw Error("Character revision changed. Reload the library.");await select(row);setNotice("Identical character revision already exists.");setImportOpen(false);return;}
     options={id:importMode==="foundry"&&foundryId?foundryId:identity,revision:importMode==="foundry"&&revision?revision:digest,rules:"2024"};
    }
   }
   const result=await store.importCharacter(file,options);
   setNotice(result.status==="imported"?"Character imported.":"Identical character revision already exists.");
   const rows=await refresh();
   const row=rows.find(item=>characterKey(item)===characterKey(result.record.source));
   if(row)await select(row);
   setImportOpen(false);
  });
 }
 function importArtwork(files:File[]){
  const before=selected?.record;if(!before||before.origin!=="foundry"||!files.length)return;
  void operate(async()=>{
   const exact=await store.get(keyOf(before.source));if(!exact||exact.digest!==before.digest)throw Error("Original revision changed. Reload the library.");
   const result=await embedSelectedArtwork(before.original,files),digest=await digestBytes(new Uint8Array(await result.blob.arrayBuffer()));
   const imported=await store.importCharacter(result.blob,{id:before.source.id,revision:digest,rules:"2024"});
   setNotice("Artwork revision imported: "+result.matched+" images"+(result.omitted?", "+result.omitted+" omitted by format or size limits":"")+". Original and existing sessions retained.");
   const rows=await refresh(),row=rows.find(item=>characterKey(item)===characterKey(imported.record.source));if(row)await select(row);
  });
 }
 function importCorrection(source:CharacterSource){
  void operate(async()=>{
   const before=selected?.record;if(!before||source.id!==before.source.id||source.revision===before.source.revision)throw Error("Choose a new revision for this archive.");
   const exact=await store.get(keyOf(before.source));if(!exact||exact.digest!==before.digest)throw Error("Original revision changed. Reload the library.");
   if(await store.get(keyOf(source)))throw Error("Revision already exists. Choose a new revision ID.");
   const result=await store.importCharacter(new Blob([Uint8Array.from(nativeBytes(source))],{type:"application/json"}));
   setNotice("Corrected native revision imported. Original retained.");
   const rows=await refresh();const row=rows.find(item=>characterKey(item)===characterKey(result.record.source));if(row)await select(row);
  });
 }
 function download(kind:"native"|"original"|"backup",record?:CharacterRecord){
  if(performance.now()-lastDownload.current<1100)return;
  void operate(async()=>{
   const bytes=kind==="backup"?await store.exportBackup():record?kind==="original"?await store.exportOriginal(keyOf(record.source)):await store.exportCharacter(keyOf(record.source)):null;
   if(!bytes)throw Error("No character selected.");
   const filename=kind==="backup"?"session-companion-characters-backup.json":record!.source.id+"-"+record!.source.revision+(kind==="original"?".original":"")+".json";
   const copy=Uint8Array.from(bytes);
   requestDownload(new Blob([copy],{type:"application/json"}),filename);
   lastDownload.current=performance.now();setDownloadCooling(true);if(cooldownTimer.current!==null)window.clearTimeout(cooldownTimer.current);cooldownTimer.current=window.setTimeout(()=>{setDownloadCooling(false);cooldownTimer.current=null;},1100);setNotice("Download requested. Check your browser’s downloads.");
  });
 }
 function confirm(){
  const target=confirmation;if(!target)return;
  void operate(async()=>{
   if(target.kind==="delete"){
    if(repository){const {stopBrowserHost}=await import("../data/browser-host");await stopBrowserHost();}
    if(forceDelete&&store.forceRemove){const result=await store.forceRemove(keyOf(target.record.source),target.record.digest);setNotice(`Character permanently deleted. Removed from ${result.liveSessions} live sessions, ${result.parties} saved parties and ${result.initiativeEntries} initiative entries.`);}
    else{await store.remove(keyOf(target.record.source),target.record.digest);setNotice("Character revision deleted.");}await refresh();
   }else{
    if(target.file.size===0||target.file.size>CHARACTER_LIMITS.backup)throw Error("Backup is empty or exceeds the size limit.");
    if(repository){const {stopBrowserHost}=await import("../data/browser-host");await stopBrowserHost();}
    await store.restoreBackup(target.file);setNotice("Character backup restored.");await refresh();
   }
  });
 }
 return <div className="sc-c-shell sc-v18-characters" aria-busy={busy||loading}>
  <div className="sc-c-heading"><h1>Characters</h1><div className="sc-actions"><input ref={importInput} className="sc-visually-hidden" type="file" aria-label="Character JSON" accept=".json,application/json" disabled={busy||!ready} tabIndex={-1} onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value="";if(file)importFile(file,"auto")}}/><Button aria-label="Import character" icon="upload" disabled={busy||!ready} onClick={()=>importInput.current?.click()}>Import</Button><IconButton label="Import options" icon="settings" disabled={busy} aria-expanded={showImport} onClick={()=>setImportOpen(v=>!v)}/></div></div>
  {notice&&<span className="sc-visually-hidden" role="status">{notice}</span>}
  {error&&<Status tone="error"><p>{error}</p><Button disabled={busy} onClick={()=>setRetry(v=>v+1)}>Reload library</Button></Status>}
  <div className="sc-c-library-layout" data-selected={!!selected}>
   <div className="sc-c-stack">
    {showImport&&<SheetPanel title="Import character" action={<IconButton label="Close import" icon="close" disabled={busy} onClick={()=>setImportOpen(false)}/>}>
     <details><summary>Import options</summary><ChoiceField label="Import format" value={mode} disabled={busy} options={[{value:"auto",label:"Automatic"},{value:"native",label:"Native JSON"},{value:"foundry",label:"Foundry actor JSON"}]} onChange={value=>setMode(value==="foundry"?"foundry":value==="native"?"native":"auto")}/>
     {mode==="foundry"&&<>

      <div className="sc-c-import-options">
       <Field label="Archive ID"><TextInput value={foundryId} maxLength={128} autoComplete="off" spellCheck={false} disabled={busy} onChange={e=>setFoundryId(e.currentTarget.value)} placeholder="Automatic" aria-invalid={!!foundryId&&!validId(foundryId)}/></Field>
       <Field label="Revision ID"><TextInput value={revision} maxLength={128} autoComplete="off" spellCheck={false} disabled={busy} onChange={e=>setRevision(e.currentTarget.value)} placeholder="Automatic" aria-invalid={!!revision&&!validId(revision)}/></Field>
      </div>
     </>}</details>
     <FileInput label="Character JSON" accept=".json,application/json" disabled={busy||!ready||mode==="foundry"&&!foundryReady} onFile={file=>importFile(file)}/>
    </SheetPanel>}
    {items?<CharacterList store={store} items={items} query={query} onQuery={setQuery} selected={selected?characterKey(selected.record.source):null} onSelect={item=>void select(item)} disabled={busy}/>:loading?<Status>Loading characters…</Status>:null}
   </div>
   <div className="sc-c-stack" ref={detailAnchor}>
    {selected?<CharacterArchiveSummary record={selected.record} sessions={selected.sessions} disabled={busy} downloadDisabled={downloadCooling}
     onOpen={()=>onNavigate({page:"character-sheet",id:selected.record.source.id,revision:selected.record.source.revision})}
     onSession={scope=>onNavigate({page:"character-sheet",...scope})}
     onExport={()=>download("native",selected.record)} onOriginal={()=>download("original",selected.record)}
     onDelete={()=>{setForceDelete(false);setConfirmation({kind:"delete",record:selected.record})}} onCorrect={importCorrection}/>:null}
    {selected?.record.origin==="foundry"&&<SheetPanel title="Artwork"><p className="sc-meta">Select the original raster images referenced by the Foundry actor. Creates a new revision with embedded artwork; existing sessions remain on their original revision.</p><input ref={artInput} type="file" multiple accept=".png,.jpg,.jpeg,.webp" className="sc-visually-hidden" aria-label="Foundry artwork files" disabled={busy} onChange={e=>{const files=Array.from(e.currentTarget.files??[]);e.currentTarget.value="";if(files.length)importArtwork(files);}}/><Button icon="upload" disabled={busy} onClick={()=>artInput.current?.click()}>Import artwork into new revision</Button></SheetPanel>}

   </div>
  </div>
  {confirmation&&<ConfirmDialog title={confirmation.kind==="delete"?"Delete character revision?":"Restore character backup?"}
    confirmLabel={confirmation.kind==="delete"?(forceDelete?"Force delete":"Delete revision"):"Restore backup"} pending={busy} onCancel={()=>setConfirmation(null)} onConfirm={confirm}>
    {confirmation.kind==="delete"?<><p>{confirmation.record.source.name} · {characterRevisionLabel(confirmation.record.source.revision)}</p><p>This permanently deletes the archive revision and its saved character states if no saved live session references it. To remove a member without deleting their character, use Party in Library or Table in Live Session. Keep a backup before deleting.</p>{store.forceRemove&&<><label><input type="checkbox" checked={forceDelete} disabled={busy} onChange={event=>setForceDelete(event.currentTarget.checked)}/> Force delete, including saved session references</label>{forceDelete&&<p>This permanently removes this exact character revision, all its saved character states, its slots in active and historical live sessions, and matching saved party and initiative entries. Other characters and adventures are kept. This cannot be undone through the app.</p>}</>}</>:<p>Restore the character archive and session state from this backup. Existing character data may be replaced. Export a backup first.</p>}
    {repository&&<p>The Master in this tab will stop before the archive changes. Connected devices may need to reconnect. Your saved live sessions are not ended.</p>}
  </ConfirmDialog>}
 </div>;
}
