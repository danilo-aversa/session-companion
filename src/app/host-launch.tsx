import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from "react";
import {Button,IconButton,Status,ConfirmDialog} from "../ui";
import {hostOwnerPlayUrl,hostDownloadLink,compatibleHostCandidate,type HostPlayIntent} from "./host-launch-contract";
import {PUBLIC_APP,isNativeHostOrigin,currentNativeGuestRoute,probeNativeHost,launchNativeHost,type NativeHostProbe,type NativeHostReadiness} from "../data/native-host";
import {directoryStatus,directorySelectionIdentity,handoffSelectedDirectoryToNativeHost} from "../data/directory-repository";
import {useDMNavigationLock} from "./dm-navigation";
const download=hostDownloadLink(import.meta.env.VITE_SC_HOST_DOWNLOAD_URL);
const expectedCandidate:unknown=import.meta.env.VITE_SC_BUILD_CANDIDATE;
export function hostLaunchMode():"entry"|"owner"|"guest"|"preview" {
 if(isNativeHostOrigin())return "owner";
 if(location.origin+location.pathname===PUBLIC_APP)return currentNativeGuestRoute()?"guest":"entry";
 return "preview";
}
type ViewState=NativeHostProbe|{state:"checking"|"launching"|"reviewing"|"confirming"|"transferring"}|{state:"error";message:string};
type Pending={intent?:HostPlayIntent;identity:string;deadline:number};
type Review={ready:NativeHostReadiness;request:Pending;folder:string;identity:string};
type Launch={mode:ReturnType<typeof hostLaunchMode>;state:ViewState;busy:boolean;begin:(intent?:HostPlayIntent)=>void;retry:()=>void;cancel:()=>void;requested:HostPlayIntent|null;download:string|null};
const Context=createContext<Launch|null>(null);
export function useHostLaunch(){const launch=useContext(Context);if(!launch)throw Error("Host launch provider unavailable");return launch;}
/** App-lifetime operation: directory transfer intentionally invalidates the old
 * repository and unmounts Library/DirectoryGate. Never tie navigation to those views. */
export function HostLaunchProvider({children,enabled,routeHash}:{children:ReactNode;enabled:boolean;routeHash:string}){
 const mode=hostLaunchMode(),[state,setState]=useState<ViewState>({state:"checking"}),[attempt,setAttempt]=useState(0),[requested,setRequested]=useState<HostPlayIntent|null>(null),[review,setReview]=useState<Review|null>(null);
 const pending=useRef<Pending|null>(null),phase=useRef<ViewState>(state),running=useRef(false),serial=useRef(0),lastRoute=useRef(routeHash);
 function update(next:ViewState){phase.current=next;setState(next)}
 const busy=["launching","reviewing","confirming","transferring"].includes(state.state);
 useDMNavigationLock(busy);
 function fail(message:string){pending.current=null;setReview(null);update({state:"error",message})}
 function clear(){if(running.current)return;serial.current++;pending.current=null;setRequested(null);setReview(null);update({state:"checking"});setAttempt(n=>n+1)}
 async function prepare(ready:NativeHostReadiness,request:Pending,ticket:number){
  update({state:"reviewing"});
  try{
   const status=await directoryStatus(),identity=directorySelectionIdentity();
   if(ticket!==serial.current)return;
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
  if(!enabled||mode!=="entry")return;
  let alive=true,timer:number|undefined,controller:AbortController|null=null;
  async function check(){if(!alive||running.current||["reviewing","confirming","transferring"].includes(phase.current.state))return;
   controller?.abort();const current=new AbortController();controller=current;
   const result=await probeNativeHost(current.signal);
   if(!alive||controller!==current||running.current)return;
   const request=pending.current;
   if(result.state==="ready"){
    pending.current=null;
    if(!compatibleHostCandidate(expectedCandidate,result.host.candidate)){update({state:"incompatible"});return;}
    if(request&&Date.now()<request.deadline){void prepare(result.host,request,++serial.current);return;}
    update(result);return;
   }
   if(result.state==="incompatible"){pending.current=null;update(result);return;}
   if(request&&Date.now()<request.deadline){update({state:"launching"});timer=window.setTimeout(()=>void check(),700);return;}
   pending.current=null;update(result);
  }
  const wake=()=>{if(document.visibilityState!=="hidden"&&phase.current.state!=="error"){if(timer!==undefined)window.clearTimeout(timer);void check()}};
  void check();window.addEventListener("focus",wake);document.addEventListener("visibilitychange",wake);
  return()=>{alive=false;controller?.abort();if(timer!==undefined)window.clearTimeout(timer);window.removeEventListener("focus",wake);document.removeEventListener("visibilitychange",wake)};
 },[enabled,mode,attempt]);
 function begin(intent?:HostPlayIntent){
  if(mode!=="entry"||!enabled||running.current||pending.current||["incompatible","confirming","reviewing","transferring"].includes(phase.current.state))return;
  const selection=intent??requested;setRequested(selection??null);serial.current++;
  pending.current={...(selection?{intent:{...selection}}:{}),identity:directorySelectionIdentity(),deadline:Date.now()+(phase.current.state==="ready"?5000:25000)};
  const ready=phase.current.state==="ready";
  update({state:"launching"});
  if(!ready)try{launchNativeHost()}catch{/* A confirmed readiness response, not dispatch, decides. */}
  setAttempt(n=>n+1);
 }
 async function confirm(){
  if(!review||running.current)return;running.current=true;update({state:"transferring"});
  try{
   const status=await directoryStatus();
   if(status.state!=="ready"||status.name!==review.folder||directorySelectionIdentity()!==review.identity)throw Error("The selected folder changed. Review it again.");
   const current=await probeNativeHost();
   if(current.state!=="ready"||!compatibleHostCandidate(expectedCandidate,current.host.candidate)||current.host.candidate!==review.ready.candidate)throw Error("The compatible Host is no longer ready. Check it again before transferring.");
   const {stopBrowserHost}=await import("../data/browser-host");await stopBrowserHost();
   if(directorySelectionIdentity()!==review.identity)throw Error("The selected folder changed before transfer.");
   const moved=await handoffSelectedDirectoryToNativeHost({expectedIdentity:review.identity,candidate:review.ready.candidate,play:review.request.intent??null});
   if(moved.target!==review.ready.appUrl)throw Error("Unexpected transfer destination. Reopen the local Host and regrant the transferred folder.");
   // Transfer already committed. Do not attempt to roll back or initialize a replacement.
   location.assign(hostOwnerPlayUrl(moved.target,review.request.intent,true,moved.nonce));
  }catch(e){fail(e instanceof Error?e.message:"Data folder transfer was not confirmed. Inspect the selected folder before trying again.");}
  finally{running.current=false;}
 }
 function retry(){if(mode!=="entry"||running.current)return;serial.current++;pending.current=null;setReview(null);update({state:"checking"});setAttempt(n=>n+1)}
 const launch:Launch={mode,state,busy,begin,retry,cancel:clear,requested,download};
 return <Context.Provider value={launch}>{children}{review&&<ConfirmDialog title="Move your existing data folder to the local Host?" confirmLabel="Transfer and open Host" pending={state.state==="transferring"} onCancel={clear} onConfirm={()=>void confirm()}><p><strong>{review.folder}</strong></p><p>The old browser authority will stop. The same saved campaigns, characters and sessions will remain in this folder; the public site will no longer write to it. When the local workspace opens, grant access to this same folder once.</p><p>Close other Master tabs before transferring. {review.request.intent?"Your selected campaign will remain selected.":""}</p></ConfirmDialog>}</Context.Provider>;
}
export function HostLaunchPanel({launch,compact=false,disabled=false}:{launch:Launch;compact?:boolean;disabled?:boolean}){
 if(launch.mode!=="entry")return null;
 const {state}=launch.state;
 return <section className="sc-panel sc-host-launch" aria-label="Session Companion Host">
  {!compact&&<h2>Session Companion Host</h2>}
  <div className="sc-actions">
   {state.state==="ready"?<><Button icon="play" variant="primary" disabled={disabled} onClick={()=>launch.begin()}>{launch.requested?"Continue selected campaign":"Open local workspace"}</Button>{!state.host.lanOrigin&&<Status>Host ready for local play. Local network not available yet.</Status>}</>:state.state==="launching"?<><Status>Starting Host…</Status><IconButton label="Cancel Host launch" icon="close" onClick={launch.cancel}/></>:state.state==="reviewing"?<Status>Checking existing data folder…</Status>:state.state==="confirming"?<Status>Review the data folder transfer.</Status>:state.state==="transferring"?<Status>Transferring ownership of the existing data folder…</Status>:state.state==="checking"?<Status>Checking Host…</Status>:state.state==="incompatible"?<Status tone="error">Compatible Host build required. Update the site and installed Host to the same published version.</Status>:state.state==="error"?<><Status tone="error">{state.message}</Status><Button icon="reset" disabled={disabled} onClick={launch.retry}>Check Host again</Button></>:<><Button icon="play" variant="primary" disabled={disabled} onClick={()=>launch.begin()}>{launch.requested?"Retry selected campaign":"Start local server"}</Button><Status>Host not reachable. Install it once, or allow the browser’s local network request.</Status></>}
   {launch.requested&&!launch.busy&&<IconButton label="Clear selected campaign" icon="close" onClick={launch.cancel}/>}
   {!launch.busy&&state.state!=="error"&&<IconButton label="Check Host again" icon="reset" disabled={state.state==="checking"||disabled} onClick={launch.retry}/>}
   {!launch.busy&&state.state!=="checking"&&state.state!=="ready"&&(launch.download?<a href={launch.download} rel="noreferrer">Download Host</a>:<span className="sc-meta">Host download not available in this build.</span>)}
  </div>
 </section>;
}
export function HostEntryPanel({disabled=false}:{disabled?:boolean}){const launch=useHostLaunch();return <HostLaunchPanel launch={launch} disabled={disabled}/>;}
