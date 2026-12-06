import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import type {ProjectionDTO} from "../../domain/map/contracts";
import {blackoutProjection} from "../../domain/map/projection";
import {openProjectionPublisher,type ProjectionPublisher} from "../../app/projection-channel";
import {IconButton,Status} from "../../ui";
/** Same-PC confirmed public display, never the source adventure. */
export function LocalMapProjection({projection,confirmed,target}:{projection:ProjectionDTO;confirmed:boolean;target?:HTMLElement|null}){
 const [id]=useState(()=>crypto.randomUUID()),[error,setError]=useState(false);
 const publisher=useRef<ProjectionPublisher|null>(null),popup=useRef<Window|null>(null);
 const latest=useRef({projection,confirmed});latest.current={projection,confirmed};
 function publish(){const value=latest.current;if(!publisher.current)return;try{publisher.current.publish(value.confirmed?value.projection:blackoutProjection(value.projection.version));}catch{publisher.current.close();publisher.current=null;setError(true);}}
 function start(){if(!latest.current.confirmed)return;try{
  if(popup.current&&!popup.current.closed){popup.current.focus();if(!publisher.current)publisher.current=openProjectionPublisher(id);publish();return;}
  if(!publisher.current)publisher.current=openProjectionPublisher(id);
  const href=location.origin+location.pathname+"#/projection/"+id;
  const next=window.open(href,"sc_projection_"+id,"popup,width=1100,height=760");if(!next)throw Error("Popup blocked");popup.current=next;try{next.opener=null}catch{/* scoped channel */}
  publish();setError(false);
 }catch{publisher.current?.close();publisher.current=null;setError(true)}}
 useEffect(()=>{publish()},[projection,confirmed]);
 useEffect(()=>{const hide=()=>{publisher.current?.close();publisher.current=null;};const show=(event:PageTransitionEvent)=>{if(event.persisted&&popup.current&&!popup.current.closed&&latest.current.confirmed){publisher.current=openProjectionPublisher(id);publish();}};window.addEventListener("pagehide",hide);window.addEventListener("pageshow",show);return()=>{hide();window.removeEventListener("pagehide",hide);window.removeEventListener("pageshow",show)}},[id]);
 const control=<><IconButton label="Open projection window" icon="screen" disabled={!confirmed||typeof BroadcastChannel==="undefined"} onClick={start}/>{error&&<Status tone="error">Projection window unavailable. Allow pop-ups and retry.</Status>}</>;
 return target===undefined?control:target?createPortal(control,target):null;
}