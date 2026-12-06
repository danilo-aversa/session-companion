import { useEffect, useState } from "react";
import type { ProjectionDTO } from "../domain/map/contracts";
import { subscribeProjection } from "../app/projection-channel";
import {ProjectionSurface} from "../ui/map/ProjectionSurface";
import "../ui/map/map.css";

/** Projection intentionally has no NativeStore, source adventure, private route or DM controls. */
export function ProjectionWorkspace({channelId}:{channelId:string}) {
  const [snapshot,setSnapshot]=useState<{channelId:string;dto:ProjectionDTO|null}|null>(null);
  useEffect(()=>{
    let active=true;
    setSnapshot(null);
    let unsubscribe:(()=>void)|undefined;
    const clear=()=>{if(active)setSnapshot({channelId,dto:null});};
    const connect=()=>{unsubscribe?.();clear();try{unsubscribe=subscribeProjection(channelId,dto=>{if(active)setSnapshot({channelId,dto});});}catch{clear();}};
    const hide=()=>{unsubscribe?.();unsubscribe=undefined;clear();};
    const show=(event:PageTransitionEvent)=>{if(event.persisted&&document.visibilityState!=="hidden")connect();};
    const visibility=()=>{if(document.visibilityState==="hidden")hide();else connect()};
    if(document.visibilityState!=="hidden")connect();
    document.addEventListener("visibilitychange",visibility);
    // Discard the old public scene and reauthorize through a new subscription after BFCache.
    window.addEventListener("pagehide",hide);window.addEventListener("pageshow",show);
    return()=>{active=false;unsubscribe?.();window.removeEventListener("pagehide",hide);window.removeEventListener("pageshow",show);document.removeEventListener("visibilitychange",visibility);};
  },[channelId]);
  const dto=snapshot?.channelId===channelId?snapshot.dto:null;
  return <main className="sc-b-projection" aria-label="Player projection"><ProjectionSurface dto={dto}/></main>;
}
