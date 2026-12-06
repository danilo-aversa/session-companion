import { useEffect, useState } from "react";
import type { ProjectionDTO } from "../domain/map/contracts";
import { subscribeProjection } from "../app/projection-channel";
import { MapRenderer } from "../ui/map/MapRenderer";
import { useMeasuredSize } from "../ui/map/MapViewport";
import { fitView } from "../ui/map/camera";
import "../ui/map/map.css";

/** Projection intentionally has no NativeStore, source adventure, private route or DM controls. */
export function ProjectionWorkspace({channelId}:{channelId:string}) {
  const [snapshot,setSnapshot]=useState<{channelId:string;dto:ProjectionDTO|null}|null>(null);
  const {ref,size}=useMeasuredSize<HTMLDivElement>();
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
  const visible=dto&&!dto.blackout&&dto.bounds&&dto.shapes.length>0;
  return <main className="sc-b-projection" ref={ref} aria-label="Player projection">
    {visible&&dto?.bounds
      ? <MapRenderer items={dto.shapes} view={fitView(dto.bounds,size)} theme="obsidian" gridMm={dto.gridMm} grid width={size.width} height={size.height} projection/>
      : <div className="sc-b-projection-wait" role="status"><span className="sc-visually-hidden">{dto?.blackout?"Projection blacked out":dto?"No disclosed map":"Projection disconnected"}</span></div>}
  </main>;
}
