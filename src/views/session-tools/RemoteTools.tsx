import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {createPortal} from "react-dom";
import type {ProjectionHandout} from "../../app/projection-channel";
import type {Adventure} from "../../domain/adventure/contracts";
import {LIVE_LIMITS,type LiveService} from "../../domain/live/contracts";
import type {ContextRef,RemoteToolsStore,ToolCommand,ToolContext,ToolSession} from "../../domain/session-tools/contracts";
import {definition,validateCommand,disclosureView} from "../../domain/session-tools/engine";
import {openRemoteSessionTools,restoreRemoteSessionTools,createRemoteDisclosureConnection,RemoteToolRejection,RemoteToolNotSent,RemoteToolUnknown,type RemoteDisclosureState} from "../../data/remote-session-tools";
import {Button,IconButton,ChoiceField,ConfirmDialog,FileInput,Status,requestDownload} from "../../ui";
import type {PlayToolsIntent} from "../../app/play-navigation";
import {DisclosurePreview,ToolsContent,contextKey} from "./SessionTools";
import {supportsPublishedImages,createPublishedImageLoader} from "./published-assets";
import {liveNetworkAvailable} from "../../data/live-connection";
import type {PartyMember,SendToolAction} from "./ToolPanels";
import "../../ui/session-tools/session-tools.css";

type Party={members:readonly PartyMember[];loading:boolean;error:string|null;onRefresh:()=>void};
function contextLabel(a:Adventure,c:ContextRef):string{
 if(c.kind==="section"){const chapter=a.chapters.find(x=>x.id===c.position.chapterId);return (chapter?.title??c.position.chapterId)+" / "+(chapter?.sections.find(x=>x.id===c.position.sectionId)?.title??c.position.sectionId);}
 if(c.kind==="entity")return a.entities.find(x=>x.id===c.ref.id&&x.type===c.ref.type)?.title??c.ref.id;
 const m=a.maps?.find(x=>x.id===(c.kind==="region"?c.ref.mapId:c.mapId)),f=m?.floors.find(x=>x.id===(c.kind==="region"?c.ref.floorId:c.floorId));
 return (m?.title??"Map")+" / "+(f?.label??"Floor")+" / "+(c.kind==="region"?f?.regions.find(x=>x.id===c.ref.regionId)?.label??c.ref.regionId:f?.elements.find(x=>x.id===c.elementId)?.label??c.elementId);
}
const foreground=(service:LiveService)=>liveNetworkAvailable(service)&&document.visibilityState!=="hidden";
/** Owner-only RPC store. No local fallback, and no inferred successful writes. */
export function RemoteOwnerTools({service,adventure,sourceDigest,sessionId,disabled,party,intent,onOperationState,initiativeTarget,onProjectHandout,onConfirmedState}:{onConfirmedState?:((state:ToolSession|null)=>void)|undefined;initiativeTarget?:HTMLElement|null;onProjectHandout?:((handout:ProjectionHandout|null)=>void)|undefined;service:LiveService;adventure:Adventure;sourceDigest:string;sessionId:string;disabled:boolean;party:Party;intent?:PlayToolsIntent|null;onOperationState?:(status:"idle"|"busy"|"unknown")=>void}){
 const ownerForeground=useCallback(()=>document.visibilityState!=="hidden"&&liveNetworkAvailable(service),[service]);
 const context=useMemo<ToolContext>(()=>({adventure,sourceDigest,sessionId}),[adventure,sourceDigest,sessionId]);
 const [store,setStore]=useState<RemoteToolsStore|null>(null),[state,setState]=useState<ToolSession|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null),[unknown,setUnknown]=useState<ToolCommand|null>(null),[file,setFile]=useState<File|null>(null),[selection,setSelection]=useState(""),[fresh,setFresh]=useState(false);
 const current=useRef<RemoteToolsStore|null>(null),active=useRef(false),life=useRef(0),uid=useRef<string|null>(null),commandEpoch=useRef(0),available=useRef(!disabled);available.current=!disabled;
 useEffect(()=>{const generation=++life.current;commandEpoch.current++;active.current=false;setBusy(false);setStore(null);setState(null);setUnknown(null);setFresh(false);setFile(null);setSelection("");setError(null);setNotice(null);uid.current=null;return()=>{if(life.current===generation)life.current++;current.current?.close();current.current=null;};},[service,context]);
 const [initiativeId,setInitiativeId]=useState(""),[initiativeFold,setInitiativeFold]=useState(false),[shownHandout,setShownHandout]=useState(""),[imageId,setImageId]=useState(""),[loadedImage,setLoadedImage]=useState<{id:string;blob:Blob}|null>(null),[imageError,setImageError]=useState(false);
 const operationState=busy?"busy":unknown?"unknown":"idle";
 useEffect(()=>{onOperationState?.(operationState);},[operationState,onOperationState]);
 // Retain a confirmed read during a temporary parent write lock; never expose an unresolved command as confirmed.
 useEffect(()=>{if(unknown||!store)onConfirmedState?.(null);else if(fresh)onConfirmedState?.(state);},[fresh,unknown,state,onConfirmedState,store]);
 useEffect(()=>()=>onConfirmedState?.(null),[onConfirmedState,context,service]);
 const targets=useMemo(()=>{const rows=new Map(definition(adventure).actions.flatMap(a=>a.context?[[contextKey(a.context),a.context] as const]:[]));if(intent?.context)rows.set(contextKey(intent.context),intent.context);return Array.from(rows.entries())},[adventure,intent?.context]);
 useEffect(()=>{if(intent)setSelection(intent.context?contextKey(intent.context):"")},[intent]);
 const locationContext=targets.find(([key])=>key===selection)?.[1];
 const imageSupport=supportsPublishedImages(service);
 const ownerImages=useMemo(()=>createPublishedImageLoader(service,sessionId),[service,sessionId]);
 const loadOwnerAsset=useCallback((id:string)=>{
  const generation=life.current,actor=uid.current,asset=adventure.assets.find(a=>a.id===id&&a.visibility==="public");
  if(!actor||!asset)return Promise.reject(Error("Image not authorized"));
  return ownerImages(id,actor,()=>generation===life.current&&uid.current===actor&&available.current&&ownerForeground(),asset.mediaType);
 },[ownerImages,adventure,ownerForeground]);
 async function run(task:(generation:number)=>Promise<void>){if(active.current)return false;if(!available.current||!ownerForeground()||!service.tools){setError("Command not sent. Confirm the shared connection and return to session tools.");return false;}const generation=life.current;commandEpoch.current++;active.current=true;setBusy(true);setError(null);setNotice(null);try{const identity=await service.identity();if(life.current!==generation)return false;if(!identity||identity.anonymous||(uid.current&&uid.current!==identity.uid)){current.current?.close();current.current=null;setStore(null);setState(null);setUnknown(null);setFresh(false);throw Error("Owner authority changed. Reopen this session.");}if(life.current!==generation)return false;if(!available.current||!ownerForeground()){setError("Command not sent: shared connection changed before dispatch.");return false;}uid.current=identity.uid;await task(generation);return life.current===generation;}catch(e){if(life.current===generation)setError(e instanceof Error?e.message:"Shared operation could not be confirmed.");return false;}finally{if(life.current===generation){active.current=false;setBusy(false);}}}
 async function open(restore?:File){await run(async generation=>{if(restore){if(restore.size>1024*1024)throw Error("Shared tools backup exceeds size limit.");const bytes=new Uint8Array(await restore.arrayBuffer());const identity=await service.identity();if(life.current!==generation||!available.current||!ownerForeground()||!identity||identity.uid!==uid.current)throw Error("Restore cancelled: authority changed before dispatch.");await restoreRemoteSessionTools(service,context,bytes);if(life.current!==generation)return;setFile(null);setNotice("Shared backup restored. Opening confirmed shared tools…");}if(life.current!==generation||!available.current||!ownerForeground())throw Error("Shared tools not opened: connection changed. Reconnect and open this session.");const connection=await openRemoteSessionTools(service,context);try{const next=await connection.get();if(life.current!==generation){connection.close();return;}current.current?.close();current.current=connection;setStore(connection);setState(next);setFresh(true);setUnknown(connection.pendingCommand?.()??null);setFile(null);}catch(e){connection.close();throw e;}});}
 const openedAutomatically=useRef(false);
 useEffect(()=>{openedAutomatically.current=false},[service,context]);
 useEffect(()=>{if(!disabled&&service.tools&&!store&&!busy&&!error&&!openedAutomatically.current){openedAutomatically.current=true;void open()}},[disabled,service,store,busy,error]);
 async function execute(command?:ToolCommand){
  if(!store)return false;
  if(command){try{validateCommand(command,adventure);}catch(e){setError(e instanceof Error?e.message:"Invalid command.");return false;}}
  else if(!store.retry||!store.pendingCommand?.()){setError("No exact pending request is available. Refresh shared tools.");return false;}
  let confirmed=false;
  const ok=await run(async generation=>{
   try{
    const receipt=command?await store.apply(command):await store.retry!();
    if(life.current!==generation)return;
    setState(receipt.state);setFresh(true);setUnknown(store.pendingCommand?.()??null);
    if(receipt.kind==="conflict"){setError("A newer shared state was received. Review it before retrying.");return;}
    if(receipt.kind==="condition-failed"){setError(receipt.reasons.join("; "));return;}
    confirmed=true;setNotice(receipt.kind==="duplicate"?"Prior shared command confirmed.":"Shared command confirmed.");
   }catch(e){
    if(life.current===generation){
     // The actual transport owns the pending normalized envelope. A local
     // rejection is never presented as a lost reply. Refresh cannot erase it.
     setUnknown(store.pendingCommand?.()??null);
     if(e instanceof RemoteToolRejection&&e.kind==="denied"){current.current?.close();current.current=null;setStore(null);setState(null);setFresh(false);setUnknown(null);}
     else if(e instanceof RemoteToolUnknown){setFresh(false);onConfirmedState?.(null);}
     else if(!(e instanceof RemoteToolNotSent||e instanceof RemoteToolRejection)){setFresh(false);onConfirmedState?.(null);}
    }
    throw e;
   }
  });
  return ok&&confirmed;
 }
 const send:SendToolAction=async action=>{if(!state||!fresh||unknown||store?.pendingCommand?.()){setError(unknown||store?.pendingCommand?.()?"Resolve the outstanding request before changing shared tools.":"Command not sent. Refresh the confirmed shared tools state.");return false;}return execute({schemaVersion:1,requestId:crypto.randomUUID(),expectedVersion:state.version,action});};
 function refresh(){void run(async generation=>{if(!store)return;const next=await store.get();if(life.current===generation){setState(next);setFresh(true);setUnknown(store.pendingCommand?.()??null);setNotice("Confirmed shared state loaded.");}});}
 // A stale D connection locks writes immediately. Refresh the authoritative F state
 // independently because F commands have their own version, not the D snapshot version.
 useEffect(()=>{setFresh(false);if(!store||disabled)return;let alive=true,pending=false,last=0,epoch=0;
  const generation=life.current,operation=commandEpoch;
  const canPoll=ownerForeground;
  async function poll(){if(!alive||pending||active.current||!canPoll())return;pending=true;const observed=epoch,operationEpoch=operation.current;try{
   const next=await store!.get();
   if(alive&&life.current===generation&&observed===epoch&&operationEpoch===operation.current&&!active.current&&canPoll()){last=Date.now();setState(old=>!old||next.version>old.version?next:old);setFresh(true);}
  }catch{if(alive&&life.current===generation&&observed===epoch&&operationEpoch===operation.current&&!active.current){last=0;setFresh(false);onConfirmedState?.(null);}}finally{pending=false;}}
  const clear=()=>{epoch++;last=0;setFresh(false);onConfirmedState?.(null);};
  const timer=window.setInterval(()=>{if(last&&Date.now()-last>=LIVE_LIMITS.leaseMs)clear();void poll();},LIVE_LIMITS.activePollMs);
  const offline=()=>{clear();if(liveNetworkAvailable(service))void poll();};window.addEventListener("offline",offline);window.addEventListener("pagehide",clear);const resume=()=>void poll();window.addEventListener("pageshow",resume);window.addEventListener("online",resume);const visibility=()=>{if(document.visibilityState==="hidden")clear();else void poll();};document.addEventListener("visibilitychange",visibility);
  void poll();
  return()=>{alive=false;window.clearInterval(timer);window.removeEventListener("offline",offline);window.removeEventListener("pagehide",clear);window.removeEventListener("pageshow",resume);window.removeEventListener("online",resume);document.removeEventListener("visibilitychange",visibility);};
 },[store,disabled,ownerForeground,service,onConfirmedState]);
 const trackers=state?.tools.filter((tool):tool is Extract<typeof tool,{kind:"initiative"}>=>tool.kind==="initiative"&&tool.entries.length>0)??[];
 const tracker=trackers.find(tool=>tool.id===initiativeId)??trackers.find(tool=>state?.pinned.includes(tool.id))??trackers[0];
 const handouts=useMemo(()=>state&&fresh&&!state.archived?disclosureView(adventure,state).handouts:[],[state,fresh,adventure]);
 const selectedHandout=handouts.find(h=>h.id===shownHandout),selectedAsset=selectedHandout?.assetIds.includes(imageId)?imageId:"";
 useEffect(()=>{let alive=true;setLoadedImage(null);setImageError(false);if(selectedAsset&&onProjectHandout&&!disabled&&fresh)void loadOwnerAsset(selectedAsset).then(blob=>{if(alive){if(blob.size>4*1024*1024)setImageError(true);else setLoadedImage({id:selectedAsset,blob})}},()=>{if(alive)setImageError(true)});return()=>{alive=false}},[selectedAsset,selectedHandout?.id,onProjectHandout,disabled,fresh,loadOwnerAsset]);
 useEffect(()=>{onProjectHandout?.(!disabled&&fresh&&selectedHandout?{id:selectedHandout.id,title:selectedHandout.title,text:selectedHandout.text,...(loadedImage&&loadedImage.id===selectedAsset?{image:loadedImage.blob,imageKey:loadedImage.id}:{})}:null);return()=>onProjectHandout?.(null)},[onProjectHandout,disabled,fresh,selectedHandout,loadedImage,selectedAsset]);
 return <section className="sc-f-shell" aria-label="Shared session tools">
 {initiativeTarget&&tracker&&createPortal(<section className="sc-live-initiative" aria-label="Floating initiative tracker"><div className="sc-live-initiative-head"><strong>Initiative</strong>{trackers.length>1&&<select aria-label="Active initiative tracker" value={tracker.id} onChange={e=>setInitiativeId(e.currentTarget.value)}>{trackers.map(tool=><option key={tool.id} value={tool.id}>{state?.configs.find(c=>c.id===tool.id)?.label??tool.id}</option>)}</select>}<span>Round {tracker.round}</span><IconButton label="Previous initiative turn" icon="back" disabled={disabled||busy||!!unknown||!fresh} onClick={()=>void send({kind:"initiative-step",id:tracker.id,direction:-1})}/><IconButton label="Next initiative turn" icon="next" disabled={disabled||busy||!!unknown||!fresh} onClick={()=>void send({kind:"initiative-step",id:tracker.id,direction:1})}/><IconButton label={initiativeFold?"Expand initiative":"Collapse initiative"} icon="chevron" aria-pressed={initiativeFold} onClick={()=>setInitiativeFold(v=>!v)}/></div>{initiativeFold?<strong className="sc-live-initiative-current">{tracker.entries[tracker.turn]?.label??"No active turn"}</strong>:<div className="sc-live-initiative-order">{tracker.entries.map((entry,i)=><div key={entry.id} data-current={i===tracker.turn} aria-current={i===tracker.turn?"step":undefined}><span>{entry.initiative}</span><strong>{entry.label}</strong></div>)}</div>}{!fresh&&<span className="sc-meta">Read only · reconnecting</span>}</section>,initiativeTarget)}
 {onProjectHandout&&<section className="sc-live-handout-control"><h3>Projection handout</h3><ChoiceField label="Published handout" value={selectedHandout?.id??""} options={[{value:"",label:"Map"},...handouts.map(h=>({value:h.id,label:h.title}))]} disabled={disabled||!fresh} onChange={id=>{setShownHandout(id);setImageId("")}}/>{selectedHandout&&<><ChoiceField label="Handout image" value={selectedAsset} options={[{value:"",label:"Text only"},...selectedHandout.assetIds.map(id=>({value:id,label:id}))]} disabled={disabled||!fresh} onChange={setImageId}/>{imageError&&<Status tone="error">Image unavailable or exceeds local projection limit (4 MiB).</Status>}<Button onClick={()=>{setShownHandout("");setImageId("")}}>Return to map</Button></>}<p className="sc-meta">Publish a public campaign Handout in Session Tools first.</p></section>}
<div className="sc-f-row">{store&&<IconButton label="Refresh session tools" icon="reset" disabled={busy||disabled} onClick={refresh}/>}</div>
 {!service.tools?<Status>Shared tools are not supported by this service.</Status>:null}{error&&<Status tone="error">{error}</Status>}{notice&&<p role="status" className="sc-visually-hidden">{notice}</p>}
 {!store||!state?<>{busy?<Status>Opening tools…</Status>:error?<IconButton label="Retry opening tools" icon="reset" disabled={disabled||!service.tools} onClick={()=>void open()}/>:null}</>:<>
 {(disabled||!fresh)&&<Status>Shared tools not confirmed · read only. Reconnect or refresh.</Status>}{unknown&&<Status tone="error"><p>Command result unknown. Resolve the same request before making new changes.</p><Button disabled={busy||disabled} onClick={()=>void execute()}>Retry exact command</Button><p className="sc-meta">The original request ID and version are retained; retrying never creates a second command.</p></Status>}
 <ChoiceField label="Interaction context" value={selection} options={[{value:"",label:"Global actions"},...targets.map(([value,c])=>({value,label:contextLabel(adventure,c)}))]} disabled={busy||disabled} onChange={setSelection}/>
 <ToolsContent adventure={adventure} state={state} context={locationContext} disabled={disabled||busy||!!unknown||!fresh} send={send} party={party} remote allowRemoteAssets={imageSupport} loadAsset={imageSupport&&!disabled&&fresh?loadOwnerAsset:undefined}/>
 <details><summary>Tools backup</summary><Button icon="download" disabled={busy||disabled} onClick={()=>void run(async generation=>{const bytes=await store.exportBackup();if(life.current!==generation)return;requestDownload(new Blob([Uint8Array.from(bytes).buffer],{type:"application/json"}),"session-companion-live-tools-backup.json");setNotice("Tools backup download requested. Keep the D session backup and exact adventure separately.");})}>Export shared tools backup</Button></details></>}
 {file&&<ConfirmDialog title="Restore shared tools into this fresh session?" confirmLabel="Restore shared tools" pending={busy} confirmDisabled={disabled} onCancel={()=>setFile(null)} onConfirm={()=>void open(file)}><p>The authority checks the exact source digest and requires an uninitialized session. Existing shared tools are never replaced.</p></ConfirmDialog>}
 </section>;
}
/** A guest receives only the validated disclosure DTO, never the source or private state. */
export function RemoteGuestDisclosure({service,sessionId,retryImages=true}:{service:LiveService;sessionId:string;retryImages?:boolean}){
 const initial:RemoteDisclosureState={status:"connecting",disclosure:null};
 const [bound,setBound]=useState<{service:LiveService;sessionId:string;state:RemoteDisclosureState}>(()=>({service,sessionId,state:initial}));
 const state=bound.service===service&&bound.sessionId===sessionId?bound.state:initial;
 const scope=useRef({service,sessionId});scope.current={service,sessionId};
 const latest=useRef<RemoteDisclosureState>(initial),actor=useRef<string|null>(null),generation=useRef(0);
 const imageSupport=supportsPublishedImages(service);
 const images=useMemo(()=>createPublishedImageLoader(service,sessionId),[service,sessionId]);
 const loadGuestAsset=useCallback((id:string)=>{
  const token=generation.current,uid=actor.current;
  if(!uid)return Promise.reject(Error("Image not authorized"));
  return images(id,uid,()=>generation.current===token&&actor.current===uid&&scope.current.service===service&&scope.current.sessionId===sessionId&&foreground(service)&&latest.current.status==="confirmed"&&latest.current.disclosure?.handouts.some(h=>h.assetIds.includes(id))===true);
 },[images,service,sessionId]);
 useEffect(()=>{
  let alive=true;const token=++generation.current;actor.current=null;
  let connection:ReturnType<typeof createRemoteDisclosureConnection>|undefined;let unsub:(()=>void)|undefined;
  const update=(next:RemoteDisclosureState)=>{if(alive&&token===generation.current){latest.current=next;setBound({service,sessionId,state:next});}};
  update({status:"connecting",disclosure:null});
  const clear=()=>update({status:"unavailable",disclosure:null});
  void service.identity().then(identity=>{if(!alive)return;if(!identity||!identity.anonymous||!service.tools){clear();return;}actor.current=identity.uid;connection=createRemoteDisclosureConnection(service,sessionId,identity.uid);unsub=connection.subscribe(update);connection.start();}).catch(clear);
  return()=>{alive=false;generation.current++;actor.current=null;latest.current={status:"closed",disclosure:null};unsub?.();connection?.close();};
 },[service,sessionId]);
 if(state.status!=="confirmed"||!state.disclosure||(!state.disclosure.handouts.length&&!state.disclosure.clocks.length))return null;
 return <section className="sc-f-shared-disclosure" aria-label="Published session tools"><h2>Published session tools</h2><DisclosurePreview data={state.disclosure} remote retryImages={retryImages} loadAsset={imageSupport?loadGuestAsset:undefined}/></section>;
}
