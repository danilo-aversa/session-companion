import {lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState,type ComponentType,type ReactNode} from "react";
import {openLibrary,type LibraryStore} from "../data/library";
import type {CharacterStore} from "../domain/character/contracts";
import {readCharacterRoute,navigateCharacter,type CharacterRoute} from "./character-router";
import type {NativeStore} from "../domain/adventure/contracts";
import {navigate,readRoute} from "./router";
import {readNativeRoute,navigateNative,type NativeRoute,type MapRoute} from "./native-router";
import {readTheme,type ThemePreference,type AppTheme} from "./preferences";
import {DirectoryGate,MasterStorageProvider,useMasterAccess,useMasterTheme,type MasterAccess} from "./master-storage";
import {DMNavigationFrame,type DMSection} from "./dm-navigation";
import {Workspace} from "../views/Workspace";
import {readLiveRoute,navigateLive,type LiveRoute} from "./live-router";
import type {DraftStore,StudioRoute} from "../domain/studio/contracts";
import {readStudioRoute,navigateStudio,acceptStudioHash} from "./studio-router";
import {PlayWorkspaceVisibility} from "./play-navigation";
import {useOfflineReady} from "./offline";
import "./root.css";

// Compile-time guard removes gallery code and dynamic import from production.
const Gallery=import.meta.env.DEV?lazy(()=>import("../ui/gallery").then(m=>({default:m.ComponentGallery}))):null;
interface NativeProps {store:NativeStore|null;storageError:string|null;route:Exclude<NativeRoute,MapRoute>;onNavigate:(r:NativeRoute)=>void;onBack:()=>void;theme:"light"|"dark";offlineReady:boolean}
// Exact optional mount lets the Development-only branch compile before the
// independently owned UI files are composed. No placeholder production UI.
const nativeModule=import.meta.glob<{AdventureWorkspace:ComponentType<NativeProps>}>("../views/AdventureWorkspace.tsx")["../views/AdventureWorkspace.tsx"];
const NativeWorkspace=nativeModule?lazy(()=>nativeModule().then(m=>({default:m.AdventureWorkspace}))):null;
interface MapProps {store:NativeStore|null;storageError:string|null;route:MapRoute;onNavigate:(r:NativeRoute)=>void;theme:"light"|"dark";offlineReady:boolean}
const mapModule=import.meta.glob<{MapWorkspace:ComponentType<MapProps>}>("../views/MapWorkspace.tsx")["../views/MapWorkspace.tsx"];
const MapWorkspace=mapModule?lazy(()=>mapModule().then(m=>({default:m.MapWorkspace}))):null;
const projectionModule=import.meta.glob<{ProjectionWorkspace:ComponentType<{channelId:string}>}>("../views/ProjectionWorkspace.tsx")["../views/ProjectionWorkspace.tsx"];
const ProjectionWorkspace=projectionModule?lazy(()=>projectionModule().then(m=>({default:m.ProjectionWorkspace}))):null;
interface CharacterProps {store:CharacterStore|null;storageError:string|null;route:CharacterRoute;onNavigate:(r:CharacterRoute)=>void;onBack:()=>void;theme:"light"|"dark";offlineReady:boolean}
const characterModule=import.meta.glob<{CharacterWorkspace:ComponentType<CharacterProps>}>("../views/CharacterWorkspace.tsx")["../views/CharacterWorkspace.tsx"];
const CharacterWorkspace=characterModule?lazy(()=>characterModule().then(m=>({default:m.CharacterWorkspace}))):null;
interface LiveProps {route:LiveRoute;onNavigate:(r:LiveRoute)=>void;onBack:()=>void;theme:"light"|"dark"}
const liveModule=import.meta.glob<{LiveWorkspace:ComponentType<LiveProps>}>("../views/LiveWorkspace.tsx")["../views/LiveWorkspace.tsx"];
const LiveWorkspace=liveModule?lazy(()=>liveModule().then(m=>({default:m.LiveWorkspace}))):null;
interface StudioProps {store:DraftStore|null;nativeStore:NativeStore|null;storageError:string|null;route:StudioRoute;onNavigate:(r:StudioRoute)=>void;onBack:()=>void;theme:"light"|"dark";offlineReady:boolean}
const studioModule=import.meta.glob<{StudioWorkspace:ComponentType<StudioProps>}>("../views/StudioWorkspace.tsx")["../views/StudioWorkspace.tsx"];
const StudioWorkspace=studioModule?lazy(()=>studioModule().then(m=>({default:m.StudioWorkspace}))):null;
export function App(){
 const [hash,setHash]=useState(()=>location.hash),accepted=useRef(hash);
 const [preference,setPreference]=useState(()=>readTheme(()=>localStorage));
 const [ownerSession,setOwnerSession]=useState<string|null>(null);
 const rememberOwner=useCallback((id:string)=>setOwnerSession(id),[]);

 useEffect(()=>{const update=()=>{const next=location.hash;if(!acceptStudioHash(accepted.current,next)){history.replaceState(history.state,"",location.pathname+location.search+accepted.current);return;}accepted.current=next;setHash(next);};window.addEventListener("hashchange",update);return()=>window.removeEventListener("hashchange",update);},[]);
 // Only an explicit legacy path opens the old JSON archive. An invalid
 // invitation remains a guest route and never reveals the Master shell.
 const known=hash==="#/settings"||hash==="#/library"||readRoute(hash).page==="detail"||readNativeRoute(hash)||readCharacterRoute(hash)||readStudioRoute(hash)||readLiveRoute(hash)||hash.startsWith("#/projection")||hash==="#/gallery";
 const malformedJoin=hash.startsWith("#/live/join/")&&readLiveRoute(hash)?.page!=="live-join";
 const effectiveHash=malformedJoin?"#/live/join":NativeWorkspace&&!known?"#/adventures":hash;
 useEffect(()=>{if(malformedJoin){history.replaceState(null,"",location.pathname+"#/live/join");accepted.current="#/live/join";setHash("#/live/join");}},[malformedJoin]);
 const liveRoute=readLiveRoute(effectiveHash),projection=effectiveHash.startsWith("#/projection"),gallery=effectiveHash==="#/gallery";
 const active:DMSection=liveRoute?"live":readCharacterRoute(effectiveHash)?"characters":readStudioRoute(effectiveHash)?"studio":readRoute(effectiveHash).page==="settings"?"settings":"library";
 const mode=projection||gallery||liveRoute?.page==="live-join"?"guest":liveRoute?.page==="live-session"?"session":"dm";
 const sessionId=liveRoute?.page==="live-session"?liveRoute.sessionId:undefined;
 const browserTransport=new URLSearchParams(location.search).get("transport")!=="supabase-diagnostic";
 // Only a confirmed owner route may remain mounted behind other DM workspaces.
 // Guest/Projection routes never retain private owner DOM or subscriptions.
 const slotId=browserTransport?(sessionId??(mode==="dm"?ownerSession:null)):null;
 const slotRoute=useMemo<LiveRoute|null>(()=>slotId?{page:"live-session",sessionId:slotId}:null,[slotId]);
 const slotVisible=!!sessionId&&slotId===sessionId;
 useEffect(()=>{if(mode==="guest"||!browserTransport||(sessionId&&ownerSession&&sessionId!==ownerSession))setOwnerSession(null)},[mode,browserTransport,sessionId,ownerSession]);
 useEffect(()=>{if(!ownerSession||!browserTransport)return;let disposed=false,stop:(()=>void)|undefined;
  void import("../data/browser-host").then(m=>{if(disposed)return;const update=()=>{if(!m.currentBrowserHost()||m.currentActiveBrowserSession()!==ownerSession)setOwnerSession(null)};stop=m.subscribeBrowserHost(update);update()});
  return()=>{disposed=true;stop?.()};
 },[ownerSession,browserTransport]);
 let page:ReactNode;
 if(slotVisible)page=null;
 else if(liveRoute)page=LiveWorkspace?<Suspense fallback={<main role="status">Opening live session…</main>}><LiveWorkspace route={liveRoute} onNavigate={navigateLive} onBack={()=>navigateNative({page:"native-library"})} theme={preference.theme}/></Suspense>:<main role="status">Live workspace not yet composed.</main>;
 else if(projection){const m=/^#\/projection\/([A-Za-z0-9_-]{1,128})$/.exec(effectiveHash);page=m&&ProjectionWorkspace?<Suspense fallback={<p role="status">Opening projection…</p>}><ProjectionWorkspace key={m[1]} channelId={m[1]!}/></Suspense>:<main role="status">Projection unavailable — blackout</main>;}
 else page=<DMApp hash={effectiveHash} preference={preference} onPreference={setPreference}/>;
 return <DMNavigationFrame theme={preference.theme} active={active} mode={mode} sessionId={sessionId} onOwnerSession={rememberOwner}>
  {page}
  {slotRoute&&LiveWorkspace&&<div key={slotId} className="sc-retained-live" hidden={!slotVisible} inert={!slotVisible}><PlayWorkspaceVisibility.Provider value={slotVisible}><Suspense fallback={<main role="status">Opening live session…</main>}><LiveWorkspace route={slotRoute} onNavigate={navigateLive} onBack={()=>navigateNative({page:"native-library"})} theme={preference.theme}/></Suspense></PlayWorkspaceVisibility.Provider></div>}
 </DMNavigationFrame>;
}
function DMApp({hash,preference,onPreference}:{hash:string;preference:ThemePreference;onPreference:(value:ThemePreference)=>void}){
 const access=useMasterAccess();
 const changeTheme=useMasterTheme(access,onPreference);
 const canonical=!!(readNativeRoute(hash)||readCharacterRoute(hash)||readStudioRoute(hash));
 const ready=access.mode==="directory"||access.mode==="diagnostic";
 if(canonical&&!ready)return <DirectoryGate access={access}/>;
 const scope=canonical?access.mode+":"+access.epoch:"legacy";
 return <MasterStorageProvider access={access}><div className="sc-master-content" data-diagnostic={access.mode==="diagnostic"}>
  {canonical&&access.mode==="diagnostic"&&<p className="sc-diagnostic-banner" role="status">Browser diagnostics · data is not saved to the selected directory</p>}
  <DMStores key={scope} hash={hash} preference={preference} onThemeChange={changeTheme} access={access}/>
 </div></MasterStorageProvider>;
}
function DMStores({hash,preference,onThemeChange,access}:{hash:string;preference:ThemePreference;onThemeChange:(theme:AppTheme)=>void;access:MasterAccess}){
  const repository=access.repository??undefined;
  const canonicalEnabled=access.mode==="directory"||access.mode==="diagnostic";
  const [store,setStore]=useState<LibraryStore|null>(null);
  const [storageError,setStorageError]=useState<string|null>(null);
  const offlineReady=useOfflineReady();
  const nativeRoute=readNativeRoute(hash),characterRoute=readCharacterRoute(hash),studioRoute=readStudioRoute(hash);
  const studioPage=Boolean(studioRoute);
  const [draftStore,setDraftStore]=useState<DraftStore|null>(null),[draftError,setDraftError]=useState<string|null>(null);
  useEffect(()=>{if(!studioPage||!canonicalEnabled)return;let disposed=false;let active:DraftStore|undefined;void import("../data/draft-store").then(m=>m.openDraftStore(repository)).then(s=>{if(disposed)s.close();else{active=s;setDraftStore(s);}},e=>{if(!disposed)setDraftError(e instanceof Error?e.message:String(e));});return()=>{disposed=true;active?.close();setDraftStore(null);};},[studioPage,repository,canonicalEnabled]);
  const [characterRequested,setCharacterRequested]=useState(()=>Boolean(characterRoute));
  const [characterStore,setCharacterStore]=useState<CharacterStore|null>(null);
  const [characterError,setCharacterError]=useState<string|null>(null);
  const characterPage=Boolean(characterRoute);
  useEffect(()=>{if(characterPage)setCharacterRequested(true);},[characterPage]);
  useEffect(()=>{if(!characterRequested||!canonicalEnabled)return;let disposed=false;let active:CharacterStore|undefined;
   void import("../data/character-store").then(m=>m.openCharacterStore(repository)).then(s=>{if(disposed)s.close();else{active=s;setCharacterStore(s);}},e=>{if(!disposed)setCharacterError(e instanceof Error?e.message:String(e));});
   return()=>{disposed=true;active?.close();};},[characterRequested,repository,canonicalEnabled]);
  const nativePage=Boolean(nativeRoute)||studioPage;
  const [nativeRequested,setNativeRequested]=useState(()=>Boolean(NativeWorkspace&&(nativeRoute||studioRoute)));
  const [nativeStore,setNativeStore]=useState<NativeStore|null>(null);
  const [nativeError,setNativeError]=useState<string|null>(null);
  useEffect(()=>{
    let disposed=false;let active:LibraryStore|undefined;
    void openLibrary().then(s=>{if(disposed)s.close();else{active=s;setStore(s);}},e=>{if(!disposed)setStorageError(e instanceof Error?e.message:String(e));});
    return()=>{disposed=true;active?.close();};
  },[]);
  useEffect(()=>{if(NativeWorkspace&&nativePage)setNativeRequested(true);},[nativePage]);
  useEffect(()=>{
    if(!nativeRequested||!canonicalEnabled)return;
    let disposed=false;let active:NativeStore|undefined;
    void import("../data/native-library").then(m=>m.openNativeLibrary(repository)).then(s=>{if(disposed)s.close();else{active=s;setNativeStore(s);}},e=>{if(!disposed)setNativeError(e instanceof Error?e.message:String(e));});
    return()=>{disposed=true;active?.close();};
  },[nativeRequested,repository,canonicalEnabled]);
  if(studioRoute)return StudioWorkspace?<Suspense fallback={<p role="status">Opening Studio…</p>}><StudioWorkspace store={draftStore} nativeStore={nativeStore} storageError={draftError??nativeError} route={studioRoute} onNavigate={navigateStudio} onBack={()=>navigateNative({page:"native-library"})} theme={preference.theme} offlineReady={offlineReady}/></Suspense>:<main role="status">Studio workspace not yet composed.</main>;
  if(characterRoute)return CharacterWorkspace?<Suspense fallback={<p role="status">Opening characters…</p>}><CharacterWorkspace store={characterStore} storageError={characterError} route={characterRoute} onNavigate={navigateCharacter} onBack={()=>navigateNative({page:"native-library"})} theme={preference.theme} offlineReady={offlineReady}/></Suspense>:<main role="status">Character workspace not yet composed.</main>;
  if(Gallery&&hash==="#/gallery")return <Suspense fallback={<p role="status">Loading component gallery…</p>}><Gallery/></Suspense>;
  if(nativeRoute?.page==="map")return MapWorkspace?<Suspense fallback={<p role="status">Opening map…</p>}><MapWorkspace store={nativeStore} storageError={nativeError} route={nativeRoute} onNavigate={navigateNative} theme={preference.theme} offlineReady={offlineReady}/></Suspense>:<main role="status">Map workspace not yet composed. Return through browser history.</main>;
  if(NativeWorkspace&&nativeRoute)return <Suspense fallback={<p role="status">Opening adventure workspace…</p>}><NativeWorkspace store={nativeStore} storageError={nativeError} route={nativeRoute} onNavigate={navigateNative} onBack={()=>navigate({page:"library"})} theme={preference.theme} offlineReady={offlineReady}/></Suspense>;
  const optionalNative=NativeWorkspace?{onOpenNative:()=>navigateNative({page:"native-library"})}:{};
  return <Workspace store={store} storageError={storageError} route={readRoute(hash)} onNavigate={navigate}
    theme={preference.theme} onThemeChange={onThemeChange}
    offlineReady={offlineReady} preferenceWarning={preference.warning} {...optionalNative}/>;
}
