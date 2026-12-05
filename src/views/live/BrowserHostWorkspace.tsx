import {useEffect,useRef,useState} from "react";
import {useDMNavigationLock} from "../../app/dm-navigation";
import type {LiveWorkspaceProps} from "../LiveWorkspace";
import type {GuestCapability,SessionSummary} from "../../domain/live/contracts";
import {takeInviteFragment,inviteLink} from "../../app/live-router";
import {inviteQrMatrix} from "../../domain/live/qr";
import {createLiveConnection} from "../../data/live-connection";
import {configuredSignaling,joinOnlineLanInvitation} from "../../data/lan-signaling";
import {currentBrowserHost,currentBrowserGuest,retainBrowserGuest,closeBrowserGuest,startBrowserHost,subscribeBrowserHost} from "../../data/browser-host";
import {chooseDirectory,directoryStatus,requestDirectoryAccess,subscribeDirectory,type DirectoryStatus} from "../../data/directory-repository";
import type {LanGuest,LanHostService} from "../../data/lan-service";
import {Button,IconButton,Field,TextInput,Status} from "../../ui";
import {LiveShell,LivePanel,PairingStatus} from "../../ui/live/LivePrimitives";
import {ConnectedSession,rememberRoleHint,projectionHint} from "./ConnectedSession";
import {RestoreLiveSession} from "./SessionSetup";
import {RemoteProjection} from "./RemoteProjection";
type Prefill={secret:string;capability:GuestCapability};
const message=(e:unknown)=>e instanceof Error?e.message:"Operation could not be confirmed.";
function endpointAvailable(){try{return !!configuredSignaling()}catch{return false}}
function guestHint(id:string){try{const role=localStorage.getItem("sc-live-role-hint:"+id);return role==="player"||role==="reader"||role==="projection"}catch{return false}}
function JoinLan({prefill,onJoined}:{prefill:Prefill|null;onJoined:(guest:LanGuest)=>void}){
 const [token,setToken]=useState(prefill?.secret??""),[name,setName]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[pending,setPending]=useState<LanGuest|null>(null),[status,setStatus]=useState<"pending"|"offline"|"denied"|"revoked"|"expired">("pending");
 const mounted=useRef(false),active=useRef(false),retained=useRef(false),guest=useRef<LanGuest|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(!retained.current)guest.current?.close()}},[]);
 useEffect(()=>{if(!pending)return;let alive=true,timer:ReturnType<typeof setTimeout>|undefined;async function poll(){try{const next=await pending!.service.pairing(pending!.memberId);if(!alive)return;if(next?.status==="approved"){retained.current=true;onJoined(pending!);return}if(!next||next.status==="expired"||next.status==="denied"||next.status==="revoked"){setStatus(next?.status==="denied"?"denied":next?.status==="revoked"?"revoked":"expired");pending!.close();return}setStatus("pending")}catch{if(alive)setStatus("offline")}if(alive)timer=setTimeout(()=>void poll(),1200)}void poll();return()=>{alive=false;if(timer!==undefined)clearTimeout(timer)}},[pending,onJoined]);
 async function pair(){if(active.current)return;active.current=true;setBusy(true);setError(null);try{const joined=await joinOnlineLanInvitation(token.trim().toLowerCase(),name.trim(),configuredSignaling(),prefill?.capability);if(!mounted.current){joined.close();return}guest.current=joined;setToken("");setPending(joined);setStatus("pending")}catch(e){if(mounted.current)setError(message(e))}finally{active.current=false;if(mounted.current)setBusy(false)}}
 function restart(){guest.current?.close();guest.current=null;setPending(null);setToken("");setError(null)}
 return <div className="sc-d-join">{error&&<Status tone="error">{error}</Status>}{!endpointAvailable()?<Status tone="error">Online pairing is unavailable in this build. Ask the Director to use a build with the approved rendezvous service.</Status>:pending?<><PairingStatus state={status}/><Button onClick={restart}>Use another invitation</Button></>:<LivePanel title="Join a live session"><div className="sc-d-form"><Field label="Pairing code"><TextInput autoComplete="off" spellCheck={false} value={token} maxLength={64} disabled={busy} onChange={e=>setToken(e.currentTarget.value)}/></Field>{prefill&&<p className="sc-meta">Device role: {prefill.capability}</p>}<Field label="Device name"><TextInput value={name} maxLength={80} disabled={busy} onChange={e=>setName(e.currentTarget.value)}/></Field><Button variant="primary" icon="check" disabled={busy||!/^[a-f0-9]{64}$/i.test(token.trim())||!name.trim()} onClick={()=>void pair()}>{busy?"Connecting…":"Request pairing"}</Button></div></LivePanel>}</div>
}
function HostEntry({service,onSession,onActivity,onNew}:{service:LanHostService;onSession:(id:string)=>void;onActivity:(busy:boolean)=>void;onNew:()=>void}){
 const [sessions,setSessions]=useState<SessionSummary[]|null>(null),[error,setError]=useState<string|null>(null),[restore,setRestore]=useState(false),[childBusy,setChildBusy]=useState(false);
 useEffect(()=>{onActivity(childBusy);return()=>onActivity(false);},[childBusy,onActivity]);
 useEffect(()=>{let alive=true;void service.list().then(rows=>{if(alive)setSessions(rows)},e=>{if(alive)setError(message(e))});return()=>{alive=false}},[service]);
 const activeSessions=sessions?.filter(s=>s.status==="active"&&Date.parse(s.expiresAt)>Date.now());
 return <div className="sc-d-shell">{error&&<Status tone="error">{error}</Status>}
 <div className="sc-actions"><Button icon="play" variant="primary" disabled={childBusy} onClick={onNew}>Play an adventure</Button>
 <IconButton label={restore?"Close restore":"Restore session backup"} icon={restore?"close":"upload"} disabled={childBusy} aria-expanded={restore} onClick={()=>setRestore(v=>!v)}/></div>
 {restore?<RestoreLiveSession service={service} onCreated={s=>onSession(s.id)} onActivity={setChildBusy}/>:sessions===null?<Status>Loading sessions…</Status>:activeSessions?.length?<ul className="sc-d-member-list sc-saved-sessions" aria-label="Saved sessions">{activeSessions.map(s=><li key={s.id} className="sc-d-member"><strong>{s.title}</strong><IconButton label={"Resume "+s.title} icon="play" variant="primary" onClick={()=>onSession(s.id)}/></li>)}</ul>:<p className="sc-meta">No active sessions</p>}
 </div>
}
export function BrowserHostWorkspace({route,onNavigate,onBack,theme}:LiveWorkspaceProps){
 const [host,setHost]=useState(currentBrowserHost),[guest,setGuest]=useState(currentBrowserGuest),[directory,setDirectory]=useState<DirectoryStatus|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[prefill,setPrefill]=useState<Prefill|null>(null),[joinVersion,setJoinVersion]=useState(0),[childBusy,setChildBusy]=useState(false);
 useDMNavigationLock(route.page==="live-entry"&&(busy||childBusy));
 const mounted=useRef(false),active=useRef(false);
 useEffect(()=>{mounted.current=true;const stop=subscribeBrowserHost(()=>{setHost(currentBrowserHost());setGuest(currentBrowserGuest())});return()=>{mounted.current=false;stop()}},[]);
 const autoStart=useRef(false);
 const guestRoute=route.page==="live-join"||(route.page==="live-session"&&(guest?.sessionId===route.sessionId||guestHint(route.sessionId)));
 useEffect(()=>{if(guestRoute)return;let serial=0,alive=true;const update=()=>{const token=++serial;void directoryStatus().then(value=>{if(alive&&token===serial)setDirectory(value)})};update();const stop=subscribeDirectory(update);return()=>{alive=false;stop()}},[guestRoute]);
 useEffect(()=>{if(route.page==="live-join"){const invitation=takeInviteFragment();if(invitation){setPrefill(invitation);setJoinVersion(v=>v+1)}}else setPrefill(null)},[route]);
 async function perform(task:()=>Promise<unknown>){if(active.current)return;active.current=true;setBusy(true);setError(null);try{await task()}catch(e){if(mounted.current&&!(e instanceof DOMException&&e.name==="AbortError"))setError(message(e))}finally{active.current=false;if(mounted.current)setBusy(false)}}
 useEffect(()=>{
  if(guestRoute||directory?.state!=="ready"){autoStart.current=false;return}
  if(!host&&!busy&&!autoStart.current){autoStart.current=true;void perform(startBrowserHost)}
 },[guestRoute,directory?.state,host,busy]);
 function navigateSession(id:string){onNavigate({page:"live-session",sessionId:id})}
 function join(value:LanGuest){retainBrowserGuest(value);rememberRoleHint(value.sessionId,value.capability);navigateSession(value.sessionId)}
 function exitGuest(){closeBrowserGuest();onNavigate({page:"live-join"})}
 if(route.page==="live-session"&&guest?.sessionId===route.sessionId)return <ConnectedSession key={route.sessionId} service={guest.service} sessionId={route.sessionId} createConnection={createLiveConnection} theme={theme} onExit={exitGuest} inviteLink={inviteLink} qrMatrix={inviteQrMatrix}/>;
 if(route.page==="live-session"&&guestHint(route.sessionId)){if(projectionHint(route.sessionId))return <RemoteProjection dto={null} confirmed={false}/>;return <LiveShell theme={theme} role="Guest" state="offline" onExit={exitGuest}><Status tone="error">The previous browser connection ended. Ask the Director for a new invitation.</Status><Button onClick={exitGuest}>Join again</Button></LiveShell>}
 if(route.page==="live-join")return <LiveShell theme={theme} role="Pair device" state={endpointAvailable()?"connecting":"unconfigured"} onExit={onBack}><JoinLan key={joinVersion} prefill={prefill} onJoined={join}/></LiveShell>;
 if(route.page==="live-session"&&host)return <ConnectedSession key={route.sessionId} service={host} sessionId={route.sessionId} createConnection={createLiveConnection} theme={theme} onExit={()=>onNavigate({page:"live-entry"})} inviteLink={inviteLink} qrMatrix={inviteQrMatrix}/>;
 const ready=directory?.state==="ready";
 return <LiveShell dm={route.page==="live-entry"} theme={theme} role="Live sessions" state={host?"local-host":busy||!directory?"connecting":ready?"local-ready":"local-required"} onExit={onBack} exitDisabled={busy||childBusy}>
 {error&&<Status tone="error">{error}</Status>}
 {host?<HostEntry service={host} onSession={navigateSession} onActivity={setChildBusy} onNew={onBack}/>:busy||!directory?<Status>Opening sessions…</Status>:ready?<IconButton label="Retry opening sessions" icon="reset" disabled={busy} onClick={()=>void perform(startBrowserHost)}/>:directory.state==="unsupported"?<Status tone="error">Open on a desktop browser with folder access.</Status>:<Button variant="primary" icon="library" disabled={busy} onClick={()=>void perform(async()=>{const r=directory.state==="permission"?await requestDirectoryAccess():await chooseDirectory();r.close()})}>{directory.state==="permission"?"Grant folder access":"Choose data folder"}</Button>}
 </LiveShell>
}
