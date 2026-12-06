import {useEffect,useState,useSyncExternalStore} from "react";
import {currentTableAdmission,subscribeTableAdmission,ensureTableAdmission} from "../../data/browser-host";
import {tableLink,privateReaderLink} from "../../app/live-router";
import {hostLaunchMode,useHostLaunch} from "../../app/host-launch";
import {inviteQrMatrix} from "../../domain/live/qr";
import {IconButton,Status} from "../../ui";
/** The lobby belongs to the actual browser host, not this panel. Closing
 * or switching the view cannot cancel its QR or admitted peers. */
export function TableAdmissionPanel({sessionId,active,online,disabled,onRotate,projected=false,onProject}:{projected?:boolean;onProject?:((value:boolean)=>void)|undefined;sessionId:string;active:boolean;online:boolean;disabled:boolean;onRotate:()=>void}){
 const admission=useSyncExternalStore(subscribeTableAdmission,currentTableAdmission,()=>null);
 const state=admission?.sessionId===sessionId?admission:null;
 const [matrix,setMatrix]=useState<{link:string;rows:readonly (readonly boolean[])[]}|null>(null),[expired,setExpired]=useState(false),[copyError,setCopyError]=useState<"table"|"reader"|null>(null),[copied,setCopied]=useState(false),[proofOpen,setProofOpen]=useState(false),[privateMatrix,setPrivateMatrix]=useState<{link:string;rows:readonly (readonly boolean[])[]}|null>(null),[privateError,setPrivateError]=useState(false),[qrError,setQrError]=useState(false),[qrAttempt,setQrAttempt]=useState(0);
 const token=state?.status==="ready"?state.token:undefined,expires=state?.expiresAt;
 const launch=useHostLaunch();
 const native=hostLaunchMode()==="owner",reachable=native?launch.state.state==="ready"&&!!launch.state.host.lanOrigin:online;
 // The Dev bridge generates the exact pinned local QR only when the real Host route is ready.
 const link=(()=>{if(!token)return null;try{return tableLink(token)}catch{return null}})();
 useEffect(()=>{if(active&&reachable&&!state)void ensureTableAdmission(sessionId)},[active,reachable,sessionId,state]);
 useEffect(()=>{setExpired(false);if(!expires)return;const duration=Date.parse(expires)-Date.now();if(duration<=0){setExpired(true);return;}const timer=window.setTimeout(()=>setExpired(true),duration);return()=>window.clearTimeout(timer)},[expires]);
 useEffect(()=>{setProofOpen(false);setCopyError(null);setCopied(false)},[link,state?.readerProof,active,reachable]);
 useEffect(()=>{let alive=true;setMatrix(null);setQrError(false);if(link)void inviteQrMatrix(link).then(rows=>{if(alive)setMatrix({link,rows})},()=>{if(alive)setQrError(true)});return()=>{alive=false}},[link,qrAttempt]);
 const privateLink=(()=>{if(!proofOpen||!link||!token||!state?.readerProof)return null;try{return privateReaderLink(token,state.readerProof)}catch{return null}})();
 useEffect(()=>{let alive=true;setPrivateMatrix(null);setPrivateError(false);if(privateLink)void inviteQrMatrix(privateLink).then(rows=>{if(alive)setPrivateMatrix({link:privateLink,rows})},()=>{if(alive)setPrivateError(true)});return()=>{alive=false}},[privateLink,qrAttempt]);
 const ready=active&&reachable&&!expired&&!!link&&!!expires&&Date.parse(expires)>Date.now();
 const rows=matrix?.link===link?matrix?.rows:undefined,size=rows?.length??0;
 const path=rows?.flatMap((row,y)=>row.map((cell,x)=>cell?"M"+x+" "+y+"h1v1h-1z":"")).join("")??"";
 const privateRows=privateMatrix?.link===privateLink?privateMatrix?.rows:undefined,privateSize=privateRows?.length??0;
 const privatePath=privateRows?.flatMap((row,y)=>row.map((cell,x)=>cell?"M"+x+" "+y+"h1v1h-1z":"")).join("")??"";
 async function copy(value:string,kind:"table"|"reader"="table"){setCopied(false);try{await navigator.clipboard.writeText(value);setCopyError(null);setCopied(true)}catch{setCopyError(kind)}}
 useEffect(()=>{const hide=()=>{if(document.visibilityState!=="visible"){setProofOpen(false);setCopyError(null);setCopied(false)}};document.addEventListener("visibilitychange",hide);return()=>document.removeEventListener("visibilitychange",hide)},[]);
 return <section className="sc-d-panel" aria-label="Table QR">
  {!active?<Status>Session ended</Status>:!reachable?<div className="sc-play-table-actions"><Status>{native?"Local Host network not confirmed. Master play remains available.":"Offline · pairing unavailable"}</Status>{native&&<><IconButton label="Check local Host" icon="reset" disabled={launch.busy} onClick={launch.retry}/>{launch.state.state==="unreachable"&&<IconButton label="Start local server" icon="play" disabled={launch.busy||disabled} onClick={()=>launch.begin()}/>}</>}</div>:expired?<div className="sc-play-table-actions"><Status tone="error">Table link expired</Status><IconButton label="Replace expired QR" icon="reset" disabled={disabled} onClick={onRotate}/></div>:state?.status==="error"?<div className="sc-play-table-actions"><Status tone="error">Pairing unavailable</Status><IconButton label="Retry pairing" icon="reset" disabled={disabled} onClick={()=>void ensureTableAdmission(sessionId)}/></div>:native&&state?.status==="ready"&&!link?<div className="sc-play-table-actions"><Status tone="error">No confirmed local table route. The Master can still play locally.</Status><IconButton label="Replace table route" icon="reset" disabled={disabled} onClick={onRotate}/></div>:!ready?<Status>Opening table…</Status>:<div className="sc-play-table">
   {size>0?<div className="sc-d-qr"><svg role="img" aria-label="Table QR code" viewBox={`-4 -4 ${size+8} ${size+8}`} shapeRendering="crispEdges"><rect x="-4" y="-4" width={size+8} height={size+8} fill="white"/><path d={path} fill="black"/></svg></div>:qrError?<div className="sc-actions"><Status tone="error">QR unavailable</Status><IconButton label="Retry QR" icon="reset" onClick={()=>setQrAttempt(v=>v+1)}/></div>:<Status>Opening QR…</Status>}
   <div className="sc-d-stack"><div className="sc-play-table-actions">{onProject&&<IconButton label={projected?"Return projection to map":"Show table QR on projection"} icon="screen" aria-pressed={projected} disabled={!projected&&(!ready||!size)} onClick={()=>onProject(!projected)}/>}<IconButton label="Copy table link" icon="file" onClick={()=>{if(link)void copy(link)}}/><IconButton label="Replace table QR" icon="reset" disabled={disabled} onClick={onRotate}/>{state?.readerProof&&<IconButton label="Show private Reader QR" icon="eye" aria-expanded={proofOpen} onClick={()=>setProofOpen(v=>!v)}/>}</div>
    {copied&&<Status>Copied</Status>}{copyError&&<Status tone="error">Could not copy automatically. Select the link below.</Status>}
    {copyError==="table"&&link&&<details open><summary>Table link</summary><div className="sc-play-table-code">{link}</div></details>}
    {privateLink&&state?.readerProof&&<div className="sc-d-stack"><strong>Private Reader · Master only</strong>{privateSize>0?<div className="sc-d-qr"><svg role="img" aria-label="Private Reader QR code" viewBox={`-4 -4 ${privateSize+8} ${privateSize+8}`} shapeRendering="crispEdges"><rect x="-4" y="-4" width={privateSize+8} height={privateSize+8} fill="white"/><path d={privatePath} fill="black"/></svg></div>:privateError?<div className="sc-actions"><Status tone="error">Reader QR unavailable</Status><IconButton label="Retry Reader QR" icon="reset" onClick={()=>setQrAttempt(v=>v+1)}/></div>:<Status>Opening Reader QR…</Status>}<div className="sc-actions"><IconButton label="Copy private Reader link" icon="file" onClick={()=>void copy(privateLink,"reader")}/><IconButton label="Hide private Reader QR" icon="close" onClick={()=>setProofOpen(false)}/></div>{copyError==="reader"&&<details open><summary>Private Reader link</summary><div className="sc-play-table-code">{privateLink}</div></details>}<details><summary>Reader code</summary><div className="sc-play-table-code">{state.readerProof}</div><IconButton label="Copy Reader proof" icon="file" onClick={()=>void copy(state.readerProof!,"reader")}/></details></div>}
   </div>
  </div>}
 </section>;
}
