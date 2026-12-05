import { useCallback,useEffect,useState,type ReactNode } from "react";
import {Button,IconButton,ChoiceField,Status,requestDownload,type Theme,type GlyphName} from "../ui";
import {readMapAppearance,writeMapAppearance,type MapAppearanceTheme} from "../app/preferences";
import {DirectoryPreferences} from "./DirectoryPreferences";
import {configuredSignaling} from "../data/lan-signaling";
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
 const [mapTheme,setMapTheme]=useState(readMapAppearance);
 const [kitBusy,setKitBusy]=useState(false),[kitError,setKitError]=useState(false);
 async function downloadKit(){if(kitBusy)return;setKitBusy(true);setKitError(false);try{const response=await fetch(import.meta.env.BASE_URL+"authoring-kit.zip",{credentials:"same-origin"});if(!response.ok)throw Error("Kit unavailable");const blob=await response.blob();const magic=new Uint8Array(await blob.slice(0,4).arrayBuffer());if(blob.size<22||magic[0]!==80||magic[1]!==75||magic[2]!==3||magic[3]!==4)throw Error("Invalid kit");requestDownload(blob,"session-companion-authoring-kit.zip");}catch{setKitError(true)}finally{setKitBusy(false)}}
 const active=categories.find(c=>c.id===category)!;
 const locked=busy||storageBusy;
 const storageActivity=useCallback((value:boolean)=>{setStorageBusy(value);onActivity(value);},[onActivity]);
 useEffect(()=>{const update=()=>setOnline(navigator.onLine);window.addEventListener("online",update);window.addEventListener("offline",update);return()=>{window.removeEventListener("online",update);window.removeEventListener("offline",update);}},[]);
 return <div className="sc-preferences">
  <nav className="sc-preferences-nav" aria-label="Preference categories">{categories.map(c=><Button key={c.id} icon={c.icon} variant={category===c.id?"primary":"secondary"} aria-current={category===c.id?"page":undefined} disabled={locked} onClick={()=>setCategory(c.id)}>{c.label}</Button>)}</nav>
  <section className="sc-preferences-content" aria-labelledby="sc-preference-heading" aria-busy={locked}>
   <header className="sc-preferences-title"><h2 id="sc-preference-heading">{active.label}</h2></header>
   {category==="appearance"?<div className="sc-preferences-group">
    <div className="sc-preferences-row"><div><h3>Color theme</h3></div>
     <div className="sc-preferences-theme">{(["light","dark"] as const).map(value=><Button key={value} className={"sc-theme-choice sc-theme-choice--"+value} aria-pressed={theme===value} variant={theme===value?"primary":"secondary"} onClick={()=>onThemeChange(value)}><span className="sc-pref-preview" data-preview={value} aria-hidden="true"><span/><span/><span/></span>{value==="light"?"Paper · Light":"Slate · Dark"}</Button>)}</div>
    </div>
    <div className="sc-preferences-row"><div/><ChoiceField label="Map theme" value={mapTheme} options={[{value:"blueprint",label:"Blueprint"},{value:"obsidian",label:"Obsidian"}]} onChange={value=>{const next:MapAppearanceTheme=value==="obsidian"?"obsidian":"blueprint";writeMapAppearance(next);setMapTheme(next)}}/></div>
    <div className="sc-actions"><IconButton label="Reset appearance" icon="reset" disabled={theme==="light"&&mapTheme==="blueprint"} onClick={()=>{onThemeChange("light");writeMapAppearance("blueprint");setMapTheme("blueprint")}}/></div>
   </div>:category==="storage"?<>
    <DirectoryPreferences onActivity={storageActivity}/>
    <section className="sc-preferences-group" aria-label="Backup and restore"><h3>Legacy browser library</h3><p className="sc-meta">These controls apply only to the original JSON manifest library, not the native adventure directory, characters or shared sessions.</p><div><Button icon="library" disabled={locked} onClick={()=>{location.hash="#/library";}}>Open legacy manifest library</Button></div>{legacyBackup}</section>
   </>:category==="connectivity"?<div className="sc-preferences-group">
    <dl className="sc-pref-facts"><div><dt>Browser network</dt><dd>{online?"Online reported by browser":"Offline reported by browser"}</dd></div><div><dt>Session connection</dt><dd>Checked when a live session is opened</dd></div></dl>
    <p className="sc-meta">Browser network availability is not proof of an authorized connection to the Master. Use the actual session screen for pairing, approvals and reconnect status.</p>
    <div className="sc-actions"><Button variant="primary" icon="project" onClick={()=>{location.hash="#/live";}}>Open live sessions</Button><Button icon="person" onClick={()=>{location.hash="#/live/join";}}>Join a session</Button></div>
    <p className="sc-meta">{signalingConfigured()?"An automatic rendezvous endpoint is configured for this build. Actual availability is checked when starting the host.":"Local sessions can start; guest invitations are unavailable until an approved rendezvous endpoint is configured for this build."} No URL, key or account is required from the Master.</p>
   </div>:<div className="sc-preferences-group"><div className="sc-preferences-row"><h3>AI Authoring Kit</h3><IconButton label="Download AI Authoring Kit" icon="download" disabled={kitBusy} onClick={()=>void downloadKit()}/></div>{kitError&&<Status tone="error">Authoring kit unavailable</Status>}<h3>Application readiness</h3>
    <dl className="sc-pref-facts"><div><dt>Application</dt><dd>Session Companion</dd></div><div><dt>Secure context</dt><dd>{window.isSecureContext?"Available":"Unavailable"}</dd></div><div><dt>Offline app assets</dt><dd>{offlineReady===true?"Ready":"Not confirmed"}</dd></div><div><dt>Folder picker</dt><dd>{window.isSecureContext&&typeof (window as Window&{showDirectoryPicker?:unknown}).showDirectoryPicker==="function"&&!!navigator.locks?"Supported":"Unavailable"}</dd></div><div><dt>Browser connection</dt><dd>{online?"Online":"Offline"}</dd></div></dl>
    <p className="sc-meta">Offline app assets do not imply offline multiplayer or that game data is saved to disk. Check Storage for the actual directory and confirmed save state.</p>
   </div>}
  </section>
 </div>;
}
