import { useEffect, useLayoutEffect, useImperativeHandle, useRef, useState, type Ref, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { fitView, normalizeView, panView, zoomView, type PixelSize, type ViewRect } from "./camera";

export function useMeasuredSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [measured,setMeasured]=useState<PixelSize|null>(null);
  // Measure before paint. A hidden or not-yet-laid-out viewport is not a
  // drawable 1px square: it has no valid camera or world-to-pixel scale.
  useLayoutEffect(()=>{
    const node=ref.current;
    if(!node)return;
    const measure=()=>{const width=node.clientWidth,height=node.clientHeight;setMeasured(old=>width>1&&height>1?(old?.width===width&&old?.height===height?old:{width,height}):null);};
    measure();
    const observer=new ResizeObserver(measure);observer.observe(node);
    return()=>observer.disconnect();
  },[]);
  return {ref,size:measured??{width:1,height:1},ready:measured!==null};
}
interface Contact { x:number;y:number }
function center(points:Contact[]):Contact {return points.length===2?{x:(points[0]!.x+points[1]!.x)/2,y:(points[0]!.y+points[1]!.y)/2}:points[0]!;}
function span(points:Contact[]):number {return points.length===2?Math.hypot(points[0]!.x-points[1]!.x,points[0]!.y-points[1]!.y):0;}
export interface MapViewportHandle {zoom(factor:number):void;fit():void;fitBounds(bounds:ViewRect):void;currentView():ViewRect}
export function MapViewport({bounds,view,onView,children,controls,onZoomChange,sceneKey}:{sceneKey?:string;bounds:ViewRect;view?:ViewRect|null;onView?:(view:ViewRect)=>void;children:(view:ViewRect,size:PixelSize)=>ReactNode;controls?:Ref<MapViewportHandle>;onZoomChange?:(percent:number)=>void}) {
  const {ref,size,ready}=useMeasuredSize<HTMLDivElement>();
  const [localView,setLocalView]=useState<ViewRect|null>(null);
  const fit=fitView(bounds,size);
  const requested=view===undefined?localView:view;
  const actual=requested?normalizeView(requested,fit):fit;
  useEffect(()=>{if(ready)onZoomChange?.(Math.round(fit.width/actual.width*100));},[ready,onZoomChange,fit.width,actual.width]);
  const update=onView??setLocalView;
  const live=useRef({actual,fit,onView:update});live.current={actual,fit,onView:update};
  const points=useRef(new Map<number,Contact>());
  const start=useRef<Contact|null>(null);
  const drag=useRef(false);
  const suppressUntil=useRef(0);
  const [dragging,setDragging]=useState(false);
  // Retain the measured viewport and its ResizeObserver when a floor changes;
  // terminate any gesture belonging to the departing scene.
  useLayoutEffect(()=>{const node=ref.current;for(const id of points.current.keys()){if(node?.hasPointerCapture(id))node.releasePointerCapture(id);}points.current.clear();start.current=null;drag.current=false;suppressUntil.current=0;setDragging(false);},[sceneKey]);
  const apply=(value:ViewRect)=>{live.current.actual=value;live.current.onView(value);};
  useImperativeHandle(controls,()=>({zoom(factor){const c=live.current;apply(zoomView(c.actual,c.fit,factor));},fit(){apply(live.current.fit);},fitBounds(target){const node=ref.current,rect=node?.getBoundingClientRect();const measured=node&&rect?{width:Math.max(1,node.clientWidth||rect.width),height:Math.max(1,node.clientHeight||rect.height)}:size;apply(normalizeView(fitView(target,measured),fitView(bounds,measured)));},currentView(){return {...live.current.actual};}}));
  const normalized=(clientX:number,clientY:number)=>{const rect=ref.current?.getBoundingClientRect();return rect?{x:(clientX-rect.left)/rect.width,y:(clientY-rect.top)/rect.height}:{x:.5,y:.5};};
  useEffect(()=>{
    const node=ref.current;if(!node)return;
    const wheel=(event:WheelEvent)=>{
      event.preventDefault();
      const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?Math.max(1,node.clientHeight):1);
      const current=live.current;
      const next=zoomView(current.actual,current.fit,Math.exp(Math.max(-1,Math.min(1,-delta*.0015))),normalized(event.clientX,event.clientY));
      current.actual=next;current.onView(next);
    };
    node.addEventListener("wheel",wheel,{passive:false});
    return()=>node.removeEventListener("wheel",wheel);
  },[ref]);

  function pointerDown(event:ReactPointerEvent<HTMLDivElement>){
    if(!ready||event.pointerType==="mouse"&&event.button!==0)return;
    if(points.current.size>=2)return;
    if(points.current.size===0){suppressUntil.current=0;start.current={x:event.clientX,y:event.clientY};drag.current=false;event.currentTarget.focus({preventScroll:true});}
    points.current.set(event.pointerId,{x:event.clientX,y:event.clientY});
    if(points.current.size===2){
      drag.current=true;setDragging(true);
      for(const id of points.current.keys()){try{event.currentTarget.setPointerCapture(id);}catch{/* Pointer may have ended before capture. */}}
    }
  }
  function pointerMove(event:ReactPointerEvent<HTMLDivElement>){
    if(!points.current.has(event.pointerId))return;
    const previous=Array.from(points.current.values());
    const nextPoint={x:event.clientX,y:event.clientY};
    points.current.set(event.pointerId,nextPoint);
    if(!drag.current){
      if(!start.current||Math.hypot(nextPoint.x-start.current.x,nextPoint.y-start.current.y)<4)return;
      drag.current=true;setDragging(true);
      try{event.currentTarget.setPointerCapture(event.pointerId);}catch{/* Pointer may have ended before capture. */}
    }
    const next=Array.from(points.current.values()),a=center(previous),b=center(next);
    const current=live.current;
    let v=current.actual;
    if(previous.length===2&&next.length===2&&span(previous)>0&&span(next)>0){
      v=zoomView(v,current.fit,span(next)/span(previous),normalized(a.x,a.y));
    }
    const rect=event.currentTarget.getBoundingClientRect();
    apply(panView(v,current.fit,(b.x-a.x)/Math.max(1,rect.width),(b.y-a.y)/Math.max(1,rect.height)));
  }
  function pointerEnd(event:ReactPointerEvent<HTMLDivElement>){
    if(!points.current.delete(event.pointerId))return;
    if(drag.current)suppressUntil.current=performance.now()+350;
    if(points.current.size===0){start.current=null;drag.current=false;setDragging(false);}
  }
  return <div ref={ref} className="sc-b-viewport" data-dragging={dragging} data-measured={ready} data-scene={sceneKey}
    role="region" aria-label="Interactive map" tabIndex={0}
    onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={pointerEnd} onLostPointerCapture={pointerEnd}
    onPointerLeave={event=>{if(!event.currentTarget.hasPointerCapture(event.pointerId))pointerEnd(event);}}
    onClickCapture={event=>{if(performance.now()<suppressUntil.current){event.preventDefault();event.stopPropagation();}}}
    onKeyDown={event=>{
      if(!ready||event.target!==event.currentTarget)return;
      const c=live.current;let next:ViewRect;
      switch(event.key){
        case "+":case "=": next=zoomView(c.actual,c.fit,1.25);break;
        case "-": next=zoomView(c.actual,c.fit,.8);break;
        case "Home": next=c.fit;break;
        case "ArrowLeft":next=panView(c.actual,c.fit,.12,0);break;
        case "ArrowRight":next=panView(c.actual,c.fit,-.12,0);break;
        case "ArrowUp":next=panView(c.actual,c.fit,0,.12);break;
        case "ArrowDown":next=panView(c.actual,c.fit,0,-.12);break;
        default:return;
      }
      event.preventDefault();apply(next);
    }}>{ready?children(actual,size):null}</div>;
}
