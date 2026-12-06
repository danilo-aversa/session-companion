import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { ProjectionDTO } from "../../domain/map/contracts";
import { validateProjectionDTO } from "../../domain/map/projection-dto";
import { MapRenderer } from "../../ui/map/MapRenderer";
import { useMeasuredSize } from "../../ui/map/MapViewport";
import { fitView } from "../../ui/map/camera";
import "../../ui/map/map.css";

/** No source package, map store, character or DM controls. Black is the default. */
export function RemoteProjection({dto,confirmed,disclosure,localNetwork=false,recovery}:{dto:ProjectionDTO|null;confirmed:boolean;disclosure?:ReactNode;localNetwork?:boolean;recovery?:ReactNode}){
 const {ref,size}=useMeasuredSize<HTMLDivElement>();
 const [network,setNetwork]=useState(()=>typeof navigator!=="undefined"&&navigator.onLine);
 const [hidden,setHidden]=useState(()=>typeof document!=="undefined"&&document.visibilityState==="hidden");
 useEffect(()=>{
  const off=()=>setNetwork(false);const on=()=>setNetwork(navigator.onLine);
  const visibility=()=>setHidden(document.visibilityState==="hidden");
  const pagehide=()=>{setNetwork(false);setHidden(true);};
  window.addEventListener("offline",off);window.addEventListener("online",on);window.addEventListener("pagehide",pagehide);window.addEventListener("pageshow",on);window.addEventListener("pageshow",visibility);
  document.addEventListener("visibilitychange",visibility);
  return()=>{window.removeEventListener("offline",off);window.removeEventListener("online",on);window.removeEventListener("pagehide",pagehide);window.removeEventListener("pageshow",on);window.removeEventListener("pageshow",visibility);document.removeEventListener("visibilitychange",visibility);};
 },[]);
 const validated=useMemo(()=>{if(!confirmed||!dto)return null;try{return validateProjectionDTO(dto);}catch{return null;}},[dto,confirmed]);
 const visible=(localNetwork||network)&&!hidden&&validated&&!validated.blackout&&validated.bounds&&validated.shapes.length>0;
 return <main className="sc-d-projection" ref={ref} aria-label="Remote projection">
  {visible&&validated.bounds?<MapRenderer projection items={validated.shapes} view={fitView(validated.bounds,size)} theme="obsidian" gridMm={validated.gridMm} grid width={size.width} height={size.height}/>:<div className="sc-d-projection-black" role="status"><span className="sc-visually-hidden">Projection blacked out</span></div>}
  {!hidden&&!confirmed&&recovery&&<div className="sc-projection-recovery">{recovery}</div>}
  {(localNetwork||network)&&!hidden&&validated&&!validated.blackout&&disclosure&&<aside className="sc-f-projection-disclosure">{disclosure}</aside>}
 </main>;
}
