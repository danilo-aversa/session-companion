import { useId, useState, type ReactNode } from "react";
import { Button, IconButton, DraftingField, Status, type Theme } from "..";
import {useDMFrameMounted} from "../../app/dm-navigation";

export type ConnectionState="local-required"|"local-ready"|"local-host"|"online"|"connecting"|"pending"|"denied"|"expired"|"offline"|"conflict"|"revoked"|"ended"|"unconfigured";
const connectionLabel:Record<ConnectionState,string>={"local-required":"Data directory required","local-ready":"Data directory ready","local-host":"Local host active",online:"Connected",connecting:"Connecting",pending:"Awaiting approval",denied:"Request denied",expired:"Invite expired",offline:"Offline · read only",conflict:"Conflict · refresh required",revoked:"Access revoked",ended:"Session ended",unconfigured:"Online service not configured"};
export function ConnectionIndicator({state}:{state:ConnectionState}){
 return <span className="sc-d-connection" data-state={state} role="status">{connectionLabel[state]}</span>;
}
export function LivePanel({title,action,children}:{title:string;action?:ReactNode;children:ReactNode}){
 const id=useId();return <section className="sc-d-panel" aria-labelledby={id}><div className="sc-d-panel-heading"><h2 id={id}>{title}</h2>{action}</div>{children}</section>;
}
export function LiveShell({theme,role,state,children,onExit,exitDisabled=false,dm=false}:{theme:Theme;role:string;state:ConnectionState;children:ReactNode;onExit?:()=>void;exitDisabled?:boolean;dm?:boolean}){
 const framed=useDMFrameMounted()&&dm;
 const actions=<div className="sc-d-inline-actions"><ConnectionIndicator state={state}/>{onExit&&<IconButton label="Back" icon="back" onClick={onExit} disabled={exitDisabled}/>}</div>;
 return <div className={(framed?"sc-dm-view":"sc-theme")+" sc-native-workspace sc-live-workspace"} data-theme={theme}><DraftingField/>{!framed&&<header className="sc-header"><div className="sc-header-inner"><span className="sc-brand-copy">{role}</span>{actions}</div></header>}<main className="sc-main sc-a-main" aria-label={role+" workspace"}>{framed&&<div className="sc-dm-context sc-play-connection">{actions}</div>}{children}</main></div>;
}
export function PairingStatus({state,onRetry,onExit}:{state:Exclude<ConnectionState,"online">;onRetry?:()=>void;onExit?:()=>void}){
 const message:Record<Exclude<ConnectionState,"online">,string>={"local-required":"Authorize a writable data directory to start as Master.","local-ready":"The data directory is ready. Start or resume a local session.","local-host":"The browser is the local authority. Guest invitations require a confirmed pairing service.",connecting:"Checking authorization…",pending:"The Director must approve this device before session data is available.",denied:"This device was not approved.",expired:"Ask the Director for a new invitation.",offline:"The service is unreachable. No changes will be submitted while offline.",conflict:"The confirmed state changed. Refresh before editing.",revoked:"This device no longer has access. A new approved pairing is required.",ended:"The Director ended the session.",unconfigured:"Local preparation is still available. Online sessions require a configured service."};
 return <section className="sc-d-panel" aria-label={connectionLabel[state]}><Status tone={["revoked","denied","expired","conflict"].includes(state)?"error":"info"}>{message[state]}</Status><div className="sc-actions">{onRetry&&<IconButton label="Retry connection" icon="reset" onClick={onRetry}/>}{onExit&&<IconButton label="Exit session" icon="back" onClick={onExit}/>}</div></section>;
}
/** Invite text exists only while owner deliberately opens this panel. No external QR service. */
export function InviteSecret({code,link,expiresAt,matrix}:{code:string;link:string;expiresAt:string;matrix?:readonly (readonly boolean[])[]}){
 const [copied,setCopied]=useState(false);const [failed,setFailed]=useState(false);
 const size=matrix?.length??0;
 const valid=size>=21&&size<=177&&matrix?.every(row=>row.length===size&&row.every(cell=>typeof cell==="boolean"));
 const path=valid?matrix!.flatMap((row,y)=>row.map((cell,x)=>cell?"M"+x+" "+y+"h1v1h-1z":"")).join(""):"";
 return <div className="sc-d-stack" aria-label="Active invitation">
  {valid&&<div className="sc-d-qr"><svg role="img" aria-label="Pairing QR code" viewBox={`-4 -4 ${size+8} ${size+8}`} shapeRendering="crispEdges"><rect x="-4" y="-4" width={size+8} height={size+8} fill="white"/><path d={path} fill="black"/></svg></div>}
  <div><p className="sc-meta">Pairing code</p><p className="sc-d-invite-code">{code}</p></div>
  <p className="sc-meta">Expires {expiresAt}</p>
  <Button icon="file" onClick={()=>{setCopied(false);setFailed(false);if(!navigator.clipboard){setFailed(true);return;}void navigator.clipboard.writeText(link).then(()=>setCopied(true),()=>setFailed(true));}}>Copy invitation link</Button>
  {copied&&<Status>Invitation link copied.</Status>}{failed&&<Status tone="error">Clipboard unavailable. Use the pairing code.</Status>}
  <p className="sc-d-private-warning">Share with the intended device only. Pairing still requires Director approval.</p>
 </div>;
}
