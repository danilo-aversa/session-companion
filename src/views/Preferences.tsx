import { useCallback,useEffect,useState,type ReactNode } from "react";
import {Button,IconButton,ChoiceField,Status,requestDownload,type Theme,type GlyphName} from "../ui";
import {readMapAppearance,writeMapAppearance,readArcaneGlints,writeArcaneGlints,type MapAppearanceTheme} from "../app/preferences";
import {DirectoryPreferences} from "./DirectoryPreferences";
import {ArchiveBackups} from "./ArchiveBackups";
import {configuredSignaling} from "../data/lan-signaling";
import {HostEntryPanel,hostLaunchMode,useHostLaunch} from "../app/host-launch";
import {digestBytes} from "../domain/adventure/zip";
import {useShellUpdate} from "../app/offline";
function signalingConfigured(){try{return !!configuredSignaling()}catch{return false}}
const categories=[
 {id:"appearance",label:"Appearance",icon:"sun",description:"Choose the visual palette for Session Companion."},
 {id:"storage",label:"Storage",icon:"library",description:"Manage the real data directory and portable backups."},
 {id:"connectivity",label:"Session & connectivity",icon:"project",description:"Connection information and access to live sessions."},
 {id:"about",label:"About & diagnostics",icon:"info",description:"Current browser capabilities and application readiness."},
] as const satisfies readonly {id:string;label:string;icon:GlyphName;description:string}[];
type Category=typeof categories[number]["id"];
export function Preferences({theme,onThemeChange,offlineReady,busy,onActivity,legacyBackup}:{theme:Theme;onThemeChange:(theme:Theme)=>void;offlineReady:boolean|undefined;busy:boolean;onActivity:(busy:boolean)=>void;legacyBackup:ReactNode}){
 const [category,setCategory]=useState<Category>("appearance"),[storageBusy,setStorageBusy]=useState(false),[online,setOnline]=useState(()=>navigator.onLine);
 const [mapTheme,setMapTheme]=useState(readMapAppearance);const [glints,setGlints]=useState(readArcaneGlints);
 const [kitBusy,setKitBusy]=useState(false),[kitError,setKitError]=useState(false);
 async function downloadKit(){
  if(kitBusy)return;setKitBusy(true);setKitError(false);
  const controller=new AbortController(),timer=window.setTimeout(()=>controller.abort(),30000);
  try{
   const expected:unknown=import.meta.env.VITE_SC_KIT_SHA256,pinned=typeof expected==="string"&&/^[a-f0-9]{64}$/.test(expected);
   if(import.meta.env.PROD&&!pinned)throw Error("Kit identity unavailable");
   // The installed loopback Host serves immutable, no-store assets and rejects
   // every query string. Keep the public cache alias only on the public shell.
   const alias=pinned&&hostLaunchMode()!=="owner"?"?sha256="+expected:"";
   const response=await fetch(import.meta.env.BASE_URL+"authoring-kit.zip"+alias,{credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal});
   if(!response.ok||!response.body)throw Error("Kit unavailable");
   const reader=response.body.getReader(),chunks:Uint8Array[]=[];let total=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>32*1024*1024)throw Error("Kit exceeds limit");chunks.push(value);}}finally{reader.releaseLock();}
   const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
   if(controller.signal.aborted||total<22||bytes[0]!==80||bytes[1]!==75||bytes[2]!==3||bytes[3]!==4||pinned&&await digestBytes(bytes)!==expected)throw Error("Kit differs from this build");
   if(controller.signal.aborted)throw Error("Kit download expired");
   requestDownload(new Blob([bytes],{type:"application/zip"}),"session-companion-authoring-kit.zip");
  }catch{controller.abort();setKitError(true)}finally{clearTimeout(timer);setKitBusy(false)}
 }
 const active=categories.find(c=>c.id===category)!;
 const launch=useHostLaunch(),shellUpdate=useShellUpdate();const locked=busy||storageBusy||launch.busy;
 const storageActivity=useCallback((value:boolean)=>{setStorageBusy(value);onActivity(value);},[onActivity]);
 useEffect(()=>{const update=()=>setOnline(navigator.onLine);window.addEventListener("online",update);window.addEventListener("offline",update);return()=>{window.removeEventListener("online",update);window.removeEventListener("offline",update);}},[]);
 return <div className="sc-preferences">
  <nav className="sc-preferences-nav" aria-label="Preference categories">{categories.map(c=><Button key={c.id} icon={c.icon} variant={category===c.id?"primary":"secondary"} aria-current={category===c.id?"page":undefined} disabled={locked} onClick={()=>setCategory(c.id)}>{c.label}</Button>)}</nav>
  <section className="sc-preferences-content" aria-labelledby="sc-preference-heading" aria-busy={locked}>
   <header className="sc-preferences-title"><h2 id="sc-preference-heading">{active.label}</h2></header>
   {category==="appearance"?<div className="sc-preferences-group">
    <div className="sc-preferences-row"><div><h3>Color theme</h3></div>
     <div className="sc-preferences-theme">{(["light","dark"] as const).map(value=><Button key={value} className={"sc-theme-choice sc-theme-choice--"+value} aria-pressed={theme===value} variant={theme===value?"primary":"secondary"} onClick={()=>onThemeChange(value)}><span className="sc-pref-preview" data-preview={value} aria-hidden="true"><span/><span/><span/></span>{value==="light"?"Paper · Light":"Meridian Arcane"}</Button>)}</div>
    </div>
    <div className="sc-preferences-row"><div/><ChoiceField label="Map theme" value={mapTheme} options={[{value:"blueprint",label:"Blueprint"},{value:"obsidian",label:"Obsidian"},{value:"basalt",label:"Basalt"},{value:"limestone",label:"Limestone"}]} onChange={value=>{const next:MapAppearanceTheme=value==="obsidian"||value==="basalt"||value==="limestone"?value:"blueprint";writeMapAppearance(next);setMapTheme(next)}}/></div>
    <div className="sc-preferences-row"><div><h3>Arcane glints</h3><p className="sc-meta">Occasional soft background glow · experimental</p></div><Button aria-pressed={glints} disabled={locked} onClick={()=>{writeArcaneGlints(!glints);setGlints(!glints)}}>{glints?"Enabled":"Disabled"}</Button></div><div className="sc-actions"><IconButton label="Reset appearance" icon="reset" disabled={theme==="dark"&&mapTheme==="blueprint"&&glints} onClick={()=>{onThemeChange("dark");writeMapAppearance("blueprint");setMapTheme("blueprint");writeArcaneGlints(true);setGlints(true)}}/></div>
   </div>:category==="storage"?<>
    <DirectoryPreferences onActivity={storageActivity}/>
    <ArchiveBackups disabled={locked} onActivity={storageActivity}/><details className="sc-preferences-group"><summary>Legacy browser library</summary><div><Button icon="library" disabled={locked} onClick={()=>{location.hash="#/library";}}>Open legacy manifest library</Button></div>{legacyBackup}</details>
   </>:category==="connectivity"?<div className="sc-preferences-group">
    <HostEntryPanel disabled={busy||storageBusy}/>
    <dl className="sc-pref-facts"><div><dt>Internet</dt><dd>{online?"Online":"Offline"}</dd></div>{hostLaunchMode()!=="entry"&&<div><dt>{hostLaunchMode()==="owner"?"Local network":"Pairing service"}</dt><dd>{hostLaunchMode()==="owner"?(launch.state.state==="ready"&&launch.state.host.lanOrigin?"Host network detected":"Not confirmed"):signalingConfigured()?"Configured":"Unavailable"}</dd></div>}</dl>
    
    <div className="sc-actions"><Button variant="primary" icon="project" onClick={()=>{location.hash="#/live";}}>Open live sessions</Button><Button icon="person" onClick={()=>{location.hash="#/live/join";}}>Join a session</Button></div>
    
   </div>:<div className="sc-preferences-group"><div className="sc-preferences-row"><h3>AI Authoring Kit</h3><IconButton label="Download AI Authoring Kit" icon="download" disabled={kitBusy} onClick={()=>void downloadKit()}/></div>{kitError&&<Status tone="error">Authoring kit unavailable for this version. Reopen the current app and retry.</Status>}<h3>Application readiness</h3>
    <dl className="sc-pref-facts"><div><dt>Application</dt><dd>Session Companion</dd></div><div><dt>Secure context</dt><dd>{window.isSecureContext?"Available":"Unavailable"}</dd></div><div><dt>Offline app assets</dt><dd>{hostLaunchMode()==="owner"?(launch.state.state==="ready"?"Served by installed Host":"Host not confirmed"):shellUpdate!=="none"?"Update pending · close all site tabs and reopen when not playing":offlineReady===true?"Ready":"Not confirmed"}</dd></div><div><dt>Folder picker</dt><dd>{window.isSecureContext&&typeof (window as Window&{showDirectoryPicker?:unknown}).showDirectoryPicker==="function"&&!!navigator.locks?"Supported":"Unavailable"}</dd></div><div><dt>Browser connection</dt><dd>{online?"Online":"Offline"}</dd></div></dl>
    
   </div>}
  </section>
 </div>;
}
