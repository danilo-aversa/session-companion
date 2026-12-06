import {createContext,useContext,useEffect,useId,useMemo,useRef,useState,type CSSProperties,type KeyboardEvent,type PointerEvent,type ReactNode} from "react";
import {Glyph,type GlyphName} from "./artwork";
import {IconButton} from "./primitives";
type Side="left"|"right";
type Entry={open:()=>boolean;locked:()=>boolean;close:()=>void};
type Group={register:(side:Side,entry:Entry)=>()=>void;request:(side:Side)=>boolean};
const DrawerGroup=createContext<Group|null>(null);
export function ChromeDrawerGroup({children}:{children:ReactNode}){
 const group=useMemo<Group>(()=>{const entries=new Map<Side,Entry>();return {register(side,entry){entries.set(side,entry);return()=>{if(entries.get(side)===entry)entries.delete(side)}},request(side){if(window.innerWidth>=820)return true;const other=entries.get(side==="left"?"right":"left");if(!other?.open())return true;if(other.locked())return false;other.close();return true}}},[]);
 return <DrawerGroup.Provider value={group}>{children}</DrawerGroup.Provider>;
}
export interface ChromeDrawerTab {id:string;label:string;icon:GlyphName;disabled?:boolean}
export const drawerMin=240,drawerMax=640;
export const clampDrawer=(n:number)=>Math.round(Math.max(drawerMin,Math.min(drawerMax,n)));
export function ChromeDrawer({side,active,tabs,onSelect,onClose,title,width,onWidth,children,actions,closeDisabled=false}:{side:"left"|"right";active:string|null;tabs:readonly ChromeDrawerTab[];onSelect:(id:string)=>void;onClose:()=>void;title:string;width:number;onWidth:(width:number)=>void;children:ReactNode;actions?:ReactNode;closeDisabled?:boolean}){
 const group=useContext(DrawerGroup),id=useId(),root=useRef<HTMLDivElement>(null),panel=useRef<HTMLElement>(null),strip=useRef<HTMLElement>(null);
 const drag=useRef<{id:number;x:number;width:number}|null>(null),[resizing,setResizing]=useState(false);
 const [limit,setLimit]=useState(drawerMax);
 useEffect(()=>{const measure=()=>{const available=window.innerWidth;setLimit(Math.max(drawerMin,Math.floor(Math.min(drawerMax,available>=820?(available-128)/2:available-104))));};measure();window.addEventListener("resize",measure);return()=>window.removeEventListener("resize",measure)},[]);
 const actual=Math.min(limit,clampDrawer(width));
 const state=useRef({active,closeDisabled,onClose});state.current={active,closeDisabled,onClose};
 useEffect(()=>group?.register(side,{open:()=>state.current.active!==null,locked:()=>state.current.closeDisabled,close:()=>state.current.onClose()}),[group,side]);
 useEffect(()=>{if(active!==null&&group&&!group.request(side)&&!state.current.closeDisabled)state.current.onClose()},[active,group,side,limit]);
 function start(e:PointerEvent<HTMLDivElement>){if(e.button!==0||drag.current)return;drag.current={id:e.pointerId,x:e.clientX,width:panel.current?.getBoundingClientRect().width??actual};e.currentTarget.focus({preventScroll:true});e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault();e.stopPropagation();setResizing(true);}
 function move(e:PointerEvent<HTMLDivElement>){const d=drag.current;if(d?.id!==e.pointerId)return;onWidth(Math.min(limit,clampDrawer(d.width+(side==="left"?1:-1)*(e.clientX-d.x))));}
 function end(e:PointerEvent<HTMLDivElement>){if(drag.current?.id!==e.pointerId)return;drag.current=null;setResizing(false);}
 function key(e:KeyboardEvent<HTMLDivElement>){const delta=e.key==="ArrowRight"?16:e.key==="ArrowLeft"?-16:0;if(!delta&&e.key!=="Home"&&e.key!=="End")return;e.preventDefault();onWidth(e.key==="Home"?drawerMin:e.key==="End"?limit:Math.min(limit,clampDrawer(actual+(side==="left"?1:-1)*delta)));}
 function close(){if(closeDisabled)return;strip.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus();onClose();}
 return <div ref={root} className="sc-edge-drawer" data-side={side} data-open={active!==null} data-resizing={resizing} data-kind={active??"closed"} style={{"--sc-drawer-width":actual+"px"} as CSSProperties}>
  <aside id={id} ref={panel} className="sc-edge-panel" aria-label={title} aria-hidden={active===null} inert={active===null}>
   <header className="sc-edge-heading"><h2>{title}</h2><div className="sc-edge-heading-actions">{actions}<IconButton label={"Close "+title} icon="close" disabled={closeDisabled} onClick={close}/></div></header>
   <div className="sc-edge-scroll">{children}</div>
  </aside>
  <nav ref={strip} className="sc-edge-tabs" aria-label={side==="left"?"Session drawer controls":"Map drawer controls"}>
   {tabs.map(t=><div key={t.id} className="sc-edge-slot" data-active={active===t.id}>
    <button className="sc-edge-tab" type="button" aria-expanded={active===t.id} aria-controls={id} aria-label={t.label} title={t.label} disabled={t.disabled||active===t.id&&closeDisabled} onClick={()=>{if(active===t.id)close();else if(!group||group.request(side))onSelect(t.id)}}><Glyph name={t.icon}/></button>
    {active===t.id&&<div className="sc-edge-handle" role="separator" aria-label={"Resize "+t.label+" drawer"} aria-orientation="vertical" aria-valuemin={drawerMin} aria-valuemax={limit} aria-valuenow={actual} tabIndex={0} title="Drag to resize" onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onKeyDown={key}/>}
   </div>)}
  </nav>
 </div>;
}
