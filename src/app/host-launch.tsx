import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from "react";
import {Button,IconButton,Status,ConfirmDialog} from "../ui";
import {hostOwnerPlayUrl,hostDownloadLink,compatibleHostCandidate,readHostIncoming,cleanHostIncoming,hostPlayHash,type HostIncoming,type HostPlayIntent} from "./host-launch-contract";
import {PUBLIC_APP,isNativeHostOrigin,currentNativeGuestRoute,probeNativeHost,launchNativeHost,type NativeHostProbe,type NativeHostReadiness} from "../data/native-host";
import {directoryStatus,directorySelectionIdentity,handoffSelectedDirectoryToNativeHost,consumeNativeHostHandoff} from "../data/directory-repository";
import {useDMNavigationLock} from "./dm-navigation";
import {useShellUpdate} from "./offline";
const download=hostDownloadLink(import.meta.env.VITE_SC_HOST_DOWNLOAD_URL);
const expectedCandidate:unknown=import.meta.env.VITE_SC_BUILD_CANDIDATE;
export function hostLaunchMode():"entry"|"owner"|"guest"|"preview" {
 if(isNativeHostOrigin())return "owner";
 if(location.origin+location.pathname===PUBLIC_APP)return currentNativeGuestRoute()?"guest":"entry";
 return "preview";
}
type ViewState=NativeHostProbe|{state:"checking"|"launching"|"reviewing"|"confirming"|"transferring"}|{state:"error";message:string};
type Pending={intent?:HostPlayIntent;identity:string;deadline:number;route:string};
type Review={ready:NativeHostReadiness;request:Pending;folder:string;identity:string};
type IncomingState="none"|"pending"|"verifying"|"failed";
type AutoPlay={identity:string;play:HostPlayIntent};
type Launch={mode:ReturnType<typeof hostLaunchMode>;state:ViewState;busy:boolean;begin:(intent?:HostPlayIntent)=>void;retry:()=>void;cancel:()=>void;requested:HostPlayIntent|null;download:string|null;incomingState:IncomingState;incomingError:string|null;verifyIncoming:(force?:boolean)=>Promise<void>;skipIncoming:()=>void;autoPlay:HostPlayIntent|null;takeAutoPlay:()=>boolean;openLocalManually:()=>void;confirmLocalHost:()=>Promise<void>;reloadLocalAssets:()=>void};
const Context=createContext<Launch|null>(null);
export function useHostLaunch(){const launch=useContext(Context);if(!launch)throw Error("Host launch provider unavailable");return launch;}
/** App-lifetime operation: directory transfer intentionally invalidates the old
 * repository and unmounts Library/DirectoryGate. Never tie navigation to those views. */
export function HostLaunchProvider({children,enabled,routeHash,onSanitize}:{children:ReactNode;enabled:boolean;routeHash:string;onSanitize:(hash:string)=>void}){
 const mode=hostLaunchMode(),[state,setState]=useState<ViewState>({state:"checking"}),[attempt,setAttempt]=useState(0),[requested,setRequested]=useState<HostPlayIntent|null>(null),[review,setReview]=useState<Review|null>(null);
 const pending=useRef<Pending|null>(null),phase=useRef<ViewState>(state),running=useRef(false),serial=useRef(0),lastRoute=useRef(routeHash);
 const incomingRef=useRef<HostIncoming|null>(mode==="owner"?readHostIncoming(routeHash):null),[incomingState,setIncomingState]=useState<IncomingState>(()=>incomingRef.current?"pending":"none"),[incomingError,setIncomingError]=useState<string|null>(null);
 const verifying=useRef(false),attemptedIdentity=useRef<string|null>(null),autoRef=useRef<AutoPlay|null>(null),[autoPlay,setAutoPlay]=useState<HostPlayIntent|null>(null);
 function update(next:ViewState){phase.current=next;setState(next)}
 const busy=["launching","reviewing","confirming","transferring"].includes(state.state)||incomingState==="verifying";
 useEffect(()=>{
  const incoming=readHostIncoming(routeHash);
  if(incoming&&location.hash===routeHash){
   const safe=mode==="owner"?cleanHostIncoming(incoming):"#/adventures";
   if(mode==="owner"&&!verifying.current&&incomingRef.current?.nonce!==incoming.nonce){incomingRef.current=incoming;attemptedIdentity.current=null;setIncomingError(null);setIncomingState("pending");autoRef.current=null;setAutoPlay(null);}
   // Strip the one-use capability from browser history immediately. Retain it
   // only in this App instance across the required picker/repository remount.
   history.replaceState(history.state,"",location.pathname+location.search+safe);onSanitize(safe);
  }else{if(incomingRef.current&&routeHash!==cleanHostIncoming(incomingRef.current)&&!verifying.current){incomingRef.current=null;attemptedIdentity.current=null;setIncomingError(null);setIncomingState("none");}if(autoRef.current&&routeHash!==hostPlayHash(autoRef.current.play)){autoRef.current=null;setAutoPlay(null);}}
 },[routeHash,mode,onSanitize]);
 async function verifyIncoming(force=false){
  const claim=incomingRef.current,identity=directorySelectionIdentity();
  if(mode!=="owner"||!claim||!identity||verifying.current||(!force&&attemptedIdentity.current===identity))return;
  attemptedIdentity.current=identity;verifying.current=true;setIncomingState("verifying");setIncomingError(null);
  try{
   const ready=await probeNativeHost();
   if(ready.state!=="ready"||!compatibleHostCandidate(expectedCandidate,ready.host.candidate))throw Error("The installed Host and this local app do not match. Open the updated Host before retrying.");
   if(directorySelectionIdentity()!==identity)throw Error("The data folder changed. Select the transferred folder again.");
   const result=await consumeNativeHostHandoff({nonce:claim.nonce,candidate:ready.host.candidate,play:claim.play});
   if(incomingRef.current!==claim)return;
   incomingRef.current=null;setIncomingState("none");
   if(result.play&&location.hash===hostPlayHash(result.play)){autoRef.current={identity:result.identity,play:result.play};setAutoPlay(result.play);}
   else if(!result.play&&location.hash==="#/host/regrant"){location.hash="#/adventures";}
  }catch(e){if(incomingRef.current===claim){setIncomingError(e instanceof Error?e.message:"Transfer proof not confirmed.");setIncomingState("failed");}}
  finally{verifying.current=false;}
 }
 function skipIncoming(){if(verifying.current)return;incomingRef.current=null;attemptedIdentity.current=null;setIncomingError(null);setIncomingState("none");autoRef.current=null;setAutoPlay(null);}
 function takeAutoPlay(){const value=autoRef.current;autoRef.current=null;setAutoPlay(null);return !!value&&value.identity===directorySelectionIdentity()&&location.hash===hostPlayHash(value.play);}

 useDMNavigationLock(busy);
 function fail(message:string){pending.current=null;setReview(null);update({state:"error",message})}
 function clear(){if(running.current)return;serial.current++;pending.current=null;setRequested(null);setReview(null);update({state:"checking"});setAttempt(n=>n+1)}
 async function prepare(ready:NativeHostReadiness,request:Pending,ticket:number){
  update({state:"reviewing"});
  try{
   const status=await directoryStatus(),identity=directorySelectionIdentity();
   if(ticket!==serial.current||location.hash!==request.route)return;
   if(request.intent&&(!request.identity||request.identity!==identity||status.state!=="ready"))throw Error("The selected campaign folder changed or is not authorized. Reopen it and select Play again.");
   if(status.state==="ready"&&status.name&&identity){setReview({ready,request,folder:status.name,identity});update({state:"confirming"});return;}
   if(status.state!=="unselected"&&status.state!=="unsupported")throw Error("Grant access to the existing data folder before opening the local Host. No data has been moved.");
   if(request.intent)throw Error("The selected campaign folder is not available.");
   location.assign(hostOwnerPlayUrl(ready.appUrl));
  }catch(e){if(ticket===serial.current)fail(e instanceof Error?e.message:"Host launch could not be confirmed.")}
 }
 useEffect(()=>{
  if(lastRoute.current!==routeHash){lastRoute.current=routeHash;if(!running.current&&(pending.current||phase.current.state==="reviewing"||phase.current.state==="confirming"))clear();}
 },[routeHash]);
 useEffect(()=>{
  if(!enabled||(mode!=="entry"&&mode!=="owner"))return;
  let alive=true,timer:number|undefined,controller:AbortController|null=null;
  async function check(){if(!alive||running.current||["reviewing","confirming","transferring"].includes(phase.current.state))return;
   controller?.abort();const current=new AbortController();controller=current;
   const result=await probeNativeHost(current.signal);
   if(!alive||controller!==current||running.current)return;
   const request=pending.current;
   if(result.state==="ready"){
    pending.current=null;
    if(!compatibleHostCandidate(expectedCandidate,result.host.candidate)){update({state:"incompatible"});return;}
    if(mode==="entry"&&request&&Date.now()<request.deadline){void prepare(result.host,request,++serial.current);return;}
    update(result);return;
   }
   if(result.state==="incompatible"){pending.current=null;update(result);return;}
   if(request&&Date.now()<request.deadline){update({state:"launching"});timer=window.setTimeout(()=>void check(),700);return;}
   pending.current=null;update(result);
  }
  const wake=()=>{if(document.visibilityState!=="hidden"&&phase.current.state!=="error"){if(timer!==undefined)window.clearTimeout(timer);void check()}};
  // Recheck local readiness while the Master is visible, even without route changes.
  const watch=mode==="owner"?window.setInterval(()=>{if(document.visibilityState!=="hidden"&&!pending.current&&!running.current&&!verifying.current&&["ready","unreachable","incompatible"].includes(phase.current.state))void check();},5000):undefined;
  const restore=(event:PageTransitionEvent)=>{if(event.persisted&&!running.current){serial.current++;pending.current=null;setReview(null);setRequested(null);update({state:"checking"});setAttempt(n=>n+1)}};
  void check();window.addEventListener("focus",wake);window.addEventListener("pageshow",restore);document.addEventListener("visibilitychange",wake);
  return()=>{alive=false;controller?.abort();if(watch!==undefined)window.clearInterval(watch);if(timer!==undefined)window.clearTimeout(timer);window.removeEventListener("focus",wake);window.removeEventListener("pageshow",restore);document.removeEventListener("visibilitychange",wake)};
 },[enabled,mode,attempt]);
 function begin(intent?:HostPlayIntent){
  if((mode!=="entry"&&mode!=="owner")||!enabled||running.current||pending.current||["incompatible","confirming","reviewing","transferring"].includes(phase.current.state))return;
  if(mode==="owner"&&phase.current.state==="ready")return;
  const selection=mode==="entry"?intent??requested:undefined;setRequested(selection??null);serial.current++;
  pending.current={...(selection?{intent:{...selection}}:{}),identity:directorySelectionIdentity(),route:location.hash,deadline:Date.now()+(phase.current.state==="ready"?5000:25000)};
  const ready=phase.current.state==="ready";
  update({state:"launching"});
  if(!ready)try{launchNativeHost()}catch{/* A confirmed readiness response, not dispatch, decides. */}
  setAttempt(n=>n+1);
 }
 async function confirm(){
  if(!review||running.current||location.hash!==review.request.route)return;running.current=true;update({state:"transferring"});
  try{
   const status=await directoryStatus();
   if(status.state!=="ready"||status.name!==review.folder||directorySelectionIdentity()!==review.identity)throw Error("The selected folder changed. Review it again.");
   const current=await probeNativeHost();
   if(current.state!=="ready"||!compatibleHostCandidate(expectedCandidate,current.host.candidate)||current.host.candidate!==review.ready.candidate)throw Error("The compatible Host is no longer ready. Check it again before transferring.");
   const {stopBrowserHost}=await import("../data/browser-host");await stopBrowserHost();
   if(directorySelectionIdentity()!==review.identity||location.hash!==review.request.route)throw Error("The selected folder or page changed before transfer. Review again.");
   const moved=await handoffSelectedDirectoryToNativeHost({expectedIdentity:review.identity,candidate:review.ready.candidate,play:review.request.intent??null});
   if(moved.target!==review.ready.appUrl)throw Error("Unexpected transfer destination. Reopen the local Host and regrant the transferred folder.");
   // Transfer already committed. Do not attempt to roll back or initialize a replacement.
   if(location.hash===review.request.route)location.assign(hostOwnerPlayUrl(moved.target,review.request.intent,true,moved.nonce));
   else fail("Folder ownership transferred successfully. Open the existing local folder manually; automatic Play was cancelled because you left the page.");
  }catch(e){fail((e instanceof Error?e.message:"Data folder transfer was not confirmed.")+" If ownership has already changed, open the transferred folder manually in the local Host. Do not initialize a replacement.");}
  finally{running.current=false;}
 }
 function retry(){if((mode!=="entry"&&mode!=="owner")||running.current)return;serial.current++;pending.current=null;setReview(null);update({state:"checking"});setAttempt(n=>n+1)}
 async function openLocalManually(){
  if(mode!=="entry"||running.current)return;const route=location.hash;running.current=true;update({state:"reviewing"});
  try{const ready=await probeNativeHost();if(ready.state!=="ready"||!compatibleHostCandidate(expectedCandidate,ready.host.candidate))throw Error("Start the compatible Host before opening the existing local folder.");if(location.hash!==route){fail("Page changed. Open the local workspace again.");return;}location.assign(hostOwnerPlayUrl(ready.host.appUrl,requested??undefined,true));}
  catch(e){fail(e instanceof Error?e.message:"Local Host not confirmed.");}finally{running.current=false;}
 }
 async function confirmLocalHost(){if(mode!=="owner")return;const ready=await probeNativeHost();if(ready.state==="ready"&&compatibleHostCandidate(expectedCandidate,ready.host.candidate)){update(ready);return;}update({state:ready.state==="unreachable"?"unreachable":"incompatible"});throw Error("The compatible local Host is no longer ready. Restart or update it before playing.");}
 async function reloadLocalAssets(){if(mode!=="owner"||running.current||verifying.current)return;const route=location.hash;running.current=true;try{const ready=await probeNativeHost();if(ready.state!=="ready")throw Error("Start the installed Host before reloading.");if("serviceWorker" in navigator){const scope=new URL(import.meta.env.BASE_URL,location.origin).href;const rows=await navigator.serviceWorker.getRegistrations();await Promise.all(rows.filter(r=>r.scope===scope).map(r=>r.unregister()));}if(location.hash===route)location.reload();}catch(e){fail(e instanceof Error?e.message:"Local update could not be opened.");}finally{running.current=false;}}
 const launch:Launch={mode,state,busy,begin,retry,cancel:clear,requested,download,incomingState,incomingError,verifyIncoming,skipIncoming,autoPlay,takeAutoPlay,openLocalManually:()=>void openLocalManually(),confirmLocalHost,reloadLocalAssets:()=>void reloadLocalAssets()};
 return <Context.Provider value={launch}>{children}{review&&<ConfirmDialog title="Move your existing data folder to the local Host?" confirmLabel="Transfer and open Host" pending={state.state==="transferring"} onCancel={clear} onConfirm={()=>void confirm()}><p><strong>{review.folder}</strong></p><p>The old browser authority will stop. The same saved campaigns, characters and sessions will remain in this folder; the public site will no longer write to it. When the local workspace opens, grant access to this same folder once.</p><p>Close other Master tabs before transferring. {review.request.intent?"Your selected campaign will remain selected.":""}</p></ConfirmDialog>}</Context.Provider>;
}
export function HostLaunchPanel({launch,compact=false,disabled=false}:{launch:Launch;compact?:boolean;disabled?:boolean}){
 const shellUpdate=useShellUpdate();
 if(launch.mode!=="entry"&&launch.mode!=="owner")return null;
 const state=launch.state;
 if(launch.mode==="owner"){
  if(state.state==="ready"&&state.host.lanOrigin)return null;
  return <section className="sc-panel sc-host-launch" aria-label="Local Host readiness"><div className="sc-actions">{state.state==="ready"?<Status>Local play ready. No local network interface confirmed; device pairing may be unavailable.</Status>:state.state==="checking"?<Status>Checking installed Host…</Status>:state.state==="launching"?<><Status>Starting installed Host…</Status><IconButton label="Cancel Host launch" icon="close" onClick={launch.cancel}/></>:state.state==="incompatible"?<><Status tone="error">This local app and the installed Host are different versions.</Status><Button icon="reset" disabled={disabled||launch.busy} onClick={launch.reloadLocalAssets}>Reload updated Host</Button></>:<><Status tone="error">Local Host not reachable. Start it again before opening a new session.</Status><Button icon="play" disabled={disabled||launch.busy} onClick={()=>launch.begin()}>Start local server</Button></>}{state.state!=="launching"&&<IconButton label="Check Host again" icon="reset" disabled={disabled||launch.busy||state.state==="checking"} onClick={launch.retry}/>}</div></section>;
 }
 return <section className="sc-panel sc-host-launch" aria-label="Session Companion Host">
  {!compact&&<h2>Session Companion Host</h2>}
  <div className="sc-actions">
   {state.state==="ready"?<><Button icon="play" variant="primary" disabled={disabled} onClick={()=>launch.begin()}>{launch.requested?"Continue selected campaign":"Open local workspace"}</Button>{!state.host.lanOrigin&&<Status>Host ready for local play. Local network not available yet.</Status>}</>:state.state==="launching"?<><Status>Starting Host…</Status><IconButton label="Cancel Host launch" icon="close" onClick={launch.cancel}/></>:state.state==="reviewing"?<Status>Checking existing data folder…</Status>:state.state==="confirming"?<Status>Review the data folder transfer.</Status>:state.state==="transferring"?<Status>Transferring ownership of the existing data folder…</Status>:state.state==="checking"?<Status>Checking Host…</Status>:state.state==="incompatible"?<Status tone="error">{shellUpdate!=="none"?"Site update pending. When not playing, close all Session Companion tabs and reopen the site, then check Host again.":"Compatible Host build required. Update the site and installed Host to the same published version."}</Status>:state.state==="error"?<><Status tone="error">{state.message}</Status><Button icon="reset" disabled={disabled} onClick={launch.retry}>Check Host again</Button><Button disabled={disabled} onClick={launch.openLocalManually}>Open existing local folder manually</Button></>:<><Button icon="play" variant="primary" disabled={disabled} onClick={()=>launch.begin()}>{launch.requested?"Retry selected campaign":"Start local server"}</Button><Status>Host not reachable. Install it once, or allow the browser’s local network request.</Status></>}
   {launch.requested&&!launch.busy&&<IconButton label="Clear selected campaign" icon="close" onClick={launch.cancel}/>}
   {!launch.busy&&state.state!=="error"&&<IconButton label="Check Host again" icon="reset" disabled={state.state==="checking"||disabled} onClick={launch.retry}/>}
   {!launch.busy&&state.state!=="checking"&&state.state!=="ready"&&(launch.download?<a href={launch.download} rel="noreferrer">Download Host</a>:<span className="sc-meta">Host download not available in this build.</span>)}
  </div>
 </section>;
}
export function HostEntryPanel({disabled=false}:{disabled?:boolean}){const launch=useHostLaunch();return <HostLaunchPanel launch={launch} disabled={disabled}/>;}
