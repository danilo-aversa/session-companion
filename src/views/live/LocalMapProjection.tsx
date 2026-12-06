import {useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from "react";
import {createPortal} from "react-dom";
import type {ProjectionDTO} from "../../domain/map/contracts";
import {blackoutProjection} from "../../domain/map/projection";
import {openProjectionPublisher,type ProjectionPublisher,type ProjectionQR,type ProjectionHandout} from "../../app/projection-channel";
import {sceneSignature,type MarkPublication} from "../../ui/map/annotations";
import {IconButton,Status} from "../../ui";
import {currentTableAdmission,subscribeTableAdmission} from "../../data/browser-host";
import {tableLink} from "../../app/live-router";
import {inviteQrMatrix} from "../../domain/live/qr";
/** Same-PC confirmed public display, never the source adventure. */
export function LocalMapProjection({projection,confirmed,target,sessionId,showQR=false,marks,handout}:{handout?:ProjectionHandout|null;marks?:MarkPublication|null;sessionId?:string;showQR?:boolean;projection:ProjectionDTO;confirmed:boolean;target?:HTMLElement|null}){
 const [id]=useState(()=>crypto.randomUUID()),[error,setError]=useState(false);
 const publisher=useRef<ProjectionPublisher|null>(null),popup=useRef<Window|null>(null);
 const admission=useSyncExternalStore(subscribeTableAdmission,currentTableAdmission,()=>null);
 const eligible=confirmed&&showQR&&admission?.sessionId===sessionId&&admission?.status==="ready"?admission:null;
 const token=eligible?.token,expires=eligible?.expiresAt;
 const [qr,setQR]=useState<{token:string;value:ProjectionQR}|null>(null);
 useEffect(()=>{let alive=true;setQR(null);if(token&&expires&&Date.parse(expires)>Date.now()){try{void inviteQrMatrix(tableLink(token)).then(rows=>{if(alive)setQR({token,value:{rows,expiresAt:Date.parse(expires)}})},()=>{if(alive)setError(true)})}catch{setError(true)}}return()=>{alive=false}},[token,expires]);
 const publicQR=eligible&&qr&&qr.token===token&&qr.value.expiresAt>Date.now()?qr.value:null;
 const publicMarks=confirmed&&!projection.blackout&&marks?.signature===sceneSignature(projection)?marks.marks:undefined;
 const editor=confirmed&&!publicQR&&!projection.blackout&&marks?.signature===sceneSignature(projection)?marks.editor:undefined;
 const publicPing=confirmed&&!projection.blackout&&marks?.signature===sceneSignature(projection)?marks.ping:undefined;
 const publicHandout=confirmed&&!publicQR?handout??undefined:undefined;
 const latest=useRef({projection,confirmed,publicQR,publicMarks,editor,publicPing,publicHandout});latest.current={projection,confirmed,publicQR,publicMarks,editor,publicPing,publicHandout};
 function publish(){const value=latest.current;if(!publisher.current)return;try{publisher.current.publish(value.confirmed?value.projection:blackoutProjection(value.projection.version),value.confirmed?value.publicQR:null,value.confirmed?value.publicMarks:undefined,value.confirmed?value.editor:undefined,value.publicPing,value.publicHandout);}catch{publisher.current.close();publisher.current=null;setError(true);}}
 function start(){if(!latest.current.confirmed)return;try{
  if(popup.current&&!popup.current.closed){popup.current.focus();if(!publisher.current)publisher.current=openProjectionPublisher(id);publish();return;}
  if(!publisher.current)publisher.current=openProjectionPublisher(id);
  const href=location.origin+location.pathname+"#/projection/"+id;
  const next=window.open(href,"sc_projection_"+id,"popup,width=1100,height=760");if(!next)throw Error("Popup blocked");popup.current=next;try{next.opener=null}catch{/* scoped channel */}
  publish();setError(false);
 }catch{publisher.current?.close();publisher.current=null;setError(true)}}
 useLayoutEffect(()=>{publish()},[projection,confirmed,publicQR,publicMarks,editor,publicPing,publicHandout]);
 useEffect(()=>{const hide=()=>{publisher.current?.close();publisher.current=null;};const show=(event:PageTransitionEvent)=>{if(event.persisted&&popup.current&&!popup.current.closed&&latest.current.confirmed){publisher.current=openProjectionPublisher(id);publish();}};window.addEventListener("pagehide",hide);window.addEventListener("pageshow",show);return()=>{hide();window.removeEventListener("pagehide",hide);window.removeEventListener("pageshow",show)}},[id]);
 const control=<><IconButton label="Open projection window" icon="screen" disabled={!confirmed||typeof BroadcastChannel==="undefined"} onClick={start}/>{error&&<Status tone="error">Projection window unavailable. Allow pop-ups and retry.</Status>}</>;
 return target===undefined?control:target?createPortal(control,target):null;
}