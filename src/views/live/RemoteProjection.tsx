import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { ProjectionDTO } from "../../domain/map/contracts";
import { validateProjectionDTO } from "../../domain/map/projection-dto";
import {ProjectionSurface} from "../../ui/map/ProjectionSurface";
import "../../ui/map/map.css";

/** No source package, map store, character or DM controls. Black is the default. */
export function RemoteProjection({dto,confirmed,disclosure,localNetwork=false,recovery}:{dto:ProjectionDTO|null;confirmed:boolean;disclosure?:ReactNode;localNetwork?:boolean;recovery?:ReactNode}){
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
 const allowed=(localNetwork||network)&&!hidden&&validated?validated:null;
 return <main className="sc-d-projection" aria-label="Remote projection"><ProjectionSurface dto={allowed}>
 {!hidden&&!confirmed&&recovery&&<div className="sc-projection-recovery">{recovery}</div>}
 {allowed&&!allowed.blackout&&disclosure&&<aside className="sc-f-projection-disclosure">{disclosure}</aside>}
 </ProjectionSurface></main>;
}
