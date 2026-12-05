import {lazy,Suspense,useEffect,useState,type ComponentType} from "react";
import {openLibrary,type LibraryStore} from "../data/library";
import type {NativeStore} from "../domain/adventure/contracts";
import {navigate,readRoute} from "./router";
import {readNativeRoute,navigateNative,type NativeRoute,type MapRoute} from "./native-router";
import {readTheme,writeTheme} from "./preferences";
import {Workspace} from "../views/Workspace";
import {useOfflineReady} from "./offline";
import "./root.css";

// Compile-time guard removes gallery code and dynamic import from production.
const Gallery=import.meta.env.DEV?lazy(()=>import("../ui/gallery").then(m=>({default:m.ComponentGallery}))):null;
interface NativeProps {store:NativeStore|null;storageError:string|null;route:NativeRoute;onNavigate:(r:NativeRoute)=>void;onBack:()=>void;theme:"light"|"dark";offlineReady:boolean}
// Exact optional mount lets the Development-only branch compile before the
// independently owned UI files are composed. No placeholder production UI.
const nativeModule=import.meta.glob<{AdventureWorkspace:ComponentType<NativeProps>}>("../views/AdventureWorkspace.tsx")["../views/AdventureWorkspace.tsx"];
const NativeWorkspace=nativeModule?lazy(()=>nativeModule().then(m=>({default:m.AdventureWorkspace}))):null;
interface MapProps {store:NativeStore|null;storageError:string|null;route:MapRoute;onNavigate:(r:NativeRoute)=>void;theme:"light"|"dark";offlineReady:boolean}
const mapModule=import.meta.glob<{MapWorkspace:ComponentType<MapProps>}>("../views/MapWorkspace.tsx")["../views/MapWorkspace.tsx"];
const MapWorkspace=mapModule?lazy(()=>mapModule().then(m=>({default:m.MapWorkspace}))):null;
const projectionModule=import.meta.glob<{ProjectionWorkspace:ComponentType<{channelId:string}>}>("../views/ProjectionWorkspace.tsx")["../views/ProjectionWorkspace.tsx"];
const ProjectionWorkspace=projectionModule?lazy(()=>projectionModule().then(m=>({default:m.ProjectionWorkspace}))):null;
export function App(){
 const [hash,setHash]=useState(()=>location.hash);useEffect(()=>{const update=()=>setHash(location.hash);window.addEventListener("hashchange",update);return()=>window.removeEventListener("hashchange",update);},[]);
 if(hash.startsWith("#/projection")){const m=/^#\/projection\/([A-Za-z0-9_-]{1,128})$/.exec(hash);return m&&ProjectionWorkspace?<Suspense fallback={<p role="status">Opening projection…</p>}><ProjectionWorkspace key={m[1]} channelId={m[1]!}/></Suspense>:<main role="status">Projection unavailable — blackout</main>;}
 return <DMApp/>;
}
function DMApp(){
  const [store,setStore]=useState<LibraryStore|null>(null);
  const [storageError,setStorageError]=useState<string|null>(null);
  const [hash,setHash]=useState(()=>location.hash);
  const [preference,setPreference]=useState(()=>readTheme(()=>localStorage));
  const offlineReady=useOfflineReady();
  const nativeRoute=readNativeRoute(hash);
  const nativePage=Boolean(nativeRoute);
  const [nativeRequested,setNativeRequested]=useState(()=>Boolean(NativeWorkspace&&nativeRoute));
  const [nativeStore,setNativeStore]=useState<NativeStore|null>(null);
  const [nativeError,setNativeError]=useState<string|null>(null);
  useEffect(()=>{
    let disposed=false;let active:LibraryStore|undefined;
    void openLibrary().then(s=>{if(disposed)s.close();else{active=s;setStore(s);}},e=>{if(!disposed)setStorageError(e instanceof Error?e.message:String(e));});
    const update=()=>setHash(location.hash); window.addEventListener("hashchange",update);
    return()=>{disposed=true;active?.close();window.removeEventListener("hashchange",update);};
  },[]);
  useEffect(()=>{if(NativeWorkspace&&nativePage)setNativeRequested(true);},[nativePage]);
  useEffect(()=>{
    if(!nativeRequested)return;
    let disposed=false;let active:NativeStore|undefined;
    void import("../data/native-library").then(m=>m.openNativeLibrary()).then(s=>{if(disposed)s.close();else{active=s;setNativeStore(s);}},e=>{if(!disposed)setNativeError(e instanceof Error?e.message:String(e));});
    return()=>{disposed=true;active?.close();};
  },[nativeRequested]);
  if(Gallery&&hash==="#/gallery")return <Suspense fallback={<p role="status">Loading component gallery…</p>}><Gallery/></Suspense>;
  if(nativeRoute?.page==="map")return MapWorkspace?<Suspense fallback={<p role="status">Opening map…</p>}><MapWorkspace store={nativeStore} storageError={nativeError} route={nativeRoute} onNavigate={navigateNative} theme={preference.theme} offlineReady={offlineReady}/></Suspense>:<main><p role="status">Map workspace not yet composed.</p><button onClick={()=>navigateNative({page:"reader",id:nativeRoute.id,revision:nativeRoute.revision})}>Return to reader</button></main>;
  if(NativeWorkspace&&nativeRoute)return <Suspense fallback={<p role="status">Opening adventure workspace…</p>}><NativeWorkspace store={nativeStore} storageError={nativeError} route={nativeRoute} onNavigate={navigateNative} onBack={()=>navigate({page:"library"})} theme={preference.theme} offlineReady={offlineReady}/></Suspense>;
  const optionalNative=NativeWorkspace?{onOpenNative:()=>navigateNative({page:"native-library"})}:{};
  return <Workspace store={store} storageError={storageError} route={readRoute(hash)} onNavigate={navigate}
    theme={preference.theme} onThemeChange={theme=>setPreference(writeTheme(theme,()=>localStorage))}
    offlineReady={offlineReady} preferenceWarning={preference.warning} {...optionalNative}/>;
}
