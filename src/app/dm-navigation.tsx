import {createContext,useCallback,useContext,useEffect,useId,useMemo,useState,type ReactNode} from "react";
import type {Theme} from "../ui";
export type DMSection="library"|"characters"|"studio"|"live"|"settings";
type Mode="dm"|"guest"|"session";
type Context={reportLock:(id:string,locked:boolean)=>void;reportOwner:(sessionId:string|null)=>void};
const Frame=createContext<Context|null>(null);
const items=[{id:"library",label:"Library"},{id:"characters",label:"Characters"},{id:"studio",label:"Studio"},{id:"live",label:"Live session"},{id:"settings",label:"Preferences"}] as const;
const hashes:Record<DMSection,string>={library:"#/adventures",characters:"#/characters",studio:"#/studio",live:"#/live",settings:"#/settings"};
export function useDMFrameMounted(){return useContext(Frame)!==null}
export function useDMNavigationLock(locked:boolean){
 const report=useContext(Frame)?.reportLock,id=useId();
 useEffect(()=>{if(!report)return;report(id,locked);return()=>report(id,false);},[report,id,locked]);
}
export function useDMOwnerVisibility(sessionId:string,confirmedOwner:boolean){
 const report=useContext(Frame)?.reportOwner;
 useEffect(()=>{if(!report)return;report(confirmedOwner?sessionId:null);return()=>report(null);},[report,sessionId,confirmedOwner]);
}
export function DMNavigationFrame({theme,active,mode,sessionId,children}:{theme:Theme;active:DMSection;mode:Mode;sessionId:string|undefined;children:ReactNode}){
 const [locks,setLocks]=useState<ReadonlySet<string>>(()=>new Set()),[owner,setOwner]=useState<string|null>(null);
 const reportLock=useCallback((id:string,locked:boolean)=>setLocks(old=>{if(old.has(id)===locked)return old;const next=new Set(old);if(locked)next.add(id);else next.delete(id);return next;}),[]);
 const reportOwner=useCallback((id:string|null)=>setOwner(id),[]);
 const context=useMemo(()=>({reportLock,reportOwner}),[reportLock,reportOwner]);
 const visible=mode==="dm"||mode==="session"&&sessionId!==undefined&&owner===sessionId;
 return <Frame.Provider value={context}><div className={visible?"sc-theme sc-dm-shell":"sc-dm-shell"} data-theme={theme} data-dm={visible}>
  {visible&&<header className="sc-header sc-dm-chrome"><nav className="sc-browser-tabs" aria-label="Main navigation">
    {items.map(item=><div key={item.id} className="sc-browser-tab" data-active={active===item.id}>
      <button type="button" className="sc-browser-tab-label" aria-current={active===item.id?"page":undefined} disabled={locks.size>0} onClick={()=>{if(!locks.size)location.hash=hashes[item.id];}}>{item.label}</button>
      <span className="sc-browser-tab-separator" aria-hidden="true"/>
    </div>)}
  </nav></header>}
  {children}
 </div></Frame.Provider>;
}
