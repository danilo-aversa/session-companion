import {useEffect,useState} from "react";
import {isNativeHostOrigin} from "../data/native-host";
/** Cache readiness is distinct from the existence of an active worker. */
export function useOfflineReady():boolean{
  const [ready,setReady]=useState(false);
  useEffect(()=>{
    if(!import.meta.env.PROD||!("serviceWorker" in navigator))return;
    const sw=navigator.serviceWorker;
    const expected:unknown=import.meta.env.VITE_SC_BUILD_CANDIDATE;
    // Native Host already serves exact local assets. A worker from a previous
    // candidate must not indefinitely mask an installed update.
    if(isNativeHostOrigin()){const scope=new URL(import.meta.env.BASE_URL,location.origin).href;void sw.getRegistrations().then(rows=>Promise.all(rows.filter(r=>r.scope===scope).map(r=>r.unregister()))).catch(()=>{});return;}
    let disposed=false;let seq=0;
    let cancel:(()=>void)|undefined;
    function inspect(){
      cancel?.();const id=++seq;const controller=sw.controller;
      if(disposed)return;
      if(!controller){setReady(false);return;}
      const channel=new MessageChannel();
      let done=false;
      const finish=(value:boolean)=>{
        if(done)return;done=true;clearTimeout(timer);channel.port1.close();
        if(!disposed&&id===seq&&controller===sw.controller)setReady(value);
      };
      const timer=window.setTimeout(()=>finish(false),4000);
      cancel=()=>{done=true;clearTimeout(timer);channel.port1.close();};
      channel.port1.onmessage=(event:MessageEvent<unknown>)=>{
        const reply=event.data;
        finish(typeof reply==="object"&&reply!==null&&"type" in reply&&reply.type==="SC_SHELL_STATUS"&&"candidate" in reply&&typeof expected==="string"&&reply.candidate===expected&&"ready" in reply&&reply.ready===true);
      };
      try{controller.postMessage({type:"SC_SHELL_STATUS",repair:navigator.onLine},[channel.port2]);}catch{finish(false);}
    }
    const online=()=>{inspect();void sw.getRegistration().then(r=>r?.update()).catch(()=>{});};
    const visible=()=>{if(document.visibilityState==="visible")inspect();};
    sw.addEventListener("controllerchange",inspect);
    window.addEventListener("online",online);window.addEventListener("offline",inspect);window.addEventListener("focus",inspect);
    document.addEventListener("visibilitychange",visible);
    inspect();
    void sw.register(import.meta.env.BASE_URL+"sw.js",{updateViaCache:"none"}).then(()=>sw.ready).then(inspect,()=>{if(!disposed)setReady(false);});
    return()=>{disposed=true;cancel?.();sw.removeEventListener("controllerchange",inspect);window.removeEventListener("online",online);window.removeEventListener("offline",inspect);window.removeEventListener("focus",inspect);document.removeEventListener("visibilitychange",visible);};
  },[]);
  return ready;
}
