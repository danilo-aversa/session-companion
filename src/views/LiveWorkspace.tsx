import {useDMNavigationLock} from "../app/dm-navigation";
import {hostLaunchMode,HostEntryPanel} from "../app/host-launch";
import { useEffect,useRef,useState } from "react";
import type { LiveConfig,LiveService,Identity } from "../domain/live/contracts";
import { validateLiveConfig } from "../domain/live/validate";
import { type LiveRoute,takeInviteFragment,inviteLink } from "../app/live-router";
import { openLiveService,loadLiveConfig,saveLiveConfig } from "../data/live-service";
import { diagnosticInviteQrMatrix } from "../domain/live/qr";
const diagnosticInviteLink:typeof inviteLink=invite=>{const url=new URL(inviteLink(invite));url.search="?transport=supabase-diagnostic";return url.href};
import { createLiveConnection } from "../data/live-connection";
import { TextInput, Button,Field,Status,type Theme } from "../ui";
import { LiveShell,LivePanel } from "../ui/live/LivePrimitives";
import { DirectorEntry } from "./live/DirectorEntry";
import { JoinSession,type JoinPrefill } from "./live/JoinSession";
import { ConnectedSession,rememberRoleHint,projectionHint } from "./live/ConnectedSession";
import "../ui/styles.css";
import "../ui/reader.css";
import "../ui/character/character.css";
import "../ui/live/live.css";
import { RemoteProjection } from "./live/RemoteProjection";
import { BrowserHostWorkspace } from "./live/BrowserHostWorkspace";

export interface LiveWorkspaceProps{route:LiveRoute;onNavigate:(r:LiveRoute)=>void;onBack:()=>void;theme:Theme}

function ConfigForm({initial,onSave,onBack}:{initial:LiveConfig|null;onSave:(config:LiveConfig)=>void;onBack:()=>void}){
 const [url,setUrl]=useState(initial?.url??""),[key,setKey]=useState(initial?.publishableKey??""),[error,setError]=useState(false);
 function save(){try{const config=validateLiveConfig({url:url.trim(),publishableKey:key.trim()});setError(false);onSave(config);}catch{setError(true);}}
 return <div className="sc-d-join"><LivePanel title="Connect live service">
  <p className="sc-meta">Use the same approved service on each device. Local preparation does not require configuration or sign-in.</p>
  {error&&<Status tone="error">Enter an HTTPS origin (HTTP loopback for local testing) and a publishable or legacy anon key. Never enter a service-role key.</Status>}
  <div className="sc-d-form"><Field label="Service URL"><TextInput type="url" autoComplete="off" spellCheck={false} value={url} maxLength={2048} onChange={e=>setUrl(e.currentTarget.value)}/></Field><Field label="Publishable key"><TextInput type="password" autoComplete="off" spellCheck={false} value={key} maxLength={4096} onChange={e=>setKey(e.currentTarget.value)}/></Field><Button variant="primary" disabled={!url.trim()||!key.trim()} onClick={save}>Connect service</Button><Button onClick={onBack}>Return to local preparation</Button></div>
 </LivePanel></div>;
}
export function LiveWorkspace(props:LiveWorkspaceProps){
 const mode=hostLaunchMode(),legacy=mode!=="guest"&&new URLSearchParams(location.search).get("transport")==="supabase-diagnostic";
 if(legacy)return <LegacyLiveWorkspace {...props}/>;
 if(mode==="entry"&&props.route.page!=="live-join"&&!(props.route.page==="live-session"&&props.route.audience==="guest"))return <LiveShell theme={props.theme} role="Live sessions" state="local-required" dm={props.route.page==="live-entry"} onExit={props.onBack}><HostEntryPanel/></LiveShell>;
 return <BrowserHostWorkspace {...props}/>;
}
function LegacyLiveWorkspace({route,onNavigate,onBack,theme}:LiveWorkspaceProps){
 const [config,setConfig]=useState<LiveConfig|null>(loadLiveConfig);
 const [configured,setConfigured]=useState(()=>!!loadLiveConfig());
 const [service,setService]=useState<LiveService|null>(null),[identity,setIdentity]=useState<Identity|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 // Consume once after mount, before opening the service. Secrets stay in memory.
 const [prefill,setPrefill]=useState<JoinPrefill|null>(null);
 const [joinGeneration,setJoinGeneration]=useState(0);
 const [entryBusy,setEntryBusy]=useState(false);
 useDMNavigationLock(route.page==="live-entry"&&entryBusy);
 const routeRef=useRef(route);routeRef.current=route;
 useEffect(()=>{
  if(route.page==="live-join"){
   const invite=takeInviteFragment();if(invite){history.replaceState(null,"",location.pathname+"?transport=supabase-diagnostic#/live/join");setPrefill(invite);setJoinGeneration(v=>v+1);}
  }else setPrefill(null);
 },[route]);
 useEffect(()=>{
  let alive=true;let opened:LiveService|undefined;
  setService(null);setIdentity(null);setError(false);setLoading(!!config&&configured);
  if(!config||!configured)return;
  void (async()=>{
   try{opened=await openLiveService(config);const user=await opened.identity();if(!alive){opened.close();return;}setIdentity(user);setService(opened);}
   catch{if(alive)setError(true);opened?.close();}
   finally{if(alive)setLoading(false);}
  })();
  return()=>{alive=false;opened?.close();};
 },[config,configured,retry]);
 function save(next:LiveConfig){try{saveLiveConfig(next);}catch{/* Still use current in-memory configuration. */}setConfig(next);setConfigured(true);}
 function exit(){if(entryBusy)return;setPrefill(null);if(routeRef.current.page==="live-session")onNavigate({page:identity?.anonymous?"live-join":"live-entry"});else onBack();}
 const onSession=(sessionId:string)=>{setPrefill(null);onNavigate({page:"live-session",sessionId,audience:"owner"});};
 if(route.page==="live-session"&&projectionHint(route.sessionId)&&(!configured||!config||loading||!service))return <RemoteProjection dto={null} confirmed={false}/>;
 if(!configured||!config)return <LiveShell dm={route.page==="live-entry"} theme={theme} role="Live setup" state="unconfigured"><ConfigForm initial={config} onSave={save} onBack={onBack}/></LiveShell>;
 if(loading||!service)return <LiveShell dm={route.page==="live-entry"} theme={theme} role="Live session" state={error?"offline":"connecting"} onExit={onBack}>{error?<Status tone="error"><p>Unable to connect to the configured service.</p><div className="sc-actions"><Button onClick={()=>setRetry(v=>v+1)}>Retry connection</Button><Button disabled={entryBusy} onClick={()=>setConfigured(false)}>Service settings</Button></div></Status>:<Status>Connecting…</Status>}</LiveShell>;
 if(route.page==="live-session")return <ConnectedSession key={route.sessionId} service={service} sessionId={route.sessionId} createConnection={createLiveConnection} theme={theme} onExit={exit} inviteLink={diagnosticInviteLink} qrMatrix={diagnosticInviteQrMatrix}/>;
 return <LiveShell dm={route.page==="live-entry"} theme={theme} role={route.page==="live-join"?"Pair device":"Live sessions"} state="online" onExit={exit} exitDisabled={entryBusy}>
  {route.page==="live-join"?<JoinSession key={joinGeneration} service={service} identity={identity} prefill={prefill} onIdentity={setIdentity} onActivity={setEntryBusy} onPaired={(sessionId,capability)=>{rememberRoleHint(sessionId,capability);setPrefill(null);onNavigate({page:"live-session",sessionId,audience:"guest"});}}/>:
  <DirectorEntry service={service} identity={identity} onIdentity={setIdentity} onSession={onSession} onActivity={setEntryBusy} onJoin={()=>onNavigate({page:"live-join"})}/>}
  <footer className="sc-footer"><span>Local preparation remains available without the online service.</span>{!identity&&<Button onClick={()=>setConfigured(false)}>Service settings</Button>}</footer>
 </LiveShell>;
}
