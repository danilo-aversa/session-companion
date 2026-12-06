import {useEffect,useRef,useState,type ReactNode} from "react";
import type {ProjectionDTO} from "../../domain/map/contracts";
import {MapRenderer} from "./MapRenderer";
import {MapViewport,useMeasuredSize,type MapViewportHandle} from "./MapViewport";
import {MapAnnotations,ProjectionMarks} from "./MapAnnotations";
import type {MapMark,MapPing} from "./annotations";
import {fitView,type ViewRect,type PixelSize} from "./camera";
import {Glyph} from "../artwork";
import "./map.css";
/** Only filtered public geometry enters this component. Camera is receiver-local. */
export function ProjectionSurface({dto,children,marks,editor,ping,onPing}:{ping?:MapPing|undefined;onPing?:(point:import("../../domain/map/contracts").Point)=>void;editor?:{key:string;submit:(before:MapMark[],after:MapMark[])=>Promise<boolean>}|undefined;marks?:MapMark[]|undefined;dto:ProjectionDTO|null;children?:ReactNode}){
 const {ref,size,ready}=useMeasuredSize<HTMLDivElement>(),camera=useRef<MapViewportHandle>(null);
 const [manual,setManual]=useState(false),[view,setView]=useState<ViewRect|null>(null),[controls,setControls]=useState(false),[full,setFull]=useState(false),[error,setError]=useState(false);
 const timer=useRef<number|undefined>(undefined);
 const visible=!!dto&&!dto.blackout&&!!dto.bounds&&dto.shapes.length>0;
 function wake(){setControls(true);window.clearTimeout(timer.current);timer.current=window.setTimeout(()=>setControls(false),2600)}
 useEffect(()=>{const change=()=>setFull(!!document.fullscreenElement);document.addEventListener("fullscreenchange",change);return()=>{window.clearTimeout(timer.current);document.removeEventListener("fullscreenchange",change)}},[]);
 async function fullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();setError(false)}catch{setError(true)}}
 const draw=(v:ViewRect,s:PixelSize)=>dto?<><MapRenderer items={dto.shapes} view={v} theme="obsidian" gridMm={dto.gridMm} fixedGrid grid width={s.width} height={s.height} projection/>{editor&&dto.bounds?<MapAnnotations key={editor.key} ping={ping} {...(onPing?{onPing}:{})} onFocusPin={point=>{setManual(true);setView({...v,x:point.x-v.width/2,y:point.y-v.height/2})}} gridMm={dto.gridMm} storageKey="" floorId={editor.key} bounds={dto.bounds} view={v} size={s} party={[]} remote={{marks:marks??[],submit:editor.submit}}/>:marks?.length||ping?<ProjectionMarks marks={marks??[]} ping={ping} view={v} gridMm={dto.gridMm}/>:null}</>:null;
 return <div ref={ref} className="sc-projection-surface" onPointerMove={wake} onPointerDown={wake} onFocusCapture={wake} data-controls={controls}>
 {ready&&visible&&dto?.bounds?(manual?<MapViewport bounds={dto.bounds} view={view} onView={setView} controls={camera}>{draw}</MapViewport>:draw(fitView(dto.bounds,size),size)):<div className="sc-b-projection-wait"><span className="sc-visually-hidden">Projection blacked out or disconnected</span></div>}
 {children}
 <div className="sc-projection-chrome" role="group" aria-label="Projection controls">
 <button type="button" aria-pressed={!manual} onClick={()=>{setManual(false);setView(null)}}>Auto follow</button><button type="button" aria-pressed={manual} onClick={()=>setManual(true)}>Manual</button>
 {manual&&<><button type="button" aria-label="Zoom out" onClick={()=>camera.current?.zoom(.8)}><Glyph name="minus"/></button><button type="button" aria-label="Zoom in" onClick={()=>camera.current?.zoom(1.25)}><Glyph name="plus"/></button><button type="button" aria-label="Fit projection" onClick={()=>{setView(null);camera.current?.fit()}}><Glyph name="fit"/></button></>}
 <button type="button" aria-label={full?"Exit fullscreen":"Enter fullscreen"} title={full?"Exit fullscreen":"Enter fullscreen"} onClick={()=>void fullscreen()}><Glyph name="screen"/></button>{error&&<span role="alert">Fullscreen unavailable</span>}
 </div></div>;
}