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
    try{unsubscribe=subscribeProjection(channelId,dto=>{if(active)setSnapshot({channelId,dto});});}
    catch{clear();}
    // Never retain an old public scene when the document is restored from BFCache.
    window.addEventListener("pagehide",clear);
    return()=>{active=false;unsubscribe?.();window.removeEventListener("pagehide",clear);};
  },[channelId]);
  const dto=snapshot?.channelId===channelId?snapshot.dto:null;
  const visible=dto&&!dto.blackout&&dto.bounds&&dto.shapes.length>0;
  return <main className="sc-b-projection" ref={ref} aria-label="Player projection">
    {visible&&dto?.bounds
      ? <MapRenderer items={dto.shapes} view={fitView(dto.bounds,size)} theme="obsidian" gridMm={dto.gridMm} grid width={size.width} height={size.height} projection/>
      : <div className="sc-b-projection-wait" role="status">{dto?.blackout ? <span className="sc-visually-hidden">Projection blacked out</span> : dto ? "No disclosed map" : "Projection disconnected"}</div>}
  </main>;
}
