import {useCallback,useEffect,useRef,useState} from "react";
import {Button,IconButton,Status} from "../ui";
import {hostOwnerPlayUrl,parseHostLaunchConfig,probeHost,type HostPlayIntent,type HostReadiness} from "./host-launch-contract";
const config=parseHostLaunchConfig(import.meta.env.VITE_SC_HOST_ENTRY_URL,import.meta.env.VITE_SC_HOST_DISCOVERY_URL,import.meta.env.VITE_SC_HOST_DOWNLOAD_URL);
export function hostLaunchMode():"entry"|"owner"|"guest"|"preview" {
 if(!config)return "preview";
 if(location.origin===config.entry.origin&&location.pathname===config.entry.pathname)return "entry";
 if(location.origin===config.discovery.origin)return "owner";
 return "guest";
}
type ViewState=HostReadiness|{state:"checking"}|{state:"launching"};
type Pending={intent?:HostPlayIntent;deadline:number};
export function useHostLaunch(){
 const mode=hostLaunchMode(),[state,setState]=useState<ViewState>({state:"checking"}),[attempt,setAttempt]=useState(0);
 const pending=useRef<Pending|null>(null),latest=useRef<ViewState>(state),[requested,setRequested]=useState<HostPlayIntent|null>(null);
 latest.current=state;
 const open=useCallback((ready:Extract<HostReadiness,{state:"ready"}>,intent?:HostPlayIntent)=>{location.assign(hostOwnerPlayUrl(ready.ownerUrl,intent))},[]);
 useEffect(()=>{
  if(mode!=="entry"||!config)return()=>{pending.current=null};
  const selected=config;let alive=true,timer:number|undefined,timeout:number|undefined,controller:AbortController|null=null;
  async function check(){if(!alive)return;controller?.abort();const current=new AbortController();controller=current;
   const deadline=window.setTimeout(()=>current.abort(),2200);timeout=deadline;
   const result=await probeHost(selected,current.signal);
   window.clearTimeout(deadline);if(!alive||controller!==current)return;
   const request=pending.current;
   if(result.state==="ready"){pending.current=null;setState(result);if(request&&Date.now()<request.deadline){setRequested(null);open(result,request.intent);}return;}
   if(result.state==="incompatible"){pending.current=null;setState(result);return;}
   if(request&&Date.now()<request.deadline){setState({state:"launching"});timer=window.setTimeout(()=>void check(),700);return;}
   pending.current=null;setState(result);if(result.state==="starting")timer=window.setTimeout(()=>void check(),1400);
  }
  const wake=()=>{if(document.visibilityState!=="hidden"){if(timer!==undefined)window.clearTimeout(timer);void check()}};
  void check();window.addEventListener("focus",wake);document.addEventListener("visibilitychange",wake);
  return()=>{alive=false;controller?.abort();if(timer!==undefined)window.clearTimeout(timer);if(timeout!==undefined)window.clearTimeout(timeout);window.removeEventListener("focus",wake);document.removeEventListener("visibilitychange",wake)};
 },[mode,attempt,open]);
 useEffect(()=>()=>{pending.current=null},[]);
 function begin(intent?:HostPlayIntent){
  if(mode!=="entry"||!config)return;
  const current=latest.current;if(current.state==="incompatible")return;
  const selection=intent??requested;setRequested(selection??null);
  pending.current={...(selection?{intent:{...selection}}:{}),deadline:Date.now()+(current.state==="ready"?5000:25000)};
  setState({state:"launching"});
  // Synchronous user gesture. Dispatch is not evidence that the protocol handler exists.
  if(current.state!=="ready")try{location.href="sessioncompanion://start"}catch{/* bounded readiness probe decides */}
  setAttempt(n=>n+1);
 }
 function retry(){if(mode!=="entry")return;setState({state:pending.current?"launching":"checking"});setAttempt(n=>n+1)}
 function cancel(){pending.current=null;setRequested(null);setState({state:"checking"});setAttempt(n=>n+1)}
 return {mode,state,begin,retry,cancel,requested,download:config?.download?.href??null};
}
export function HostLaunchPanel({launch,compact=false}:{launch:ReturnType<typeof useHostLaunch>;compact?:boolean}){
 if(launch.mode!=="entry")return null;
 const {state}=launch.state,busy=state==="checking"||state==="launching"||state==="starting";
 return <section className="sc-panel sc-host-launch" aria-label="Session Companion Host">
  {!compact&&<h2>Session Companion Host</h2>}
  <div className="sc-actions">
   {state==="ready"?<Button icon="play" variant="primary" onClick={()=>launch.begin()}>{launch.requested?"Continue selected campaign":"Open local workspace"}</Button>:state==="launching"?<><Status>Starting Host…</Status><IconButton label="Cancel Host launch" icon="close" onClick={launch.cancel}/></>:state==="checking"?<Status>Checking Host…</Status>:state==="starting"?<Status>Host is starting…</Status>:state==="incompatible"?<Status tone="error">Host update required.</Status>:<><Button icon="play" variant="primary" onClick={()=>launch.begin()}>{launch.requested?"Retry selected campaign":"Start local server"}</Button><Status>Host not reachable. Install it once, or allow the browser’s local network request.</Status></>}
   {launch.requested&&state!=="launching"&&<IconButton label="Clear selected campaign" icon="close" onClick={launch.cancel}/>}
   {state!=="launching"&&<IconButton label="Check Host again" icon="reset" disabled={state==="checking"} onClick={launch.retry}/>}
   {!busy&&state!=="ready"&&(launch.download?<a href={launch.download} rel="noreferrer">Download Host</a>:<span className="sc-meta">Host download not available in this build.</span>)}
  </div>
 </section>;
}
export function HostEntryPanel(){const launch=useHostLaunch();return <HostLaunchPanel launch={launch}/>;}
