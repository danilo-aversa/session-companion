import { useEffect, useRef, useState } from "react";
import type { ProjectionDTO } from "../domain/map/contracts";
import { subscribeProjection,type ProjectionQR,type ProjectionSubscription,type ProjectionHandout } from "../app/projection-channel";
import type {MapMark,MapPing} from "../ui/map/annotations";
import {ProjectionSurface} from "../ui/map/ProjectionSurface";
import "../ui/map/map.css";

/** Projection intentionally has no NativeStore, source adventure, private route or DM controls. */
export function ProjectionWorkspace({channelId}:{channelId:string}) {
  const [snapshot,setSnapshot]=useState<{channelId:string;dto:ProjectionDTO|null;qr?:ProjectionQR;marks?:MapMark[];editKey?:string;ping?:MapPing;handout?:ProjectionHandout}|null>(null);
  const connection=useRef<ProjectionSubscription|null>(null);
  useEffect(()=>{
    let active=true;
    setSnapshot(null);
    let unsubscribe:ProjectionSubscription|undefined;
    const clear=()=>{if(active)setSnapshot({channelId,dto:null});};
    const connect=()=>{unsubscribe?.();clear();try{unsubscribe=subscribeProjection(channelId,(dto,qr,marks,editKey,ping,handout)=>{if(active)setSnapshot({channelId,dto,...(qr?{qr}:{}),...(marks?{marks}:{}),...(editKey?{editKey}:{}),...(ping?{ping}:{}),...(handout?{handout}:{})});});connection.current=unsubscribe;}catch{clear();}};
    const hide=()=>{unsubscribe?.();unsubscribe=undefined;connection.current=null;clear();};
    const show=(event:PageTransitionEvent)=>{if(event.persisted&&document.visibilityState!=="hidden")connect();};
    const visibility=()=>{if(document.visibilityState==="hidden")hide();else connect()};
    if(document.visibilityState!=="hidden")connect();
    document.addEventListener("visibilitychange",visibility);
    // Discard the old public scene and reauthorize through a new subscription after BFCache.
    window.addEventListener("pagehide",hide);window.addEventListener("pageshow",show);
    return()=>{active=false;unsubscribe?.();connection.current=null;window.removeEventListener("pagehide",hide);window.removeEventListener("pageshow",show);document.removeEventListener("visibilitychange",visibility);};
  },[channelId]);
  const dto=snapshot?.channelId===channelId?snapshot.dto:null;
  const qr=snapshot?.channelId===channelId&&snapshot.qr&&snapshot.qr.expiresAt>Date.now()?snapshot.qr:null;
  useEffect(()=>{if(!qr)return;const id=window.setTimeout(()=>setSnapshot(old=>old?(()=>{const next={...old};delete next.qr;return next})():null),Math.max(0,qr.expiresAt-Date.now()));return()=>window.clearTimeout(id)},[qr?.expiresAt,channelId]);
  const n=qr?.rows.length??0,path=qr?.rows.flatMap((row,y)=>row.map((cell,x)=>cell?`M${x} ${y}h1v1h-1z`:"")).join("")??"";
  const handout=snapshot?.channelId===channelId&&!qr?snapshot.handout:undefined;
  const editKey=snapshot?.channelId===channelId&&!qr&&!handout?snapshot.editKey:undefined;
  const [image,setImage]=useState<{key:string;url:string}|null>(null);
  const imageKey=handout?.image&&handout.imageKey?handout.id+":"+handout.imageKey:"";
  const latestImage=useRef(handout?.image);latestImage.current=handout?.image;
  useEffect(()=>{setImage(null);if(!imageKey||!latestImage.current)return;const url=URL.createObjectURL(latestImage.current);setImage({key:imageKey,url});return()=>URL.revokeObjectURL(url)},[imageKey]);
  return <main className="sc-b-projection" aria-label="Player projection"><ProjectionSurface dto={dto} ping={snapshot?.channelId===channelId?snapshot.ping:undefined} {...(editKey?{onPing:(point:import("../domain/map/contracts").Point)=>connection.current?.ping(editKey,point)}:{})} editor={editKey?{key:editKey,submit:(before,after)=>connection.current?.edit(editKey,before,after)??Promise.resolve(false)}:undefined} marks={snapshot?.channelId===channelId?snapshot.marks:undefined}>{qr&&<div className="sc-projection-qr"><svg role="img" aria-label="Public table QR" viewBox={`-4 -4 ${n+8} ${n+8}`} shapeRendering="crispEdges"><rect x="-4" y="-4" width={n+8} height={n+8} fill="white"/><path d={path} fill="black"/></svg></div>}{handout&&<article className="sc-projection-handout"><h1>{handout.title}</h1>{image&&image.key===imageKey&&<img src={image.url} alt={handout.title}/>}<p>{handout.text}</p></article>}</ProjectionSurface></main>;
}
