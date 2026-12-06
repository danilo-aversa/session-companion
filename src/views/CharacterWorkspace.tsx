import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { characterKey, characterScopeKey, type CharacterAction, type CharacterRecord, type CharacterScope, type CharacterSession, type CharacterSource, type CharacterStore, type RestPreview } from "../domain/character/contracts";
import { deriveCharacter } from "../domain/character/rules";
import {LongRestMaximum} from "../ui/character/LongRestMaximum";
import {ShortRestFields,emptyShortRestDraft,shortRestSelection} from "../ui/character/ShortRestFields";
import type {ShortRestSelection} from "../domain/character/short-rest";
import { previewRest } from "../domain/character/session";
import {makeSessionTransfer,parseSessionTransfer,SESSION_TRANSFER_BYTES,type CharacterSessionTransfer} from "../domain/character/session-transfer";
import { nativeBytes,characterViewSource } from "../domain/character/importer";
import { type CharacterRoute } from "../app/character-router";
import { Button, ChoiceField, DraftingField, IconButton, Status, ConfirmDialog, Field, requestDownload, type Theme } from "../ui";
import {useDMNavigationLock,useDMFrameMounted} from "../app/dm-navigation";
import { errorText } from "../ui/presentation";
import { CharacterLibrary } from "./CharacterLibrary";
import {uiPhaseStart,uiPhaseEnd} from "../ui/performance-phases";
import { CharacterSheet } from "../ui/character/CharacterSheet";
import { OverrideEditor } from "../ui/character/OverrideEditor";
import { type SheetSection } from "../ui/character/SheetPrimitives";
import "../ui/styles.css";
import "../ui/reader.css";
import "../ui/character/character.css";

export interface CharacterWorkspaceProps {store:CharacterStore|null;storageError:string|null;route:CharacterRoute;onNavigate:(r:CharacterRoute)=>void;onBack:()=>void;theme:Theme;offlineReady:boolean}
type SheetRoute=Extract<CharacterRoute,{page:"character-sheet"}>;
type Loaded={record:CharacterRecord;session:CharacterSession|null;sessions:CharacterScope[]};
function SessionEntry({sessions,onOpen,disabled}:{sessions:CharacterScope[];onOpen:(sessionId:string)=>void;disabled:boolean}){
 const [id,setId]=useState(sessions.length===1?sessions[0]!.sessionId:"");
 const selected=sessions.some(s=>s.sessionId===id);
 return <div className="sc-c-session-entry">
  {sessions.length>0&&<ChoiceField label="Saved character" value={selected?id:""} options={[{value:"",label:"Choose saved character"},...sessions.map((scope,index)=>({value:scope.sessionId,label:"Saved character "+(index+1)}))]} disabled={disabled} onChange={setId}/>}
  {selected?<IconButton label="Resume saved character" icon="play" variant="primary" disabled={disabled} onClick={()=>onOpen(id)}/>:null}
  <Button icon="plus" disabled={disabled} onClick={()=>onOpen(crypto.randomUUID())}>New play copy</Button>
 </div>;
}

function SheetWorkspace({store,route,onNavigate,onActivity}:{store:CharacterStore;route:SheetRoute;onNavigate:(r:CharacterRoute)=>void;onActivity:(busy:boolean)=>void}){
 const {id,revision,sessionId}=route;
 const key={id,revision};
 const scope=sessionId?{...key,sessionId}:null;
 const [loaded,setLoaded]=useState<Loaded|null>(null);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState<string|null>(null);
 const [notice,setNotice]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 const [retry,setRetry]=useState(0);
 const [section,setSection]=useState<SheetSection>("overview");
 const [override,setOverride]=useState(false);
 const [rest,setRest]=useState<{kind:"short"|"long";preview:RestPreview|null;version:number}|null>(null),[restDraft,setRestDraft]=useState(emptyShortRestDraft),[restoreMaximum,setRestoreMaximum]=useState(false);
 const [transfer,setTransfer]=useState<{data:CharacterSessionTransfer;target:CharacterScope;expectedVersion:number|null;replace:boolean}|null>(null);
 const [transferOpen,setTransferOpen]=useState(false);
 const live=useRef(0),active=useRef(false),current=useRef<Loaded|null>(null);
 const heading=useRef<HTMLHeadingElement>(null),sectionAnchor=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  let disposed=false;const token=++live.current;
  setLoaded(null);current.current=null;setLoading(true);setError(null);setNotice(null);setOverride(false);setRest(null);setTransfer(null);setTransferOpen(false);
  void (async()=>{
   try{
    const record=await store.get(key);
    if(!record)throw Error("Character revision not found.");
    const session=scope?await store.getSession(scope):null;
    const sessions=await store.listSessions(key);
    if(session&&session.digest!==record.digest)throw Error("Character revision changed while loading.");
    const after=await store.get(key);
    if(!after||after.digest!==record.digest)throw Error("Character revision changed while loading.");
    if(disposed||live.current!==token)return;
    const next={record,session,sessions};current.current=next;setLoaded(next);
   }catch(e){if(!disposed)setError(errorText(e));}
   finally{if(!disposed)setLoading(false);}
  })();
  return()=>{disposed=true;live.current++;};
 },[store,id,revision,sessionId,retry]);
 useEffect(()=>onActivity(busy),[busy,onActivity]);
 useEffect(()=>{if(loaded&&!loading)heading.current?.focus();},[loading]);
 const derived=useMemo(()=>loaded?deriveCharacter(characterViewSource(loaded.record),loaded.session??undefined):null,[loaded]);
 function changeSection(value:SheetSection){
  setSection(value);
  // Keep the tabs visible and return the newly selected section into view.
  requestAnimationFrame(()=>{const target=value==="overview"?sectionAnchor.current:sectionAnchor.current?.querySelector(".sc-c-nav-anchor");target?.scrollIntoView({block:"start"});});
 }
 async function mutate(action:CharacterAction,expectedVersion?:number){
  const before=current.current;
  if(!scope||!before?.session||!before.sessions.some(s=>characterScopeKey(s)===characterScopeKey(scope))||active.current)return false;
  if(expectedVersion!==undefined&&before.session.version!==expectedVersion){setError("Session changed. Reopen the rest preview.");setRest(null);return false;}
  const token=live.current,started=uiPhaseStart();active.current=true;setBusy(true);setError(null);setNotice(null);
  try{
   // The DB-wide monotonic token invalidates stale writers after restore/delete/open.
   const next=await store.apply(scope,before.session.version,action);
   uiPhaseEnd("character-store",started);
   if(live.current!==token)return false;
   if(next.digest!==before.record.digest)throw Error("Session source changed. Reload the sheet.");
   const sessions=before.sessions.some(s=>characterScopeKey(s)===characterScopeKey(scope))?before.sessions:[...before.sessions,scope];
   const value={...before,session:next,sessions};
   current.current=value;setLoaded(value);setNotice("Session saved.");return true;
  }catch(e){
   if(live.current!==token)return false;
   setError(errorText(e));setNotice(null);
   // Fail closed after a stale or rejected operation; no automatic replay.
   try{
    const record=await store.get(key),session=await store.getSession(scope),sessions=await store.listSessions(key);
    if(live.current!==token)return false;
    if(!record||record.digest!==session.digest||record.digest!==before.record.digest){current.current=null;setLoaded(null);return false;}
    const value={record,session,sessions};current.current=value;setLoaded(value);
   }catch{if(live.current===token){current.current=null;setLoaded(null);}}
  return false;
  }finally{active.current=false;if(live.current===token){setBusy(false);setRest(null);}}
 }
 async function openSessionCopy(sessionId:string){
  const before=current.current;
  if(!before||active.current)return;
  const token=live.current;active.current=true;setBusy(true);setError(null);setNotice(null);
  try{
   const fresh=await store.get(key);
   if(!fresh||fresh.digest!==before.record.digest)throw Error("Archive revision changed. Reload the sheet.");
   const target={...key,sessionId};
   const next=await store.openSession(target);
   if(live.current!==token)return;
   if(next.digest!==before.record.digest)throw Error("Archive revision changed while opening session.");
   if(route.sessionId===sessionId){
    const value={...before,session:next,sessions:before.sessions.some(s=>characterScopeKey(s)===characterScopeKey(target))?before.sessions:[...before.sessions,target]};
    current.current=value;setLoaded(value);setNotice("Session copy saved.");
   }else onNavigate({page:"character-sheet",...target});
  }catch(e){if(live.current===token)setError(errorText(e));}
  finally{active.current=false;if(live.current===token)setBusy(false);}
 }
 async function exportState(){
  const before=current.current;if(!before?.session||!scope||active.current||!before.sessions.some(s=>characterScopeKey(s)===characterScopeKey(scope)))return;
  const token=live.current;active.current=true;setBusy(true);setError(null);setNotice(null);
  try{const saved=await store.getSession(scope);if(saved.version!==before.session.version||saved.digest!==before.record.digest)throw Error("Session changed. Reload before downloading.");const bytes=await makeSessionTransfer(before.record,saved);if(live.current!==token)return;
   requestDownload(new Blob([Uint8Array.from(bytes)],{type:"application/json"}),before.record.source.id+"-"+before.record.source.revision+".state.json");setNotice("Private state download requested.");
  }catch(e){if(live.current===token)setError(errorText(e));}finally{active.current=false;if(live.current===token)setBusy(false);}
 }
 async function stageTransfer(file:File,replace:boolean){
  const before=current.current;if(!before||active.current||!store.saveSessionCopy)return;
  if(replace&&(!scope||!before.session||!before.sessions.some(s=>characterScopeKey(s)===characterScopeKey(scope))))return;
  const token=live.current;active.current=true;setBusy(true);setError(null);setNotice(null);setTransfer(null);
  try{if(file.size<1||file.size>SESSION_TRANSFER_BYTES)throw Error("Private state file size outside limits.");const bytes=new Uint8Array(await file.arrayBuffer());if(bytes.byteLength!==file.size)throw Error("File changed during read.");const data=await parseSessionTransfer(before.record,bytes);
   const target=replace?scope!:{...key,sessionId:crypto.randomUUID()},expectedVersion=replace?before.session!.version:null;
   if(live.current===token)setTransfer({data,target,expectedVersion,replace});
  }catch(e){if(live.current===token)setError(errorText(e));}finally{active.current=false;if(live.current===token)setBusy(false);}
 }
 async function commitTransfer(){
  const selected=transfer,before=current.current,save=store.saveSessionCopy;if(!selected||!before||!save||active.current)return;
  const token=live.current;active.current=true;setBusy(true);setError(null);setNotice(null);
  try{const state=await save.call(store,{target:selected.target,expectedVersion:selected.expectedVersion,state:selected.data.state,sourceDigest:selected.data.sourceDigest});
   if(live.current!==token)return;
   setTransfer(null);if(characterScopeKey(state.scope)=== (scope?characterScopeKey(scope):"")){
    const value={...before,session:state};current.current=value;setLoaded(value);setNotice("Private play state restored.");
   }else onNavigate({page:"character-sheet",...state.scope});
  }catch(e){if(live.current===token){setError(errorText(e));setTransfer(null);}}finally{active.current=false;if(live.current===token)setBusy(false);}
 }
 function restPreview(kind:"short"|"long"){
  if(!loaded?.session||active.current||!scope||!loaded.sessions.some(s=>characterScopeKey(s)===characterScopeKey(scope)))return;
  setError(null);setRestDraft(emptyShortRestDraft());setRestoreMaximum(false);
  // Opening the dialog must also work if maximum is currently unknown but a reviewed base exists.
  setRest({kind,preview:null,version:loaded.session.version});
 }
 async function saveCorrection(source:CharacterSource){
  const before=current.current;
  if(active.current||!before)return;
  const token=live.current;active.current=true;setBusy(true);setError(null);
  try{
   if(source.id!==before.record.source.id||source.revision===before.record.source.revision)throw Error("Choose a new revision of the selected archive.");
   const exact=await store.get(key);if(!exact||exact.digest!==before.record.digest)throw Error("Archive revision changed. Reload the sheet.");
   if(await store.get({id:source.id,revision:source.revision}))throw Error("Revision already exists. Choose a new revision ID.");
   const bytes=Uint8Array.from(nativeBytes(source));
   const result=await store.importCharacter(new Blob([bytes],{type:"application/json"}));
   if(live.current===token){setOverride(false);onNavigate({page:"character-sheet",id:result.record.source.id,revision:result.record.source.revision});}
  }catch(e){if(live.current===token)setError(errorText(e));}
  finally{active.current=false;if(live.current===token)setBusy(false);}
 }
 let reviewedRest:RestPreview|null=rest?.preview??null,restSelection:ShortRestSelection|undefined,restIssue="";
 const staleRest=!!rest&&rest.version!==loaded?.session?.version;
 if(rest&&loaded?.session&&!staleRest)try{if(rest.kind==="short")restSelection=shortRestSelection(restDraft);reviewedRest=previewRest(loaded.record,loaded.session,rest.kind,restSelection,rest.kind==="long"&&restoreMaximum?true:undefined);}catch(e){reviewedRest=null;restIssue=errorText(e);}
 if(loading)return <Status>Opening character sheet…</Status>;
 if(!loaded||!derived)return <Status tone="error"><p>{error??"Character unavailable."}</p><Button onClick={()=>setRetry(v=>v+1)}>Retry sheet</Button></Status>;
 const c=loaded.record.source;
 const persisted=!!scope&&loaded.sessions.some(s=>characterScopeKey(s)===characterScopeKey(scope));
 return <div className="sc-c-shell" aria-busy={busy}>
  <div className="sc-c-heading"><div className="sc-c-identity"><h1 ref={heading} tabIndex={-1}>{c.name}</h1><p className="sc-meta">{c.classes.map(cl=>cl.name+" "+cl.level).join(" / ")||"D&D 2024"} · {c.revision}</p><span className="sc-c-scope">{scope?"Play copy":"Archive · Read only"}</span>{scope&&!persisted&&<span className="sc-meta">Session copy not created</span>}</div>
  <div className="sc-actions"><IconButton label="Back to characters" icon="back" disabled={busy} onClick={()=>onNavigate({page:"character-library"})}/>{scope&&<IconButton label="Open archive" icon="library" disabled={busy} onClick={()=>onNavigate({page:"character-sheet",...key})}/>}</div></div>
  <span className="sc-visually-hidden" role="status">{busy?"Saving":notice??""}</span>
  {error&&<Status tone="error"><p>{error}</p><Button disabled={busy} onClick={()=>setRetry(v=>v+1)}>Reload sheet</Button></Status>}
  {!scope&&<SessionEntry sessions={loaded.sessions} disabled={busy} onOpen={id=>void openSessionCopy(id)}/>}
  {scope&&!persisted&&<Button variant="primary" icon="person" disabled={busy} onClick={()=>void openSessionCopy(scope.sessionId)}>Create session copy</Button>}
  {store.saveSessionCopy&&<div className="sc-c-transfer"><Button disabled={busy} aria-expanded={transferOpen} onClick={()=>setTransferOpen(v=>!v)}>Private state backup</Button>{transferOpen&&<div className="sc-c-transfer-body"><p className="sc-meta">Keep these files private. They contain play state and notes, not the original actor. Restore only into this exact archive revision.</p>{persisted&&<Button disabled={busy} onClick={()=>void exportState()}>Download current play state</Button>}<Field label="Restore as a new play copy"><input type="file" accept=".json,application/json" disabled={busy||!!transfer} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void stageTransfer(file,false);}}/></Field>{persisted&&<Field label="Replace this play copy (review required)"><input type="file" accept=".json,application/json" disabled={busy||!!transfer} onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void stageTransfer(file,true);}}/></Field>}</div>}</div>}
  {transfer&&<ConfirmDialog title={transfer.replace?"Replace saved play state?":"Restore as a new play copy?"} confirmLabel={transfer.replace?"Replace reviewed copy":"Create play copy"} pending={busy} onCancel={()=>setTransfer(null)} onConfirm={()=>void commitTransfer()}><p>{c.name} · exact revision {c.revision}</p><p>Imported HP: {transfer.data.state.hp.current??"—"} / {transfer.data.state.hp.max??"—"} · Temp {transfer.data.state.hp.temp}</p><p>{transfer.data.state.resources.length} resource pools · {Object.keys(transfer.data.state.inventory).length} inventory entries · {transfer.data.state.conditions.length} conditions</p>{transfer.replace?<p>Existing HP, resources, inventory, conditions and notes in this play copy will be replaced. If its version has changed, the operation is rejected.</p>:<p>The archive and existing play copies remain unchanged.</p>}</ConfirmDialog>}
  {override&&<div className="sc-c-override-anchor"><OverrideEditor record={loaded.record} derived={derived} disabled={busy} onSave={source=>void saveCorrection(source)} onCancel={()=>setOverride(false)}/></div>}
  <div ref={sectionAnchor} className="sc-c-section-anchor">
   <CharacterSheet record={loaded.record} derived={derived} session={persisted?loaded.session:null} disabled={busy} section={section} onSection={changeSection} onAction={mutate} onRest={restPreview} onOverride={()=>{setOverride(true);requestAnimationFrame(()=>document.querySelector(".sc-c-override-anchor")?.scrollIntoView({block:"start"}));}}/>
  </div>
  {rest&&<ConfirmDialog title={rest.kind==="short"?"Confirm short rest":"Confirm long rest"} confirmLabel="Apply rest" pending={busy} confirmDisabled={staleRest||!reviewedRest} onCancel={()=>setRest(null)} onConfirm={()=>{if(reviewedRest&&!staleRest)void mutate({kind:"rest",rest:rest.kind,confirmed:true,...(restSelection?{selection:restSelection}:{}),...(rest.kind==="long"&&restoreMaximum?{restoreMaximum:true as const}:{})},rest.version);}}>
   <p>{c.name}</p>
   {rest.kind==="long"&&loaded.session&&<LongRestMaximum base={loaded.record.source.gameplay?.hpBaseMax} current={loaded.session.hp.max} checked={restoreMaximum} onChange={setRestoreMaximum} disabled={busy||staleRest}/>}
   {rest.kind==="short"&&loaded.session&&<ShortRestFields hp={loaded.session.hp} play={loaded.session.play} draft={restDraft} onChange={setRestDraft} disabled={busy||staleRest}/>}
   {reviewedRest&&(reviewedRest.changes.length?<ul>{reviewedRest.changes.map((change,i)=><li key={i}>{change}</li>)}</ul>:<p>No supported resource changes.</p>)}
   {reviewedRest?.warnings.map((warning,i)=><p key={i} className="sc-meta">{warning}</p>)}{staleRest&&<p role="status">Session changed. Reopen the rest preview.</p>}{restIssue&&<p role="alert">{restIssue}</p>}
  </ConfirmDialog>}
 </div>;
}

export function CharacterWorkspace({store,storageError,route,onNavigate,theme}:CharacterWorkspaceProps){
 const [activity,setActivity]=useState(false);
 useDMNavigationLock(activity);const framed=useDMFrameMounted();
 const onActivity=useCallback((busy:boolean)=>setActivity(busy),[]);
 const viewKey=route.page==="character-library"?"library":route.sessionId?characterScopeKey({id:route.id,revision:route.revision,sessionId:route.sessionId}):characterKey(route);
 return <div className={(framed?"sc-dm-view":"sc-theme")+" sc-native-workspace sc-character-workspace"} data-theme={theme}>
 <DraftingField/>
 <main className="sc-main sc-a-main" aria-label="Character workspace">
 {storageError?<Status tone="error"><p>{storageError}</p><Button onClick={()=>window.location.reload()}>Retry storage connection</Button></Status>:!store?<Status>Opening character archive…</Status>:route.page==="character-library"?<CharacterLibrary key={viewKey} store={store} onNavigate={onNavigate} onActivity={onActivity}/>:<SheetWorkspace key={viewKey} store={store} route={route} onNavigate={onNavigate} onActivity={onActivity}/>}

 </main></div>;
}
