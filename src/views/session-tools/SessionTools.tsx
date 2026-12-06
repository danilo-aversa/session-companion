import {useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import type {Adventure,NativeStore,RevisionKey} from "../../domain/adventure/contracts";
import {PackageError} from "../../domain/adventure/contracts";
import {TOOL_LIMITS,UTILITY_KINDS,type ContextRef,type Interaction,type SessionToolsStore,type ToolCommand,type ToolConfig,type ToolContext,type ToolSession,type Disclosure} from "../../domain/session-tools/contracts";
import {definition,evaluateInteraction,timerRemaining,disclosureView,canUndo} from "../../domain/session-tools/engine";
import {openSessionTools} from "../../data/session-tools";
import {uiPhaseStart,uiPhaseEnd,uiPhaseEnabled,recordToolPhases} from "../../ui/performance-phases";
import {useMasterRepository} from "../../app/master-storage";
import {openActivePlayTools} from "../../app/play-navigation";
import {useDMNavigationLock} from "../../app/dm-navigation";
import {Button,ChoiceField,ConfirmDialog,Disclosure as Fold,FileInput,Status,requestDownload} from "../../ui";
import {StudioInteger,StudioText} from "../../ui/studio/StudioPrimitives";
import {ClockPanel,HandoutPanel,InitiativePanel,JournalPanel,PartyOverview,TimerPanel,useLocalParty,utilityLabels,type PartyMember,type SendToolAction} from "./ToolPanels";
import "../../ui/studio/studio.css";
import "../../ui/session-tools/session-tools.css";

export function contextKey(c:ContextRef|undefined):string{
 if(!c)return "";
 if(c.kind==="section")return JSON.stringify([c.kind,c.position.chapterId,c.position.sectionId]);
 if(c.kind==="entity")return JSON.stringify([c.kind,c.ref.type,c.ref.id]);
 if(c.kind==="region")return JSON.stringify([c.kind,c.ref.mapId,c.ref.floorId,c.ref.regionId]);
 return JSON.stringify([c.kind,c.mapId,c.floorId,c.elementId]);
}
export function contextualActions(adventure:Adventure,context:ContextRef|undefined){
 return definition(adventure).actions.filter(a=>!a.context||contextKey(a.context)===contextKey(context));
}
function effectText(a:Interaction,adventure:Adventure){
 return a.effects.map(e=>{if(e.op==="request-disclosure")return "Request handout disclosure: "+(adventure.entities.find(x=>x.type==="handout"&&x.id===e.handoutId)?.title??e.handoutId);const variable=definition(adventure).variables.find(v=>v.id===e.variableId);return (variable?.label??e.variableId)+(e.op==="set"?" → "+String(e.value):" "+(e.delta>=0?"+":"")+e.delta);}).join(" · ");
}
export function InteractionPanel({adventure,state,context,disabled,send}:{adventure:Adventure;state:ToolSession;context?:ContextRef|undefined;disabled:boolean;send:SendToolAction}){
 const [all,setAll]=useState(false),[confirmation,setConfirmation]=useState<{action:Interaction;override:boolean;version:number}|null>(null),[reviewMessage,setReviewMessage]=useState<string|null>(null);
 const actions=all?definition(adventure).actions:contextualActions(adventure,context);
 const last=state.history.at(-1),undo=canUndo(state);
 return <div className="sc-f-stack"><div className="sc-f-row"><h3>Contextual interactions</h3><Button aria-pressed={all} onClick={()=>setAll(v=>!v)}>{all?"Show current context":"Show all interactions"}</Button></div>
 {definition(adventure).variables.length>0&&<div className="sc-f-form"><h3>Current state</h3>{definition(adventure).variables.map(v=><div className="sc-f-row" key={v.id}><span>{v.label}</span><strong>{String(state.values[v.id])}</strong></div>)}</div>}
 {reviewMessage&&<Status>{reviewMessage}</Status>}{!actions.length&&<p className="sc-meta">No authored actions in this context.</p>}
 {actions.map(action=>{const check=evaluateInteraction(action,state.values);return <article className="sc-f-entry" key={action.id}><div className="sc-f-row"><strong>{action.label}</strong><span className="sc-meta">{check.allowed?"Condition satisfied":"Condition not satisfied"}</span></div><p>{effectText(action,adventure)}</p>{check.reasons.map((reason,i)=><p key={i} className="sc-meta">{reason}</p>)}<div className="sc-f-actions"><Button variant="primary" disabled={disabled||!check.allowed} onClick={()=>{setReviewMessage(null);setConfirmation({action,override:false,version:state.version});}}>Apply {action.label}</Button>{!check.allowed&&<Button disabled={disabled} onClick={()=>{setReviewMessage(null);setConfirmation({action,override:true,version:state.version});}}>Override condition</Button>}</div></article>;})}
 {undo&&<Button disabled={disabled} onClick={()=>void send({kind:"undo"})}>Undo latest private transition</Button>}
 {last?.requests.length? <Status><p>Disclosure requested, not published.</p>{last.requests.map(id=><p key={id}>{adventure.entities.find(e=>e.type==="handout"&&e.id===id)?.title??id}</p>)}</Status>:null}
 {confirmation&&<ConfirmDialog title={confirmation.override?"Override condition?":"Apply interaction?"} confirmLabel={confirmation.override?"Override and apply":"Confirm action"} confirmDisabled={disabled||confirmation.version!==state.version} onCancel={()=>{if(confirmation.version!==state.version)setReviewMessage("Session changed. Review the current state and reopen the action.");setConfirmation(null);}} onConfirm={()=>{if(disabled||confirmation.version!==state.version)return;const action={kind:"trigger" as const,actionId:confirmation.action.id,override:confirmation.override};setConfirmation(null);void send(action);}}><p>{confirmation.action.label} · {effectText(confirmation.action,adventure)}</p><p>{confirmation.override?"Only the condition is overridden. Bounds and authorization are still enforced.":"The engine checks current conditions and applies the entire transition atomically."}</p>{confirmation.version!==state.version&&<p>Session changed. Reopen this action before confirming.</p>}</ConfirmDialog>}
 </div>;
}
function PublicImage({id,loadAsset,retryImages}:{id:string;loadAsset:(id:string)=>Promise<Blob>;retryImages:boolean}){
 const [result,setResult]=useState<{id:string;loader:typeof loadAsset;url:string|null;error:boolean}|null>(null),[retry,setRetry]=useState(0);
 // A previous loader/identity must not paint even for one frame while its
 // effect is being cleaned up. No persistent URL or bytes cache.
 const current=result?.id===id&&result.loader===loadAsset?result:null;
 useEffect(()=>{let active=true,objectUrl:string|undefined;setResult(null);
  void loadAsset(id).then(blob=>{if(!active)return;objectUrl=URL.createObjectURL(blob);setResult({id,loader:loadAsset,url:objectUrl,error:false});}).catch(()=>{if(active)setResult({id,loader:loadAsset,url:null,error:true});});
  return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl);};
 },[id,loadAsset,retry]);
 return current?.url?<img className="sc-f-disclosure-image" src={current.url} alt={"Disclosed asset "+id} onError={()=>{if(current.url)URL.revokeObjectURL(current.url);setResult({id,loader:loadAsset,url:null,error:true});}}/>:<div className="sc-f-row"><p className="sc-meta">{current?.error?"Disclosed image unavailable":"Opening disclosed image…"}</p>{current?.error&&retryImages&&<Button onClick={()=>setRetry(x=>x+1)}>Retry image</Button>}</div>;
}
export function DisclosurePreview({data,loadAsset,remote=false,retryImages=true}:{data:Disclosure;remote?:boolean;retryImages?:boolean;loadAsset?:((id:string)=>Promise<Blob>)|undefined}){
 return <div className="sc-f-stack" aria-label={remote?"Shared disclosure":"Local disclosure preview"}>{!data.handouts.length&&!data.clocks.length?<p className="sc-meta">Nothing published.</p>:null}{data.clocks.map(c=><p key={c.id}>{c.label}: {c.value} / {c.segments}</p>)}{data.handouts.map(h=><section className="sc-f-entry" key={h.id}><h3>{h.title}</h3><p className="sc-f-note">{h.text}</p>{h.assetIds.map(id=>loadAsset?<PublicImage key={id} id={id} retryImages={retryImages} loadAsset={loadAsset}/>:<p key={id}>Disclosed asset · {id}</p>)}</section>)}</div>;
}
function AddTool({state,disabled,send,onAdded}:{state:ToolSession;disabled:boolean;send:SendToolAction;onAdded:(id:string)=>void}){
 const [kind,setKind]=useState<ToolConfig["kind"]>("initiative"),[label,setLabel]=useState(""),[segments,setSegments]=useState(6),[seconds,setSeconds]=useState(60);
 const valid=(kind!=="clock"||segments>=1&&segments<=100)&&(kind!=="timer"||seconds>=1&&seconds<=86400);
 async function add(){const base={id:crypto.randomUUID(),label:label.trim()||utilityLabels[kind]};const config:ToolConfig=kind==="clock"?{...base,kind,segments}:kind==="timer"?{...base,kind,durationMs:seconds*1000}:{...base,kind};if(await send({kind:"add-tool",config})){setLabel("");onAdded(base.id);}}
 return <div className="sc-f-form"><ChoiceField label="Utility type" value={kind} options={UTILITY_KINDS.map(value=>({value,label:utilityLabels[value]}))} disabled={disabled} onChange={v=>setKind(v as ToolConfig["kind"])}/><StudioText label="Utility name" maxLength={128} value={label} disabled={disabled} onChange={setLabel}/>{kind==="clock"&&<StudioInteger label="Clock segments" value={segments} disabled={disabled} onChange={setSegments}/>} {kind==="timer"&&<StudioInteger label="Timer duration (seconds)" value={seconds} disabled={disabled} onChange={setSeconds}/>}<Button variant="primary" disabled={disabled||!valid||state.configs.length>=TOOL_LIMITS.instances} onClick={()=>void add()}>Add utility</Button></div>;
}
export function ToolsContent({adventure,state,context,disabled,send,party,loadAsset,remote=false,allowRemoteAssets=false}:{adventure:Adventure;state:ToolSession;remote?:boolean;allowRemoteAssets?:boolean;context?:ContextRef|undefined;disabled:boolean;send:SendToolAction;party:{members:readonly PartyMember[];loading:boolean;error:string|null;onRefresh:()=>void};loadAsset?:((id:string)=>Promise<Blob>)|undefined}){
 const [selected,setSelected]=useState(()=>definition(adventure).actions.length||definition(adventure).variables.length?"actions":state.configs.length?"tool:"+(state.configs.find(c=>state.pinned.includes(c.id))??state.configs[0]!).id:"add"),[remove,setRemove]=useState<ToolConfig|null>(null),[history,setHistory]=useState(false);
 useEffect(()=>{if(selected.startsWith("tool:")&&!state.configs.some(c=>c.id===selected.slice(5)))setSelected(definition(adventure).actions.length||definition(adventure).variables.length?"actions":state.configs.length?"tool:"+(state.configs.find(c=>state.pinned.includes(c.id))??state.configs[0]!).id:"add");},[selected,state.configs,adventure]);
 const selectedId=selected.startsWith("tool:")?selected.slice(5):null;
 const config=state.configs.find(c=>c.id===selectedId),tool=state.tools.find(t=>t.id===selectedId);
 const disclosureVisible=selected==="disclosure"||tool?.kind==="handout";
 const disclosure=useMemo(()=>disclosureVisible?disclosureView(adventure,state):null,[adventure,state,disclosureVisible]);
 const shared={state,disabled,send,remote};
 const tabs=[...state.configs].sort((a,b)=>Number(state.pinned.includes(b.id))-Number(state.pinned.includes(a.id)));
 const active=selected==="actions"||selected==="add"||selected==="disclosure"||!!config?selected:"actions";
 let content:ReactNode=null;
 if(active==="actions")content=<InteractionPanel adventure={adventure} context={context} {...shared}/>;
 else if(active==="add")content=<AddTool {...shared} onAdded={id=>setSelected("tool:"+id)}/>;
 else if(active==="disclosure"&&disclosure)content=<DisclosurePreview data={disclosure} loadAsset={loadAsset} remote={remote}/>;
 else if(tool&&config){
  switch(tool.kind){
   case "initiative":content=<InitiativePanel key={tool.id} tool={tool} adventure={adventure} characters={party.members} {...shared}/>;break;
   case "clock":if(config.kind==="clock")content=<ClockPanel key={tool.id} tool={tool} config={config} {...shared}/>;break;
   case "timer":if(config.kind==="timer")content=<TimerPanel key={tool.id} tool={tool} config={config} remaining={timerRemaining} {...shared}/>;break;
   case "journal":content=<JournalPanel key={tool.id} tool={tool} context={context} {...shared}/>;break;
   case "handout":content=<HandoutPanel key={tool.id} adventure={adventure} allowRemoteAssets={allowRemoteAssets} renderDisclosure={()=>disclosure?<DisclosurePreview data={disclosure} loadAsset={loadAsset} remote={remote}/>:null} {...shared}/>;break;
   case "party":content=<PartyOverview {...party}/>;break;
  }
 }
 return <div className="sc-f-stack"><nav className="sc-f-tabs" aria-label="Session utility sections"><Button aria-current={active==="actions"?"page":undefined} onClick={()=>setSelected("actions")}>Interactions</Button>{tabs.map(c=><Button key={c.id} aria-current={active==="tool:"+c.id?"page":undefined} onClick={()=>setSelected("tool:"+c.id)}>{state.pinned.includes(c.id)?"◆ ":""}{c.label} · {utilityLabels[c.kind]}</Button>)}<Button aria-current={active==="disclosure"?"page":undefined} onClick={()=>setSelected("disclosure")}>Disclosure preview</Button><Button aria-current={active==="add"?"page":undefined} onClick={()=>setSelected("add")}>Add utility</Button></nav>
 {config&&<div className="sc-f-row"><h3>{config.label}</h3><div className="sc-f-actions"><Button disabled={disabled} onClick={()=>void send({kind:state.pinned.includes(config.id)?"unpin":"pin",id:config.id})}>{state.pinned.includes(config.id)?"Unpin utility":"Pin utility"}</Button><Button disabled={disabled} onClick={()=>setRemove(config)}>Remove utility</Button></div></div>}
 {content}
 <Fold label="Transition history" open={history} onToggle={()=>setHistory(x=>!x)}>{history&&(!state.history.length?<p className="sc-meta">No transitions yet.</p>:<ol className="sc-f-history">{[...state.history].reverse().map(h=><li key={h.version}>{h.label} · v{h.version} · {new Date(h.at).toLocaleTimeString()}{h.override?" · override":""}{h.requests.length?" · disclosure requested":""}</li>)}</ol>)}</Fold>
 {remove&&<ConfirmDialog title="Remove this utility?" confirmLabel="Remove utility" confirmDisabled={disabled} onCancel={()=>setRemove(null)} onConfirm={()=>{if(disabled)return;const id=remove.id;setRemove(null);void send({kind:"remove-tool",id}).then(ok=>{if(ok)setSelected("actions");});}}><p>{remove.label}. This removes its persisted state and pin. Any clock publication for this utility ends.</p></ConfirmDialog>}
 </div>;
}
function matches(state:ToolSession,context:ToolContext){return state.scope.id===context.adventure.manifest.id&&state.scope.revision===context.adventure.manifest.revision&&state.scope.sessionId===context.sessionId&&state.sourceDigest===context.sourceDigest;}
function SessionToolsPanel({context,locationContext,loadAsset,externalParty,disabled:outerDisabled=false,onOperationState}:{context:ToolContext;locationContext?:ContextRef|undefined;loadAsset?:((id:string)=>Promise<Blob>)|undefined;externalParty?:{members:readonly PartyMember[];loading:boolean;error:string|null;onRefresh:()=>void}|undefined;disabled?:boolean;onOperationState?:(status:"idle"|"busy"|"unknown")=>void}){
 const [store,setStore]=useState<SessionToolsStore|null>(null),[state,setState]=useState<ToolSession|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null),[retry,setRetry]=useState(0),[unknown,setUnknown]=useState<ToolCommand|null>(null),[confirmation,setConfirmation]=useState<{target:"archive"|"reopen"|File;version:number}|null>(null);
 const current=useRef<ToolSession|null>(null),active=useRef(false),life=useRef(0);
 const repository=useMasterRepository();
 const party=useLocalParty(context.sessionId,!externalParty);
 const operation=busy?"busy":unknown?"unknown":"idle";
 useEffect(()=>onOperationState?.(operation),[onOperationState,operation]);
 const accept=(next:ToolSession)=>{if(!matches(next,context))throw Error("Session scope mismatch");current.current=next;setState(next);};
 useEffect(()=>{const generation=++life.current;let connection:SessionToolsStore|undefined;let disposed=false;setStore(null);setState(null);current.current=null;setError(null);setUnknown(null);setBusy(true);active.current=true;
  void (async()=>{try{connection=await openSessionTools(context,uiPhaseEnabled()?recordToolPhases:undefined,repository);if(disposed){connection.close();return;}const snapshot=await connection.get();if(life.current===generation){accept(snapshot);setStore(connection);}}catch{if(life.current===generation)setError("Session tools could not be opened.");}finally{if(life.current===generation){active.current=false;setBusy(false);}}})();
  return()=>{disposed=true;life.current++;connection?.close();};
 },[context.adventure,context.sourceDigest,context.sessionId,retry,repository]);
 async function perform(task:()=>Promise<void>){if(!store||active.current||outerDisabled)return false;const generation=life.current;active.current=true;setBusy(true);setError(null);setNotice(null);try{await task();return life.current===generation;}catch(e){if(life.current===generation)setError(e instanceof Error?e.message:"Operation not confirmed.");return false;}finally{if(life.current===generation){active.current=false;setBusy(false);}}}
 async function execute(command:ToolCommand){if(!store)return false;let confirmed=false;const ok=await perform(async()=>{const generation=life.current;try{const started=uiPhaseStart();const receipt=await store.apply(command);uiPhaseEnd("tools-store",started);if(life.current!==generation)return;accept(receipt.state);setUnknown(null);if(receipt.kind==="conflict"){setError("Session changed in another context. Latest state loaded; review before retrying.");return;}if(receipt.kind==="condition-failed"){setError(receipt.reasons.join("; "));return;}confirmed=true;setNotice(receipt.kind==="duplicate"?"Prior command confirmed.":"Saved session state.");}catch(e){if(life.current===generation&&!(e instanceof PackageError))setUnknown(command);throw e;}});return ok&&confirmed;}
 const send:SendToolAction=async action=>{if(!state||!current.current||current.current.archived||unknown||outerDisabled)return false;if(current.current.version!==state.version){setError("Session changed. Review the current state before retrying.");return false;}return execute({schemaVersion:1,requestId:crypto.randomUUID(),expectedVersion:state.version,action});};
 const refresh=()=>void perform(async()=>{if(!store)return;const generation=life.current;const next=await store.get();if(life.current!==generation)return;accept(next);setNotice("Latest saved state loaded.");});
 const disabled=outerDisabled||busy||!!unknown||!!state?.archived;
 if(!store||!state)return <div className="sc-f-stack">{error?<Status tone="error">{error}<Button disabled={busy} onClick={()=>setRetry(n=>n+1)}>Retry session tools</Button></Status>:<Status>Opening persisted session tools…</Status>}</div>;
 return <section className="sc-f-shell" aria-label="Session tools"><div className="sc-f-row"><div>{state.archived&&<span className="sc-meta">Archived</span>}</div><Button disabled={busy||outerDisabled} onClick={refresh}>Refresh session tools</Button></div>
 {error&&<Status tone="error">{error}</Status>}<p role="status" className="sc-visually-hidden">{busy?"Session operation in progress.":notice??""}</p>
 {unknown&&<Status tone="error"><p>Command result not confirmed. Retry the same request ID to resolve it before issuing a new command. Refresh does not discard the unresolved request.</p><Button disabled={busy||outerDisabled} onClick={()=>void execute(unknown)}>Retry exact command</Button></Status>}
 <ToolsContent adventure={context.adventure} state={state} context={locationContext} disabled={disabled} send={send} party={externalParty??party} loadAsset={loadAsset}/>
 <details><summary>Tools backup / archive</summary><div className="sc-f-actions"><Button icon="download" disabled={busy||outerDisabled} onClick={()=>void perform(async()=>{const bytes=await store.exportBackup();requestDownload(new Blob([Uint8Array.from(bytes).buffer],{type:"application/json"}),"session-tools-backup.json");setNotice("Session backup download requested.");})}>Export tools backup</Button><Button disabled={busy||outerDisabled||!!unknown} onClick={()=>setConfirmation({target:state.archived?"reopen":"archive",version:state.version})}>{state.archived?"Reopen tools session":"Archive tools session"}</Button></div>
 <FileInput label="Restore tools backup" accept=".json,application/json" disabled={busy||outerDisabled||!!unknown} onFile={file=>{if(active.current||outerDisabled||unknown)return;setConfirmation({target:file,version:state.version});}}/></details>
 {confirmation&&<ConfirmDialog title={confirmation.target==="archive"?"Archive tools session?":confirmation.target==="reopen"?"Reopen tools session?":"Restore tools backup?"} confirmLabel={confirmation.target==="archive"?"Archive session":confirmation.target==="reopen"?"Reopen session":"Restore session"} pending={busy} confirmDisabled={outerDisabled||!!unknown||confirmation.version!==state.version} onCancel={()=>setConfirmation(null)} onConfirm={()=>{const snapshot=current.current,selected=confirmation;if(!snapshot||active.current||outerDisabled||unknown)return;if(snapshot.version!==selected.version){setConfirmation(null);setError("Session changed. Review the current state before retrying.");return;}const generation=life.current;void perform(async()=>{const next=selected.target==="archive"?await store.archive(selected.version):selected.target==="reopen"?await store.reopen(selected.version):await store.restoreBackup(selected.target,selected.version);if(life.current!==generation)return;accept(next);setNotice("Session state saved.");}).finally(()=>{if(life.current===generation)setConfirmation(null);});}}><p>Only this exact local session and adventure revision are affected. Restore replaces its state; back up first.</p>{!busy&&confirmation.version!==state.version&&<p>Session changed. Cancel and review the current state before confirming again.</p>}</ConfirmDialog>}
 </section>;
}
export function NativeToolsLauncher({adventure,nativeStore,sourceDigest,sessionId="local",locationContext,externalParty,explicitAssetLoader,disabled=false,onOperationState}:{adventure:Adventure;nativeStore:NativeStore|null;sourceDigest?:string|undefined;sessionId?:string;locationContext?:ContextRef|undefined;externalParty?:{members:readonly PartyMember[];loading:boolean;error:string|null;onRefresh:()=>void}|undefined;explicitAssetLoader?:((id:string)=>Promise<Blob>)|undefined;disabled?:boolean;onOperationState?:(status:"idle"|"busy"|"unknown")=>void}){
 const contextKey=JSON.stringify(locationContext??null);
 const [open,setOpen]=useState(false),[digest,setDigest]=useState<string|null>(null),[error,setError]=useState(false),[operation,setOperation]=useState<"idle"|"busy"|"unknown">("idle");
 useDMNavigationLock(open&&operation!=="idle");
 useEffect(()=>onOperationState?.(operation),[operation,onOperationState]);
 const key:RevisionKey=useMemo(()=>({id:adventure.manifest.id,revision:adventure.manifest.revision}),[adventure.manifest.id,adventure.manifest.revision]);
 const loadAsset=useMemo(()=>explicitAssetLoader??(nativeStore?(id:string)=>nativeStore.getAsset(key,id):undefined),[nativeStore,key,explicitAssetLoader]);
 useEffect(()=>{if(!open)return;let alive=true;setError(false);setDigest(null);
  void (async()=>{const exact=sourceDigest??(await nativeStore?.list())?.find(r=>r.id===key.id&&r.revision===key.revision)?.digest;if(!exact)throw Error("Exact source unavailable");if(!alive)return;
   if(!externalParty&&await openActivePlayTools(key.id,key.revision,exact,locationContext,()=>alive))return;
   if(alive)setDigest(exact);
  })().catch(()=>{if(alive)setError(true)});return()=>{alive=false};
 },[open,nativeStore,sourceDigest,key,contextKey,!!externalParty]);
 useEffect(()=>{setOperation("idle");},[sessionId]);
 const contextual=contextualActions(adventure,locationContext).length;
 return <Fold label={"Session tools"+(contextual?" · "+contextual+" available actions":"")} open={open} disabled={open&&operation!=="idle"} onToggle={()=>setOpen(x=>!x)}>{open&&<div className="sc-f-stack">{operation==="unknown"&&<p role="status" className="sc-meta">Resolve the pending exact command before changing the tools session.</p>}
 {error?<Status tone="error">Exact approved source digest unavailable. Reopen the matching adventure.</Status>:digest?<SessionToolsPanel key={JSON.stringify([key.id,key.revision,digest,sessionId])} context={{adventure,sourceDigest:digest,sessionId}} locationContext={locationContext} loadAsset={loadAsset} externalParty={externalParty} disabled={disabled} onOperationState={setOperation}/>:<Status>Checking source revision…</Status>}</div>}</Fold>;
}
