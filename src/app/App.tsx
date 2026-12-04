import {useEffect,useState} from "react";
import {openLibrary,type LibraryStore} from "../data/library";
import {navigate,readRoute,type Route} from "./router";
import {readTheme,writeTheme,type AppTheme} from "./preferences";
import {IntegrationView} from "./IntegrationView";
import "./root.css";
export interface WorkspaceProps {
  store:LibraryStore|null;storageError:string|null;route:Route;onNavigate:(route:Route)=>void;
  theme:AppTheme;onThemeChange:(theme:AppTheme)=>void;
}
export interface FoundationViewProps {store:LibraryStore;route:Route;go:(route:Route)=>void;offlineReady:boolean}
export function App(){
  const [store,setStore]=useState<LibraryStore|null>(null);
  const [storageError,setStorageError]=useState<string|null>(null);
  const [route,setRoute]=useState(()=>readRoute(location.hash));
  const [preference,setPreference]=useState(()=>readTheme(()=>localStorage));
  const [offlineReady,setOfflineReady]=useState(false);
  useEffect(()=>{
    let disposed=false;let active:LibraryStore|undefined;
    void openLibrary().then(s=>{if(disposed)s.close();else{active=s;setStore(s);}},e=>{if(!disposed)setStorageError(e instanceof Error?e.message:String(e));});
    const update=()=>setRoute(readRoute(location.hash)); window.addEventListener("hashchange",update);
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
  const workspace:WorkspaceProps={store,storageError,route,onNavigate:navigate,theme:preference.theme,onThemeChange:theme=>setPreference(writeTheme(theme,()=>localStorage))};
  // Direction replaces TemporaryWorkspace with the named Workspace export after UI PR integration.
  return <div data-app-theme={preference.theme}>
    {preference.warning&&<p role="status">{preference.warning}</p>}
    <TemporaryWorkspace {...workspace} offlineReady={offlineReady}/>
  </div>;
}
function TemporaryWorkspace({store,storageError,route,onNavigate,theme,onThemeChange,offlineReady}:WorkspaceProps&{offlineReady:boolean}){
  if(storageError)return <main><h1>Storage unavailable</h1><p role="alert">{storageError}</p><p>Check browser storage permissions and reload. Existing data was not reset.</p><button onClick={()=>location.reload()}>Retry</button></main>;
  if(!store)return <main aria-busy="true"><h1>Session Companion</h1><p>Opening local library…</p></main>;
  return <><IntegrationView store={store} route={route} go={onNavigate} offlineReady={offlineReady}/>
    {route.page==="settings"&&<label>Application theme <select value={theme} onChange={e=>onThemeChange(e.target.value==="dark"?"dark":"light")}><option value="light">Light</option><option value="dark">Dark</option></select></label>}
  </>;
}
