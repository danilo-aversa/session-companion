import {useEffect,useRef,useState} from "react";
import type {GuestCapability} from "../../domain/live/contracts";
import type {LanGuest} from "../../data/lan-service";
import {joinTableAdmission,configuredSignaling,GuestBuildMismatch,TableCredentialRecovery,PlayerResumeUnavailable} from "../../data/lan-signaling";
import {PUBLIC_APP,privateLanIPv4,clearNativeGuestRoute} from "../../data/native-host";
import {Button,Field,TextInput,IconButton,Status,Glyph} from "../../ui";

const roles=[{id:"player",label:"Player",icon:"person"},{id:"projection",label:"Projection",icon:"project"},{id:"reader",label:"Reader",icon:"book"}] as const;
const secure=()=>window.isSecureContext&&typeof crypto!=="undefined"&&!!crypto.subtle;
const available=()=>{try{return secure()&&!!configuredSignaling()}catch{return false}};
/** A native invitation must include the actual LAN address and pinned ECDH key.
 * A bare table token cannot discover a private Host. No arbitrary URL fetch. */
export function parsePastedNativeTableLink(raw:string):{ip:string;token:string;pin:string;proof:string|null}|null{
 try{if(raw.length>1024)return null;const u=new URL(raw.trim());if(u.origin+u.pathname!==PUBLIC_APP||u.username||u.password||u.search)return null;
 const m=/^#\/live\/join\/(local|local-reader)\/([0-9.]{7,15})\/([a-f0-9]{64})\/([a-f0-9]{64})(?:\/([a-f0-9]{32}))?$/.exec(u.hash);
 if(!m||!privateLanIPv4(m[2])||(m[1]==="local-reader")!==!!m[5])return null;return {ip:m[2],token:m[3]!,pin:m[4]!,proof:m[5]??null};}catch{return null}
}
export function TableJoin({prefill,privateProof,onJoined,onInvitation}:{prefill:string|null;privateProof?:string|null;onJoined:(guest:LanGuest)=>void;onInvitation?:(token:string,proof:string|null)=>void}){
 const [token,setToken]=useState(prefill??""),[role,setRole]=useState<GuestCapability|null>(privateProof?"reader":null),[proof,setProof]=useState(privateProof??""),[name,setName]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[retired,setRetired]=useState<TableCredentialRecovery|null>(null);
 const controller=useRef<AbortController|null>(null),mounted=useRef(true),[pasted,setPasted]=useState(""),[pasteError,setPasteError]=useState<string|null>(null);
 function applyLink(){if(busy||!onInvitation)return;
  try{const u=new URL(pasted.trim());const m=/^#\/live\/join\/(table|table-reader)\/([a-f0-9]{64})(?:\/([a-f0-9]{32}))?$/.exec(u.hash);
   if(u.origin+u.pathname===PUBLIC_APP&&!u.username&&!u.password&&!u.search&&m&&(m[1]==="table-reader")===!!m[3]){clearNativeGuestRoute();setPasted("");setPasteError(null);onInvitation(m[2]!,m[3]??null);return;}
  }catch{/* invalid link below */}
  setPasteError("Use the current table link from the Master.");
 }
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;controller.current?.abort()}},[]);
 async function join(choice:GuestCapability,readmit?:TableCredentialRecovery){
  if(controller.current||!available()||!/^[a-f0-9]{64}$/.test(token.trim().toLowerCase())||choice==="reader"&&!/^[a-f0-9]{32}$/.test(proof.trim().toLowerCase()))return;
  const abort=new AbortController();controller.current=abort;setBusy(true);setError(null);setRetired(null);
  try{
   const guest=await joinTableAdmission(token.trim().toLowerCase(),choice,name.trim()||undefined,choice==="reader"?proof.trim().toLowerCase():undefined,configuredSignaling(),abort.signal,undefined,readmit);
   if(!mounted.current||abort.signal.aborted||controller.current!==abort){guest.close();return}
   setProof("");onJoined(guest);
  }catch(e){if(mounted.current&&!abort.signal.aborted){if(e instanceof TableCredentialRecovery){setError(e.message);if(e.canReadmit)setRetired(e);return;}if(e instanceof GuestBuildMismatch||e instanceof PlayerResumeUnavailable){setError(e.message);return;}setError(choice==="reader"?"Reader access could not be confirmed. Check the private proof.":"Could not connect. Scan the current table QR and retry.")}}
  finally{if(controller.current===abort){controller.current=null;if(mounted.current)setBusy(false)}}
 }
 return <section className="sc-d-join sc-meridian-pair" data-busy={busy} aria-label="Join table">
  <div className="sc-pair-intro"><div className="sc-pair-emblem" aria-hidden="true"><i/><i/><i/><Glyph name={privateProof?"book":"radio"}/></div><h1>{privateProof?"Connect Reader":"Join the table"}</h1><p>{privateProof?"Private Reader":"Choose how to use this device"}</p></div>
  {secure()&&onInvitation&&(!prefill||error)&&<details open={!prefill&&!available()}><summary>Use a table link</summary><div className="sc-d-form"><Field label="Full table link"><TextInput value={pasted} onChange={event=>setPasted(event.currentTarget.value)} maxLength={1024} autoComplete="off" spellCheck={false} disabled={busy}/></Field><Button icon="check" disabled={busy||!pasted.trim()} onClick={applyLink}>Use link</Button>{pasteError&&<Status tone="error">{pasteError}</Status>}</div></details>}
  {!secure()?<Status tone="error">A secure connection is required. Ask the Master for the current secure table link.</Status>:!available()?<Status tone="error">Pairing unavailable. Scan the current table QR or paste its full link.</Status>:<>
   {!prefill&&<Field label="Table code"><TextInput value={token} maxLength={64} autoComplete="off" spellCheck={false} disabled={busy} onChange={e=>setToken(e.currentTarget.value)}/></Field>}
   <div className="sc-play-role-buttons sc-pair-roles" data-private={!!privateProof}>{(privateProof?roles.filter(item=>item.id==="reader"):roles).map(item=><button type="button" className="sc-pair-role" key={item.id} disabled={busy||!/^[a-f0-9]{64}$/i.test(token.trim())} aria-pressed={role===item.id} onClick={()=>{setRole(item.id);setError(null);setRetired(null);setProof(item.id==="reader"?privateProof??"":"");if(item.id!=="reader"||privateProof)void join(item.id)}}><span className="sc-pair-role-icon"><Glyph name={item.icon}/></span><span className="sc-pair-role-copy"><strong>{item.label}</strong><small>{item.id==="player"?"Character sheet":item.id==="projection"?"Shared map and handouts":"Adventure and references"}</small></span><Glyph name="next"/></button>)}</div>
   {role==="reader"&&!privateProof&&<div className="sc-d-form"><Field label="Private Reader proof"><TextInput type="password" autoComplete="off" spellCheck={false} value={proof} maxLength={32} disabled={busy} onChange={e=>setProof(e.currentTarget.value)}/></Field><Button variant="primary" disabled={busy||!/^[a-f0-9]{32}$/i.test(proof.trim())} onClick={()=>void join("reader")}>Connect Reader</Button></div>}
   <details><summary>Device name (optional)</summary><Field label="Device name"><TextInput value={name} maxLength={80} disabled={busy} onChange={e=>setName(e.currentTarget.value)}/></Field></details>
   {busy&&<div className="sc-pair-progress"><span className="sc-pair-spinner" aria-hidden="true"/><Status>Connecting…</Status><IconButton label="Cancel connection" icon="close" onClick={()=>{controller.current?.abort();controller.current=null;setBusy(false)}}/></div>}
   {error&&<Status tone="error">{error}</Status>}
   {retired&&role&&<Button disabled={busy} onClick={()=>void join(role,retired)}>{retired.mode==="pending-device"?"Resume pending device":"Join as new device"}</Button>}
  </>}
 </section>;
}

/** Only an actually approved Player can see/claim the host-filtered roster.
 * Never send archive keys, character data, or DM assignment commands. */
export function ChooseTableCharacter({guest,disabled,version,refresh}:{guest:LanGuest;disabled:boolean;version?:number;refresh:()=>Promise<void>}){
 const [rows,setRows]=useState<readonly {id:string;name:string}[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[retry,setRetry]=useState(0);
 const mounted=useRef(true),active=useRef(false);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
 useEffect(()=>{let alive=true;if(disabled){setRows(null);return;}void guest.listAvailableCharacters().then(value=>{if(alive){setRows(value);setError(old=>old==="Could not load characters. Retry."?null:old)}},()=>{if(alive){setRows([]);setError("Could not load characters. Retry.")}});return()=>{alive=false}},[guest,disabled,retry,version]);
 async function claim(id:string){if(active.current||disabled)return;active.current=true;setBusy(true);setError(null);try{await guest.claimCharacter(id);await refresh();if(mounted.current)setRetry(n=>n+1)}catch{if(mounted.current){setError("Character claim not confirmed. Refresh and retry.");setRetry(n=>n+1)}}finally{active.current=false;if(mounted.current)setBusy(false)}}
 return <section className="sc-d-join sc-meridian-pair sc-pair-character" data-busy={busy} aria-label="Choose character"><div className="sc-pair-intro"><div className="sc-pair-emblem" aria-hidden="true"><i/><i/><i/><Glyph name="person"/></div></div><div className="sc-panel-heading"><h1>Choose character</h1><IconButton label="Refresh characters" icon="reset" disabled={disabled||busy} onClick={()=>{setError(null);setRetry(n=>n+1)}}/></div>
 {error&&<Status tone="error">{error}</Status>}
 {disabled?<Status>Reconnecting…</Status>:busy?<Status>Confirming character assignment…</Status>:rows===null?<Status>Loading characters…</Status>:rows.length?<div className="sc-play-character-choices">{rows.map(row=><Button key={row.id} icon="person" disabled={busy} onClick={()=>void claim(row.id)}>{row.name}</Button>)}</div>:error?null:<Status>No available characters</Status>}
 </section>;
}
