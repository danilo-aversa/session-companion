import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import type {ProjectionDTO} from "../../domain/map/contracts";
import {openProjectionPublisher,type ProjectionPublisher} from "../../app/projection-channel";
import {Button,Glyph,Status} from "../../ui";
/** Same-PC, map only. The existing authority supplies the confirmed public projection DTO.
 * No draft map, source package, private Reader state or independent game writer. */
export function LocalMapProjection({projection,confirmed,target}:{projection:ProjectionDTO;confirmed:boolean;target?:HTMLElement|null}){
 const [id]=useState(()=>{try{return crypto.randomUUID()}catch{return null}}),[error,setError]=useState(false);
 const publisher=useRef<ProjectionPublisher|null>(null),opened=useRef(false);
 const latest=useRef({projection,confirmed});latest.current={projection,confirmed};
 function publish(){const value=latest.current;if(!publisher.current)return;try{publisher.current.publish(value.confirmed?value.projection:{...value.projection,blackout:true,bounds:null,shapes:[]});}catch{publisher.current.close();publisher.current=null;setError(true);}}
 function start(){if(!id||!latest.current.confirmed)return false;try{if(!publisher.current)publisher.current=openProjectionPublisher(id);opened.current=true;publish();setError(!publisher.current);return !!publisher.current;}catch{setError(true);return false;}}
 useEffect(()=>{if(opened.current&&confirmed&&!publisher.current)start();else publish()},[projection,confirmed]);
 useEffect(()=>{const hide=()=>{publisher.current?.close();publisher.current=null;};const show=(event:PageTransitionEvent)=>{if(event.persisted&&opened.current&&latest.current.confirmed)start();};window.addEventListener("pagehide",hide);window.addEventListener("pageshow",show);return()=>{hide();window.removeEventListener("pagehide",hide);window.removeEventListener("pageshow",show)}},[id]);
 const href=id?location.origin+location.pathname+"#/projection/"+id:null;
 const control=<div className="sc-actions">{confirmed&&href&&typeof BroadcastChannel!=="undefined"?<a className="sc-button sc-button--secondary" href={href} target="_blank" rel="noopener noreferrer" onClick={event=>{if(!start())event.preventDefault()}}><Glyph name="screen"/>Projection preview</a>:<Button icon="screen" disabled>Projection preview</Button>}{error&&<Status tone="error">Local projection unavailable. Retry from the Master window.</Status>}</div>;
 return target===undefined?control:target?createPortal(control,target):null;
}
