import {useEffect,useState} from "react";
import {openLibrary,type LibraryStore} from "../data/library";
import {navigate,readRoute,type Route} from "./router";
import {IntegrationView} from "./IntegrationView";
export interface FoundationViewProps {store:LibraryStore;route:Route;go:(route:Route)=>void;offlineReady:boolean}
export function App(){
  const [store,setStore]=useState<LibraryStore|null>(null);
  const [error,setError]=useState("");
  const [route,setRoute]=useState(()=>readRoute(location.hash));
  const [offlineReady,setOfflineReady]=useState(false);
  useEffect(()=>{
    let disposed=false;let active:LibraryStore|undefined;
    void openLibrary().then(s=>{if(disposed)s.close();else{active=s;setStore(s);}},e=>{if(!disposed)setError(e instanceof Error?e.message:String(e));});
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
  if(error)return <main><h1>Storage unavailable</h1><p role="alert">{error}</p><p>Check browser storage permissions and reload. Existing data was not reset.</p><button onClick={()=>location.reload()}>Retry</button></main>;
  if(!store)return <main aria-busy="true"><h1>Session Companion</h1><p>Opening local library…</p></main>;
  return <IntegrationView store={store} route={route} go={navigate} offlineReady={offlineReady}/>;
}
