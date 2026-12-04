import {lazy,Suspense,useEffect,useState} from "react";
import {openLibrary,type LibraryStore} from "../data/library";
import {navigate,readRoute} from "./router";
import {readTheme,writeTheme} from "./preferences";
import {Workspace} from "../views/Workspace";
import "./root.css";

// Compile-time guard removes gallery code and dynamic import from production.
const Gallery=import.meta.env.DEV?lazy(()=>import("../ui/gallery").then(m=>({default:m.ComponentGallery}))):null;
export function App(){
  const [store,setStore]=useState<LibraryStore|null>(null);
  const [storageError,setStorageError]=useState<string|null>(null);
  const [hash,setHash]=useState(()=>location.hash);
  const [preference,setPreference]=useState(()=>readTheme(()=>localStorage));
  const [offlineReady,setOfflineReady]=useState(false);
  useEffect(()=>{
    let disposed=false;let active:LibraryStore|undefined;
    void openLibrary().then(s=>{if(disposed)s.close();else{active=s;setStore(s);}},e=>{if(!disposed)setStorageError(e instanceof Error?e.message:String(e));});
    const update=()=>setHash(location.hash); window.addEventListener("hashchange",update);
    return()=>{disposed=true;active?.close();window.removeEventListener("hashchange",update);};
  },[]);
  useEffect(()=>{
    if(!import.meta.env.PROD||!("serviceWorker" in navigator))return;
    let disposed=false;
    const controller=()=>{if(!disposed)setOfflineReady(Boolean(navigator.serviceWorker.controller));};
    navigator.serviceWorker.addEventListener("controllerchange",controller);
    controller();
    void navigator.serviceWorker.register(import.meta.env.BASE_URL+"sw.js").then(()=>navigator.serviceWorker.ready).then(controller,()=>{if(!disposed)setOfflineReady(false);});
    return()=>{disposed=true;navigator.serviceWorker.removeEventListener("controllerchange",controller);};
  },[]);
  if(Gallery&&hash==="#/gallery")return <Suspense fallback={<p role="status">Loading component gallery…</p>}><Gallery/></Suspense>;
  return <Workspace store={store} storageError={storageError} route={readRoute(hash)} onNavigate={navigate}
    theme={preference.theme} onThemeChange={theme=>setPreference(writeTheme(theme,()=>localStorage))}
    offlineReady={offlineReady} preferenceWarning={preference.warning}/>;
}
