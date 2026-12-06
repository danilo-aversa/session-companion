import {createContext,useContext,useEffect,useId,useLayoutEffect,useMemo,useRef,useState,type CSSProperties,type KeyboardEvent,type PointerEvent,type ReactNode} from "react";
import {Glyph,type GlyphName} from "./artwork";
import {IconButton} from "./primitives";
type Side="left"|"right";
type Entry={open:()=>boolean;locked:()=>boolean;close:()=>void};
type Group={register:(side:Side,entry:Entry)=>()=>void;request:(side:Side)=>boolean};
const DrawerGroup=createContext<Group|null>(null);
export function ChromeDrawerGroup({children}:{children:ReactNode}){
 const group=useMemo<Group>(()=>{const entries=new Map<Side,Entry>();return {register(side,entry){entries.set(side,entry);return()=>{if(entries.get(side)===entry)entries.delete(side)}},request(side){if(window.innerWidth>=900)return true;const other=entries.get(side==="left"?"right":"left");if(!other?.open())return true;if(other.locked())return false;other.close();return true}}},[]);
 return <DrawerGroup.Provider value={group}>{children}</DrawerGroup.Provider>;
}
export function useChromeDrawerGroup(){return useContext(DrawerGroup);}
export interface ChromeDrawerTab {id:string;label:string;icon:GlyphName;disabled?:boolean}
export const drawerMin=220,drawerMax=1600;
export const clampDrawer=(n:number)=>Math.round(Math.max(drawerMin,Math.min(drawerMax,n)));
export function ChromeDrawer({side,active,tabs,onSelect,onClose,title,width,onWidth,children,actions,closeDisabled=false}:{side:"left"|"right";active:string|null;tabs:readonly ChromeDrawerTab[];onSelect:(id:string)=>void;onClose:()=>void;title:string;width:number;onWidth:(width:number)=>void;children:ReactNode;actions?:ReactNode;closeDisabled?:boolean}){
 const group=useContext(DrawerGroup),id=useId(),root=useRef<HTMLDivElement>(null),panel=useRef<HTMLElement>(null),strip=useRef<HTMLElement>(null);
 const drag=useRef<{id:number;x:number;width:number}|null>(null),[resizing,setResizing]=useState(false);
 const [dimensions,setDimensions]=useState({w:350,height:700,gap:10,min:220,max:350});
 useLayoutEffect(()=>{const node=root.current,parent=node?.parentElement;if(!node||!parent)return;
 const measure=()=>{const available=parent.clientWidth,small=window.innerWidth<900,max=Math.max(1,Math.floor(small?available-(window.innerWidth<=600?104:112):(available-220)/2)),min=Math.min(max,small?220:260),w=node.clientWidth,height=node.clientHeight,gap=parseFloat(getComputedStyle(node).getPropertyValue("--sc-edge-gap"))||10;if(w&&height)setDimensions(old=>old.w===w&&old.height===height&&old.gap===gap&&old.min===min&&old.max===max?old:{w,height,gap,min,max});};measure();const ro=new ResizeObserver(measure);ro.observe(node);ro.observe(parent);window.addEventListener("resize",measure);return()=>{ro.disconnect();window.removeEventListener("resize",measure)}},[]);
 const {w,height,gap,min,max:limit}=dimensions;
 const actual=Math.max(min,Math.min(limit,width));
 const depth=50,span=66,rr=12,shoulder=12,begin=(height-(tabs.length*span+(tabs.length-1)*gap))/2,activeIndex=tabs.findIndex(t=>t.id===active);
 let contour=`M0 0 H${w-rr} Q${w} 0 ${w} ${rr}`;
 if(activeIndex>=0){const y=begin+activeIndex*(span+gap),b=y+span;contour+=` V${y-shoulder} Q${w} ${y} ${w+shoulder} ${y} H${w+depth-rr} Q${w+depth} ${y} ${w+depth} ${y+rr} V${b-rr} Q${w+depth} ${b} ${w+depth-rr} ${b} H${w+shoulder} Q${w} ${b} ${w} ${b+shoulder}`;}
 contour+=` V${height-rr} Q${w} ${height} ${w-rr} ${height} H0 Z`;
 const state=useRef({active,closeDisabled,onClose});state.current={active,closeDisabled,onClose};
 useEffect(()=>group?.register(side,{open:()=>state.current.active!==null,locked:()=>state.current.closeDisabled,close:()=>state.current.onClose()}),[group,side]);
 useEffect(()=>{if(active!==null&&group&&!group.request(side)&&!state.current.closeDisabled)state.current.onClose()},[active,group,side,limit]);
 function start(e:PointerEvent<HTMLDivElement>){if(e.button!==0||drag.current)return;drag.current={id:e.pointerId,x:e.clientX,width:panel.current?.getBoundingClientRect().width??actual};e.currentTarget.focus({preventScroll:true});e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault();e.stopPropagation();setResizing(true);}
 function move(e:PointerEvent<HTMLDivElement>){const d=drag.current;if(d?.id!==e.pointerId)return;onWidth(Math.max(min,Math.min(limit,Math.round(d.width+(side==="left"?1:-1)*(e.clientX-d.x)))));}
 function end(e:PointerEvent<HTMLDivElement>){if(drag.current?.id!==e.pointerId)return;drag.current=null;setResizing(false);}
 function key(e:KeyboardEvent<HTMLDivElement>){const step=e.shiftKey?32:16,delta=e.key==="ArrowRight"?step:e.key==="ArrowLeft"?-step:0;if(!delta&&e.key!=="Home"&&e.key!=="End")return;e.preventDefault();onWidth(e.key==="Home"?min:e.key==="End"?limit:Math.max(min,Math.min(limit,actual+(side==="left"?1:-1)*delta)));}
 useEffect(()=>{if(active===null)return;const escape=(e:globalThis.KeyboardEvent)=>{if(e.key==="Escape"&&!document.querySelector("dialog[open]")&&!state.current.closeDisabled)state.current.onClose();};window.addEventListener("keydown",escape);return()=>window.removeEventListener("keydown",escape)},[active]);
 function close(){if(closeDisabled)return;strip.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus();onClose();}
 return <div ref={root} className="sc-edge-drawer" data-side={side} data-open={active!==null} data-resizing={resizing} data-kind={side==="right"?"map":active==="tools"?"tools":"table"} style={{"--sc-drawer-width":actual+"px"} as CSSProperties}>
  <div className="sc-edge-visual" aria-hidden="true" style={{width:w+depth,height}}><div className="sc-edge-material" style={{clipPath:`path("${contour}")`}}/><svg className="sc-edge-outline" viewBox={`0 0 ${w+depth} ${height}`} focusable="false"><path d={contour} fill="none" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke"/></svg></div>
  <aside id={id} ref={panel} className="sc-edge-panel" aria-label={title} aria-hidden={active===null} inert={active===null}>
   <header className="sc-edge-heading"><h2>{title}</h2><div className="sc-edge-heading-actions">{actions}<IconButton label={"Close "+title} icon="close" disabled={closeDisabled} onClick={close}/></div></header>
   <div className="sc-edge-scroll">{children}</div>
  </aside>
  <nav ref={strip} className="sc-edge-tabs" aria-label={side==="left"?"Session drawer controls":"Map drawer controls"}>
   {tabs.map(t=><div key={t.id} className="sc-edge-slot" data-active={active===t.id}>
    <button className="sc-edge-tab" type="button" aria-expanded={active===t.id} aria-controls={id} aria-label={t.label} title={t.label} disabled={t.disabled||active===t.id&&closeDisabled} onClick={()=>{if(active===t.id)close();else if(!group||group.request(side))onSelect(t.id)}}><Glyph name={t.icon}/></button>
    {active===t.id&&<div className="sc-edge-handle" role="separator" aria-label={"Resize "+t.label+" drawer"} aria-orientation="vertical" aria-valuemin={min} aria-valuemax={limit} aria-valuenow={actual} tabIndex={0} title="Drag to resize" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onKeyDown={key}/>}
   </div>)}
  </nav>
 </div>;
}
