import {useCallback,useContext,useEffect,useRef,useState} from "react";
import {PlayWorkspaceVisibility} from "../../app/play-navigation";
import {useDMNavigationLock} from "../../app/dm-navigation";
import {hostLaunchMode,useHostLaunch,HostLaunchPanel} from "../../app/host-launch";
import {currentNativeGuestRoute} from "../../data/native-host";
import type {LiveWorkspaceProps} from "../LiveWorkspace";
import type {SessionSummary} from "../../domain/live/contracts";
import {takeTableFragment,takePrivateReaderFragment,inviteLink} from "../../app/live-router";
import {inviteQrMatrix} from "../../domain/live/qr";
import {createLiveConnection} from "../../data/live-connection";
import {configuredSignaling,hasTableResume,PlayerResumeUnavailable,TableCredentialRecovery} from "../../data/lan-signaling";
import {currentBrowserHost,currentBrowserGuest,retainBrowserGuest,ensureBrowserGuest,leaveBrowserGuest,startBrowserHost,subscribeBrowserHost,currentActiveBrowserSession,resumeActiveBrowserSession,resumeBrowserSession} from "../../data/browser-host";
import {chooseDirectory,directoryStatus,requestDirectoryAccess,subscribeDirectory,type DirectoryStatus} from "../../data/directory-repository";
import type {LanGuest,LanHostService} from "../../data/lan-service";
import {Button,IconButton,Status} from "../../ui";
import {LiveShell} from "../../ui/live/LivePrimitives";
import {ConnectedSession,rememberRoleHint,projectionHint} from "./ConnectedSession";
import {TableJoin} from "./TableJoin";
import {RemoteProjection} from "./RemoteProjection";
const message=(e:unknown)=>e instanceof Error?e.message:"Operation could not be confirmed.";
function endpointAvailable(){try{return !!configuredSignaling()}catch{return false}}
function guestHint(id:string){try{const role=sessionStorage.getItem("sc-live-role-hint:"+id);if(role==="owner")return false;return role==="player"||role==="reader"||role==="projection"||hasTableResume(id)}catch{return false}}
function HostEntry({service,onSession,onActivity,onNew}:{service:LanHostService;onSession:(id:string)=>void;onActivity:(busy:boolean)=>void;onNew:()=>void}){
 const [sessions,setSessions]=useState<SessionSummary[]|null>(null),[error,setError]=useState<string|null>(null),[childBusy,setChildBusy]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{onActivity(childBusy);return()=>onActivity(false);},[childBusy,onActivity]);
 async function resume(id:string){if(childBusy)return;setChildBusy(true);setError(null);try{const result=await resumeBrowserSession(id);onSession(result.id)}catch(e){setError(message(e))}finally{setChildBusy(false)}}
 useEffect(()=>{let alive=true;setError(null);setSessions(null);void service.list().then(rows=>{if(alive)setSessions(rows)},e=>{if(alive)setError(message(e))});return()=>{alive=false}},[service,retry]);
 const activeSessions=sessions?.filter(s=>s.status==="active"&&Date.parse(s.expiresAt)>Date.now());
 return <div className="sc-d-shell">{error&&<Status tone="error">{error}</Status>}
 <div className="sc-actions"><Button icon="play" variant="primary" disabled={childBusy} onClick={onNew}>Play an adventure</Button>
 </div>
 {sessions===null?(error?<Button icon="reset" onClick={()=>setRetry(n=>n+1)}>Retry saved sessions</Button>:<Status>Loading sessions…</Status>):activeSessions?.length?<ul className="sc-d-member-list sc-saved-sessions" aria-label="Saved sessions">{activeSessions.map(s=><li key={s.id} className="sc-d-member"><strong>{s.title}</strong><IconButton label={"Resume "+s.title} icon="play" variant="primary" disabled={childBusy} onClick={()=>void resume(s.id)}/></li>)}</ul>:<p className="sc-meta">No active sessions</p>}
 </div>
}
export function BrowserHostWorkspace({route,onNavigate,onBack,theme}:LiveWorkspaceProps){
 const launch=useHostLaunch(),visible=useContext(PlayWorkspaceVisibility);
 const [host,setHost]=useState(currentBrowserHost),[activeSession,setActiveSession]=useState(currentActiveBrowserSession),[guest,setGuest]=useState(currentBrowserGuest),[directory,setDirectory]=useState<DirectoryStatus|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[prefill,setPrefill]=useState<string|null>(null),[privateProof,setPrivateProof]=useState<string|null>(null),[joinVersion,setJoinVersion]=useState(0),[childBusy,setChildBusy]=useState(false),[resumeError,setResumeError]=useState(false),[resumeAttempt,setResumeAttempt]=useState(0),[rejoining,setRejoining]=useState(false),[guestClosed,setGuestClosed]=useState(false),[leaving,setLeaving]=useState(false);
 useDMNavigationLock(route.page==="live-entry"&&(busy||childBusy));
 const mounted=useRef(false),active=useRef(false),leavingRef=useRef(false),routeRef=useRef(route);routeRef.current=route;
 useEffect(()=>{mounted.current=true;const stop=subscribeBrowserHost(()=>{setHost(currentBrowserHost());setGuest(currentBrowserGuest());setActiveSession(currentActiveBrowserSession())});return()=>{mounted.current=false;stop()}},[]);
 const autoStart=useRef(false),autoResume=useRef(false),ownerResume=useRef(new Set<string>());
 const guestSession=route.page==="live-session"&&route.audience!=="owner"&&(route.audience==="guest"||hostLaunchMode()==="guest"||guest?.sessionId===route.sessionId||guestHint(route.sessionId))?route.sessionId:null;
 const guestRoute=route.page==="live-join"||!!guestSession;
 const nativeReady=launch.mode!=="owner"||launch.state.state==="ready"||!!host;
 useEffect(()=>{if(guestRoute)return;let serial=0,alive=true;const update=()=>{const token=++serial;void directoryStatus().then(value=>{if(alive&&token===serial)setDirectory(value)},()=>{if(alive&&token===serial)setDirectory({state:"error",name:null,lastSave:null,message:"Folder access unavailable"})})};const focus=()=>{if(document.visibilityState!=="hidden")update()};update();const stop=subscribeDirectory(update);window.addEventListener("focus",focus);document.addEventListener("visibilitychange",focus);return()=>{alive=false;stop();window.removeEventListener("focus",focus);document.removeEventListener("visibilitychange",focus)}},[guestRoute]);
 useEffect(()=>{if(route.page==="live-join"){try{const wasLink=location.hash!=="#/live/join";const privateInvitation=takePrivateReaderFragment();const invitation=privateInvitation?.token??takeTableFragment();if(invitation){setError(null);setPrefill(invitation);setPrivateProof(privateInvitation?.proof??null);setJoinVersion(v=>v+1)}else if(wasLink){setPrefill(null);setPrivateProof(null);setError("Invalid table link. Scan the current QR.")}}catch{setPrefill(null);setPrivateProof(null);setError("Invalid local table link. Scan the current QR.")}}else{setPrefill(null);setPrivateProof(null)}},[route]);
 async function perform(task:()=>Promise<unknown>){if(active.current)return;active.current=true;setBusy(true);setError(null);try{await task()}catch(e){if(mounted.current&&!(e instanceof DOMException&&e.name==="AbortError"))setError(message(e))}finally{active.current=false;if(mounted.current)setBusy(false)}}
 useEffect(()=>{
  if(!visible)return;
  if(guestRoute||!nativeReady||directory?.state!=="ready"){autoStart.current=false;return}
  if(!host&&!busy&&!autoStart.current){autoStart.current=true;void perform(async()=>{await launch.confirmLocalHost();return startBrowserHost()})}
 },[visible,guestRoute,nativeReady,directory?.state,host,busy]);
 const navigateSession=useCallback((id:string)=>onNavigate({page:"live-session",sessionId:id,audience:"owner"}),[onNavigate]);
 const join=useCallback((value:LanGuest)=>{retainBrowserGuest(value);rememberRoleHint(value.sessionId,value.capability);onNavigate({page:"live-session",sessionId:value.sessionId,audience:"guest"})},[onNavigate]);
 const exitGuest=useCallback(()=>{if(leavingRef.current)return;setError(null);if(!guestSession||!hasTableResume(guestSession)&&(!guest||guest.isClosed())){onNavigate({page:"live-join"});return;}leavingRef.current=true;setLeaving(true);void leaveBrowserGuest(guestSession).then(()=>{if(mounted.current)onNavigate({page:"live-join"})}).catch(e=>{if(mounted.current)setError(message(e))}).finally(()=>{leavingRef.current=false;if(mounted.current)setLeaving(false)})},[guestSession,guest,onNavigate]);
 useEffect(()=>{autoResume.current=false;ownerResume.current.clear()},[host]);
 const resumeTarget=route.page==="live-session"&&!guestRoute?route.sessionId:null;
 useEffect(()=>{
  if(!visible||guestRoute||!host||busy)return;
  if(route.page==="live-entry"&&currentActiveBrowserSession()){navigateSession(currentActiveBrowserSession()!);return}
  if(route.page==="live-entry"&&!autoResume.current){autoResume.current=true;void perform(async()=>{const result=await resumeActiveBrowserSession();if(result&&mounted.current&&routeRef.current.page==="live-entry"&&location.hash==="#/live")navigateSession(result.id)})}
  else if(resumeTarget&&currentActiveBrowserSession()!==resumeTarget&&!ownerResume.current.has(resumeTarget)){ownerResume.current.add(resumeTarget);void perform(async()=>{await resumeBrowserSession(resumeTarget)})}
 },[visible,host,guestRoute,route.page,resumeTarget,navigateSession,busy,activeSession]);
 useEffect(()=>{if(!guest){setGuestClosed(false);return}const check=()=>setGuestClosed(guest.isClosed());check();return guest.subscribeClosed(check)},[guest]);
 useEffect(()=>{
  if(!guestSession||guest?.sessionId===guestSession&&!guestClosed||!hasTableResume(guestSession))return;
  let alive=true;
  setRejoining(true);setResumeError(false);setError(null);
  void ensureBrowserGuest(guestSession).then(value=>{if(alive){setGuestClosed(!value);setResumeError(!value)}},e=>{if(alive){setResumeError(true);if(e instanceof PlayerResumeUnavailable||e instanceof TableCredentialRecovery)setError(e.message)}}).finally(()=>{if(alive)setRejoining(false)});
  return()=>{alive=false};
 },[guestSession,guest,guestClosed,resumeAttempt]);
 useEffect(()=>{if(!guestSession||guest?.sessionId===guestSession&&!guestClosed||!hasTableResume(guestSession))return;const retry=()=>{if(document.visibilityState!=="hidden"&&!leavingRef.current)setResumeAttempt(n=>n+1)};window.addEventListener("online",retry);window.addEventListener("focus",retry);return()=>{window.removeEventListener("online",retry);window.removeEventListener("focus",retry)}},[guestSession,guest,guestClosed]);

 if(guestSession&&route.page==="live-session"&&guest?.sessionId===route.sessionId&&!guestClosed&&!guest.isClosed())return <ConnectedSession key={route.sessionId} guest={guest} service={guest.service} sessionId={route.sessionId} createConnection={createLiveConnection} theme={theme} onExit={exitGuest} exitPending={leaving} exitError={error} inviteLink={inviteLink} qrMatrix={inviteQrMatrix}/>;
 if(guestSession){if(projectionHint(guestSession))return <RemoteProjection dto={null} confirmed={false} recovery={!rejoining&&resumeError?<><button type="button" className="sc-projection-retry" onClick={()=>setResumeAttempt(n=>n+1)}>Reconnect projection</button><button type="button" className="sc-projection-retry" onClick={()=>onNavigate({page:"live-join"})}>Use current table link</button></>:undefined}/>;return <LiveShell theme={theme} role="Guest" state={rejoining?"connecting":"offline"} onExit={exitGuest} exitDisabled={leaving||rejoining}>{error&&<Status tone="error">{error}</Status>}<Status tone={resumeError?"error":"info"}>{rejoining?"Reconnecting…":hasTableResume(guestSession)?"Connection unavailable":"No saved device credential. Scan the current table QR."}</Status>{resumeError&&hasTableResume(guestSession)&&<><IconButton label="Retry connection" icon="reset" disabled={leaving||rejoining} onClick={()=>setResumeAttempt(n=>n+1)}/><Button disabled={leaving||rejoining} onClick={()=>onNavigate({page:"live-join"})}>Use current table link</Button></>}</LiveShell>}
 if(route.page==="live-join")return <LiveShell theme={theme} role="Pair device" state={endpointAvailable()?"connecting":"unconfigured"}>{error&&<Status tone="error">{error}</Status>}<TableJoin key={joinVersion} prefill={prefill??(error?null:currentNativeGuestRoute()?.token??null)} privateProof={privateProof} onJoined={join} onInvitation={(token,proof)=>{setPrefill(token);setPrivateProof(proof);setError(null);setJoinVersion(v=>v+1)}}/></LiveShell>;
 if(route.page==="live-session"&&host&&activeSession===route.sessionId)return <ConnectedSession key={route.sessionId} service={host} sessionId={route.sessionId} createConnection={createLiveConnection} theme={theme} onExit={onBack} inviteLink={inviteLink} qrMatrix={inviteQrMatrix}/>;
 if(!nativeReady)return <LiveShell dm={route.page==="live-entry"} theme={theme} role="Live sessions" state="local-required" onExit={onBack}><HostLaunchPanel launch={launch}/></LiveShell>;
 const ready=directory?.state==="ready";
 return <LiveShell dm={route.page==="live-entry"} theme={theme} role="Live sessions" state={busy||!directory?"connecting":ready?"local-ready":"local-required"} onExit={onBack} exitDisabled={busy||childBusy}>
 {error&&<Status tone="error">{error}</Status>}
 {error&&launch.mode==="owner"&&!host&&<Button icon="library" disabled={busy} onClick={()=>{location.hash="#/host/regrant"}}>Open existing local data folder</Button>}
 {host&&route.page==="live-session"?<>{busy?<Status>Opening session…</Status>:error?<div className="sc-actions"><Button icon="reset" onClick={()=>void perform(()=>resumeBrowserSession(route.sessionId))}>Retry session</Button><Button icon="library" onClick={onBack}>Return to Library</Button></div>:<Status>Opening session…</Status>}</>:host?<HostEntry service={host} onSession={navigateSession} onActivity={setChildBusy} onNew={onBack}/>:busy||!directory?<Status>Opening sessions…</Status>:ready?<IconButton label="Retry opening sessions" icon="reset" disabled={busy} onClick={()=>void perform(async()=>{await launch.confirmLocalHost();return startBrowserHost()})}/>:directory.state==="unsupported"?<Status tone="error">Open on a desktop browser with folder access.</Status>:<Button variant="primary" icon="library" disabled={busy} onClick={()=>void perform(async()=>{const r=directory.state==="permission"?await requestDirectoryAccess():await chooseDirectory({existingOnly:route.page==="live-session"||launch.mode==="owner"});r.close()})}>{directory.state==="permission"?"Grant folder access":"Choose existing data folder"}</Button>}
 {launch.mode==="owner"&&!host&&!busy&&directory?.state==="unselected"&&<Button onClick={onBack}>Set up data folder in Library</Button>}
 </LiveShell>
}
