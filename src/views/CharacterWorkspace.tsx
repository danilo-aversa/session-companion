import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { characterKey, characterScopeKey, type CharacterAction, type CharacterRecord, type CharacterScope, type CharacterSession, type CharacterSource, type CharacterStore, type RestPreview } from "../domain/character/contracts";
import { deriveCharacter } from "../domain/character/rules";
import { previewRest } from "../domain/character/session";
import { nativeBytes } from "../domain/character/importer";
import { validId } from "../domain/adventure/contracts";
import { type CharacterRoute } from "../app/character-router";
import { TextInput, Brand, Button, DraftingField, Field, IconButton, Nav, Status, ConfirmDialog, type Theme } from "../ui";
import { errorText } from "../ui/presentation";
import { CharacterLibrary } from "./CharacterLibrary";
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
 const [id,setId]=useState("");
 const valid=validId(id)&&!["__proto__","constructor","prototype"].includes(id);
 const existing=sessions.some(s=>s.sessionId===id);
 return <div className="sc-c-stack">
  <div className="sc-c-session-entry"><Field label="Session ID"><TextInput value={id} placeholder="e.g. session-1" maxLength={128} autoComplete="off" disabled={disabled} onChange={event=>setId(event.currentTarget.value)}/></Field>
  <Button icon="person" variant="primary" disabled={!valid||disabled} onClick={()=>onOpen(id)}>{existing?"Resume session":"Open session copy"}</Button></div>
  {!!sessions.length&&<div className="sc-actions">{sessions.map(scope=><Button key={scope.sessionId} disabled={disabled} onClick={()=>onOpen(scope.sessionId)}>{scope.sessionId}</Button>)}</div>}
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
 const [rest,setRest]=useState<{kind:"short"|"long";preview:RestPreview;version:number}|null>(null);
 const live=useRef(0),active=useRef(false),current=useRef<Loaded|null>(null);
 const heading=useRef<HTMLHeadingElement>(null),sectionAnchor=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  let disposed=false;const token=++live.current;
  setLoaded(null);current.current=null;setLoading(true);setError(null);setNotice(null);setOverride(false);setRest(null);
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
 const derived=useMemo(()=>loaded?deriveCharacter(loaded.record.source,loaded.session??undefined):null,[loaded]);
 function changeSection(value:SheetSection){
  setSection(value);
  // Keep the tabs visible and return the newly selected section into view.
  requestAnimationFrame(()=>{const target=value==="overview"?sectionAnchor.current:sectionAnchor.current?.querySelector(".sc-c-nav-anchor");target?.scrollIntoView({block:"start"});});
 }
 async function mutate(action:CharacterAction,expectedVersion?:number){
  const before=current.current;
  if(!scope||!before?.session||!before.sessions.some(s=>characterScopeKey(s)===characterScopeKey(scope))||active.current)return false;
  if(expectedVersion!==undefined&&before.session.version!==expectedVersion){setError("Session changed. Reopen the rest preview.");setRest(null);return false;}
  const token=live.current;active.current=true;setBusy(true);setError(null);setNotice(null);
  try{
   // The DB-wide monotonic token invalidates stale writers after restore/delete/open.
   const next=await store.apply(scope,before.session.version,action);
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
 function restPreview(kind:"short"|"long"){
  if(!loaded?.session||active.current||!scope||!loaded.sessions.some(s=>characterScopeKey(s)===characterScopeKey(scope)))return;
  try{setError(null);setRest({kind,preview:previewRest(loaded.record,loaded.session,kind),version:loaded.session.version});}
  catch(e){setError(errorText(e));}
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
 if(loading)return <Status>Opening character sheet…</Status>;
 if(!loaded||!derived)return <Status tone="error"><p>{error??"Character unavailable."}</p><Button onClick={()=>setRetry(v=>v+1)}>Retry sheet</Button></Status>;
 const c=loaded.record.source;
 const persisted=!!scope&&loaded.sessions.some(s=>characterScopeKey(s)===characterScopeKey(scope));
 return <div className="sc-c-shell" aria-busy={busy}>
  <div className="sc-c-heading"><div className="sc-c-identity"><h1 ref={heading} tabIndex={-1}>{c.name}</h1><p className="sc-meta">{c.classes.map(cl=>cl.name+" "+cl.level).join(" / ")||"D&D 2024"} · {c.revision}</p><span className="sc-c-scope">{scope?"Session · "+scope.sessionId:"Archive · Read only"}</span>{scope&&!persisted&&<span className="sc-meta">Session copy not created</span>}</div>
  <div className="sc-actions"><IconButton label="Back to characters" icon="back" disabled={busy} onClick={()=>onNavigate({page:"character-library"})}/>{scope&&<Button disabled={busy} onClick={()=>onNavigate({page:"character-sheet",...key})}>Open archive</Button>}</div></div>
  {notice&&<p className="sc-c-save-status" role="status">{notice}</p>}
  {busy&&<p className="sc-c-save-status" role="status">Saving…</p>}
  {error&&<Status tone="error"><p>{error}</p><Button disabled={busy} onClick={()=>setRetry(v=>v+1)}>Reload sheet</Button></Status>}
  {!scope&&<SessionEntry sessions={loaded.sessions} disabled={busy} onOpen={id=>void openSessionCopy(id)}/>}
  {scope&&!persisted&&<Button variant="primary" icon="person" disabled={busy} onClick={()=>void openSessionCopy(scope.sessionId)}>Create session copy</Button>}
  {override&&<div className="sc-c-override-anchor"><OverrideEditor record={loaded.record} derived={derived} disabled={busy} onSave={source=>void saveCorrection(source)} onCancel={()=>setOverride(false)}/></div>}
  <div ref={sectionAnchor} className="sc-c-section-anchor">
   <CharacterSheet record={loaded.record} derived={derived} session={persisted?loaded.session:null} disabled={busy} section={section} onSection={changeSection} onAction={mutate} onRest={restPreview} onOverride={()=>{setOverride(true);requestAnimationFrame(()=>document.querySelector(".sc-c-override-anchor")?.scrollIntoView({block:"start"}));}}/>
  </div>
  {rest&&<ConfirmDialog title={rest.kind==="short"?"Confirm short rest":"Confirm long rest"} confirmLabel="Apply rest" pending={busy} onCancel={()=>setRest(null)} onConfirm={()=>void mutate({kind:"rest",rest:rest.kind,confirmed:true},rest.version)}>
   <p>{scope?.sessionId} · {c.name}</p>
   {rest.preview.changes.length?<ul>{rest.preview.changes.map((change,i)=><li key={i}>{change}</li>)}</ul>:<p>No supported resource changes.</p>}
   {rest.preview.warnings.map((warning,i)=><p key={i} className="sc-meta">{warning}</p>)}
  </ConfirmDialog>}
 </div>;
}

export function CharacterWorkspace({store,storageError,route,onNavigate,onBack,theme,offlineReady}:CharacterWorkspaceProps){
 const [activity,setActivity]=useState(false);
 const onActivity=useCallback((busy:boolean)=>setActivity(busy),[]);
 const viewKey=route.page==="character-library"?"library":route.sessionId?characterScopeKey({id:route.id,revision:route.revision,sessionId:route.sessionId}):characterKey(route);
 return <div className="sc-theme sc-native-workspace sc-character-workspace" data-theme={theme}>
 <DraftingField/><header className="sc-header"><div className="sc-header-inner"><Brand title="Session Companion"/><Nav items={[{id:"adventures",label:"Adventures",icon:"library"},{id:"characters",label:"Characters",icon:"person"},{id:"live",label:"Live session",icon:"project"}]} current="characters" disabled={activity} onNavigate={id=>id==="live"?void(location.hash="#/live"):id==="adventures"?onBack():onNavigate({page:"character-library"})}/></div></header>
 <main className="sc-main sc-a-main" aria-label="Character workspace">
 {storageError?<Status tone="error"><p>{storageError}</p><Button onClick={()=>window.location.reload()}>Retry storage connection</Button></Status>:!store?<Status>Opening character archive…</Status>:route.page==="character-library"?<CharacterLibrary key={viewKey} store={store} onNavigate={onNavigate} onActivity={onActivity}/>:<SheetWorkspace key={viewKey} store={store} route={route} onNavigate={onNavigate} onActivity={onActivity}/>}
 <footer className="sc-footer"><span>Local character archive · Keep a backup</span><span>{offlineReady?"Offline assets ready":"Offline readiness not confirmed"}</span></footer>
 </main></div>;
}
