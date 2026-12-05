import { useEffect, useRef, useState } from "react";
import { CHARACTER_LIMITS, characterKey, type CharacterRecord, type CharacterSource, type CharacterStore, type CharacterSummary, type CharacterScope, type FoundryOptions } from "../domain/character/contracts";
import { PackageError, validId } from "../domain/adventure/contracts";
import type { CharacterRoute } from "../app/character-router";
import { TextInput, Button, ChoiceField, ConfirmDialog, Field, FileInput, Status, EmptyState, requestDownload } from "../ui";
import { errorText } from "../ui/presentation";
import { CharacterArchiveSummary, CharacterList } from "../ui/character/CharacterLibraryPrimitives";
import { SheetPanel } from "../ui/character/SheetPrimitives";
import {nativeBytes} from "../domain/character/importer";

export interface CharacterLibraryProps {store:CharacterStore;onNavigate:(r:CharacterRoute)=>void;onActivity:(busy:boolean)=>void}
const keyOf=(item:{id:string;revision:string})=>({id:item.id,revision:item.revision});
const diagnosticText=(e:unknown)=>e instanceof PackageError?e.diagnostic.code+" · "+e.diagnostic.path+(e.diagnostic.line===undefined?"":":"+e.diagnostic.line)+" — "+e.diagnostic.message:errorText(e);
type Selection={record:CharacterRecord;sessions:CharacterScope[]};
export function CharacterLibrary({store,onNavigate,onActivity}:CharacterLibraryProps){
 const [items,setItems]=useState<CharacterSummary[]|null>(null);
 const [selected,setSelected]=useState<Selection|null>(null);
 const [query,setQuery]=useState("");
 const [mode,setMode]=useState<"native"|"foundry">("native");
 const [importOpen,setImportOpen]=useState<boolean|null>(null);
 const showImport=importOpen??items?.length===0;
 const [downloadCooling,setDownloadCooling]=useState(false);
 const cooldownTimer=useRef<number|null>(null),detailAnchor=useRef<HTMLDivElement>(null);
 const [foundryId,setFoundryId]=useState("");
 const [revision,setRevision]=useState("r1");
 const [error,setError]=useState<string|null>(null);
 const [notice,setNotice]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [retry,setRetry]=useState(0);
 const [confirmation,setConfirmation]=useState<{kind:"delete";record:CharacterRecord}|{kind:"restore";file:File}|null>(null);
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
 const foundryReady=validId(foundryId)&&validId(revision);
 const ready=!loading&&items!==null;
 function importFile(file:File){
  if(!ready||active.current)return;
  void operate(async()=>{
   if(file.size===0||file.size>CHARACTER_LIMITS.file)throw Error("Character file is empty or exceeds the size limit.");
   if(mode==="foundry"&&!foundryReady)throw Error("Enter valid archive and revision IDs.");
   const options:FoundryOptions|undefined=mode==="foundry"?{id:foundryId,revision,rules:"2024"}:undefined;
   const result=await store.importCharacter(file,options);
   setNotice(result.status==="imported"?"Character imported.":"Identical character revision already exists.");
   const rows=await refresh();
   const row=rows.find(item=>characterKey(item)===characterKey(result.record.source));
   if(row)await select(row);
   setImportOpen(false);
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
    await store.remove(keyOf(target.record.source),target.record.digest);setNotice("Character revision deleted.");await refresh();
   }else{
    if(target.file.size===0||target.file.size>CHARACTER_LIMITS.backup)throw Error("Backup is empty or exceeds the size limit.");
    await store.restoreBackup(target.file);setNotice("Character backup restored.");await refresh();
   }
  });
 }
 return <div className="sc-c-shell" aria-busy={busy||loading}>
  <div className="sc-c-heading"><h1>Characters</h1><div className="sc-actions"><Button icon="upload" variant="primary" disabled={busy} aria-expanded={showImport} onClick={()=>setImportOpen(true)}>Import character</Button><Button icon="download" disabled={busy||!ready||downloadCooling} onClick={()=>download("backup")}>Backup</Button></div></div>
  {notice&&<Status tone={notice.startsWith("Download requested")?"info":"success"}>{notice}</Status>}
  {error&&<Status tone="error"><p>{error}</p><Button disabled={busy} onClick={()=>setRetry(v=>v+1)}>Reload library</Button></Status>}
  <div className="sc-c-library-layout" data-selected={!!selected}>
   <div className="sc-c-stack">
    {showImport&&<SheetPanel title="Import character">
     <div className="sc-actions"><Button disabled={busy} onClick={()=>setImportOpen(false)}>Close import</Button></div>
     <ChoiceField label="Import format" value={mode} disabled={busy} options={[{value:"native",label:"Native JSON"},{value:"foundry",label:"Foundry actor JSON"}]} onChange={value=>setMode(value==="foundry"?"foundry":"native")}/>
     {mode==="foundry"&&<>
      <p className="sc-meta">Reference: Foundry 14.371 · dnd5e 6.1.2 · D&D 2024. Unsupported fields are reported.</p>
      <div className="sc-c-import-options">
       <Field label="Archive ID"><TextInput value={foundryId} maxLength={128} autoComplete="off" spellCheck={false} disabled={busy} onChange={e=>setFoundryId(e.currentTarget.value)} aria-invalid={!!foundryId&&!validId(foundryId)}/></Field>
       <Field label="Revision ID"><TextInput value={revision} maxLength={128} autoComplete="off" spellCheck={false} disabled={busy} onChange={e=>setRevision(e.currentTarget.value)} aria-invalid={!validId(revision)}/></Field>
      </div>
     </>}
     <FileInput label="Character JSON" accept=".json,application/json" description={!ready?"Opening character library. Wait until the file picker is enabled.":mode==="foundry"&&!foundryReady?"Enter valid archive and revision IDs to enable the file picker.":"Maximum 2 MiB. Original source retained locally."} disabled={busy||!ready||mode==="foundry"&&!foundryReady} onFile={importFile}/>
    </SheetPanel>}
    {items?<CharacterList items={items} query={query} onQuery={setQuery} selected={selected?characterKey(selected.record.source):null} onSelect={item=>void select(item)} disabled={busy}/>:loading?<Status>Loading characters…</Status>:null}
   </div>
   <div className="sc-c-stack" ref={detailAnchor}>
    {selected?<CharacterArchiveSummary record={selected.record} sessions={selected.sessions} disabled={busy} downloadDisabled={downloadCooling}
     onOpen={()=>onNavigate({page:"character-sheet",id:selected.record.source.id,revision:selected.record.source.revision})}
     onSession={scope=>onNavigate({page:"character-sheet",...scope})}
     onExport={()=>download("native",selected.record)} onOriginal={()=>download("original",selected.record)}
     onDelete={()=>setConfirmation({kind:"delete",record:selected.record})} onCorrect={importCorrection}/>:<EmptyState title="Select a character"/>}
    <SheetPanel title="Restore character backup"><FileInput label="Character backup JSON" accept=".json,application/json" disabled={busy||!ready} onFile={file=>{if(ready&&!active.current)setConfirmation({kind:"restore",file});}}/></SheetPanel>
   </div>
  </div>
  {confirmation&&<ConfirmDialog title={confirmation.kind==="delete"?"Delete character revision?":"Restore character backup?"}
    confirmLabel={confirmation.kind==="delete"?"Delete revision":"Restore backup"} pending={busy} onCancel={()=>setConfirmation(null)} onConfirm={confirm}>
    {confirmation.kind==="delete"?<><p>{confirmation.record.source.name} · {confirmation.record.source.revision}</p><p>This removes the revision and its associated session data from this browser if permitted. Keep a backup before deleting.</p></>:<p>Restore the character archive and session state from this backup. Existing character data may be replaced. Export a backup first.</p>}
  </ConfirmDialog>}
 </div>;
}
