import {useEffect,useState,useSyncExternalStore} from "react";
import {isNativeHostOrigin} from "../data/native-host";
export type ShellUpdateState="none"|"waiting"|"mismatch";
let shellUpdate:ShellUpdateState="none";const subscribers=new Set<()=>void>();
function setShellUpdate(next:ShellUpdateState){if(next===shellUpdate)return;shellUpdate=next;for(const listener of subscribers)listener();}
function subscribeShellUpdate(listener:()=>void){subscribers.add(listener);return()=>{subscribers.delete(listener);};}
export function useShellUpdate():ShellUpdateState{return useSyncExternalStore(subscribeShellUpdate,()=>shellUpdate,()=>"none");}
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
    let registration:ServiceWorkerRegistration|undefined,installing:ServiceWorker|null=null,previousController:ServiceWorker|null=null,mismatch=false,lastUpdate=0;
    function updateStatus(){if(!disposed)setShellUpdate(registration?.waiting?"waiting":mismatch?"mismatch":"none");}
    function installingChanged(){updateStatus();inspect();}
    function watchInstalling(){const next=registration?.installing??null;if(installing!==next){installing?.removeEventListener("statechange",installingChanged);installing=next;installing?.addEventListener("statechange",installingChanged);}updateStatus();}
    let cancel:(()=>void)|undefined;
    function inspect(){
      cancel?.();const id=++seq;const controller=sw.controller;
      if(disposed)return;
      if(previousController!==controller){previousController=controller;mismatch=false;}
      updateStatus();if(!controller){setReady(false);return;}
      const channel=new MessageChannel();
      let done=false;
      const finish=(value:boolean,explicitMismatch?:boolean)=>{
        if(done)return;done=true;clearTimeout(timer);channel.port1.close();
        if(!disposed&&id===seq&&controller===sw.controller){if(explicitMismatch!==undefined)mismatch=explicitMismatch;setReady(value);updateStatus();}
      };
      const timer=window.setTimeout(()=>finish(false),4000);
      cancel=()=>{done=true;clearTimeout(timer);channel.port1.close();};
      channel.port1.onmessage=(event:MessageEvent<unknown>)=>{
        const reply=event.data;
        const status=typeof reply==="object"&&reply!==null&&"type" in reply&&reply.type==="SC_SHELL_STATUS";
        const same=status&&"candidate" in reply&&typeof expected==="string"&&reply.candidate===expected;
        finish(same&&"ready" in reply&&reply.ready===true,status?!same:undefined);
      };
      try{controller.postMessage({type:"SC_SHELL_STATUS",repair:navigator.onLine},[channel.port2]);}catch{finish(false);}
    }
    function checkUpdate(){if(!registration||!navigator.onLine||Date.now()-lastUpdate<30000)return;lastUpdate=Date.now();void registration.update().then(()=>{if(!disposed){watchInstalling();inspect();}}).catch(()=>{});}
    const online=()=>{inspect();checkUpdate();};
    const visible=()=>{if(document.visibilityState==="visible")online();};
    sw.addEventListener("controllerchange",inspect);
    window.addEventListener("online",online);window.addEventListener("offline",inspect);window.addEventListener("focus",online);
    document.addEventListener("visibilitychange",visible);
    inspect();
    void sw.register(import.meta.env.BASE_URL+"sw.js",{updateViaCache:"none"}).then(r=>{if(disposed)return;registration=r;lastUpdate=Date.now();registration.addEventListener("updatefound",watchInstalling);watchInstalling();inspect();},()=>{if(!disposed)setReady(false);});
    return()=>{disposed=true;cancel?.();registration?.removeEventListener("updatefound",watchInstalling);installing?.removeEventListener("statechange",installingChanged);setShellUpdate("none");sw.removeEventListener("controllerchange",inspect);window.removeEventListener("online",online);window.removeEventListener("offline",inspect);window.removeEventListener("focus",online);document.removeEventListener("visibilitychange",visible);};
  },[]);
  return ready;
}
