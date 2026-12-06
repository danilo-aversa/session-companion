import {createContext,useCallback,useContext,useEffect,useId,useMemo,useState,useLayoutEffect,useRef,type ReactNode} from "react";
import {Glyph,type Theme,type GlyphName} from "../ui";
import {nativeHash,readNativeRoute} from "./native-router";
export type DMSection="library"|"characters"|"live"|"reader"|"settings";
type Mode="dm"|"guest"|"session";
type Context={reportLock:(id:string,locked:boolean)=>void;reportOwner:(sessionId:string|null)=>void;reportReader:(action:(()=>void)|null)=>void;rememberReader:(hash:string)=>void};
const Frame=createContext<Context|null>(null);
const items=[{id:"library",label:"Library",icon:"library"},{id:"characters",label:"Characters",icon:"person"},{id:"live",label:"Live session",icon:"project"},{id:"reader",label:"Reader",icon:"book"},{id:"settings",label:"Preferences",icon:"settings"}] as const satisfies readonly {id:DMSection;label:string;icon:GlyphName}[];
const hashes:Record<DMSection,string>={library:"#/adventures",characters:"#/characters",live:"#/live",reader:"#/adventures",settings:"#/settings"};
export function useDMFrameMounted(){return useContext(Frame)!==null}
export function useDMNavigationLock(locked:boolean){
 const report=useContext(Frame)?.reportLock,id=useId();
 useEffect(()=>{if(!report)return;report(id,locked);return()=>report(id,false);},[report,id,locked]);
}
export function useDMOwnerVisibility(sessionId:string,confirmedOwner:boolean){
 const report=useContext(Frame)?.reportOwner;
 useEffect(()=>{if(!report)return;report(confirmedOwner?sessionId:null);return()=>report(null);},[report,sessionId,confirmedOwner]);
}
export function useDMReaderAction(action:(()=>void)|null){const report=useContext(Frame)?.reportReader,current=useRef(action);current.current=action;const enabled=action!==null;useEffect(()=>{if(!report||!enabled)return;report(()=>current.current?.());return()=>report(null);},[report,enabled]);}
export function useDMReaderTarget(hash:string|null){const remember=useContext(Frame)?.rememberReader;useEffect(()=>{if(hash)remember?.(hash)},[hash,remember]);}
export function DMNavigationFrame({theme,active,mode,sessionId,children,onOwnerSession}:{theme:Theme;active:DMSection;mode:Mode;sessionId:string|undefined;children:ReactNode;onOwnerSession?:(id:string)=>void}){
 const [locks,setLocks]=useState<ReadonlySet<string>>(()=>new Set()),[owner,setOwner]=useState<string|null>(null);
 const reportLock=useCallback((id:string,locked:boolean)=>setLocks(old=>{if(old.has(id)===locked)return old;const next=new Set(old);if(locked)next.add(id);else next.delete(id);return next;}),[]);
 const lastSession=useRef<string|null>(null);
 const reportOwner=useCallback((id:string|null)=>{if(id){lastSession.current=id;onOwnerSession?.(id)}setOwner(id);},[onOwnerSession]);
 const readerAction=useRef<(()=>void)|null>(null),lastReader=useRef<string|null>(null);
 const reportReader=useCallback((action:(()=>void)|null)=>{readerAction.current=action},[]);
 const rememberReader=useCallback((hash:string)=>{lastReader.current=hash},[]);
 useEffect(()=>{const update=()=>{const route=readNativeRoute(location.hash);if(route&&route.page!=="native-library")lastReader.current=route.page==="reader"?location.hash:nativeHash({page:"reader",id:route.id,revision:route.revision});};update();window.addEventListener("hashchange",update);return()=>window.removeEventListener("hashchange",update)},[]);
 const context=useMemo(()=>({reportLock,reportOwner,reportReader,rememberReader}),[reportLock,reportOwner,reportReader,rememberReader]);
 const visible=mode==="dm"||mode==="session"&&sessionId!==undefined&&owner===sessionId;
 const header=useRef<HTMLElement>(null),strip=useRef<HTMLElement>(null);
 const maskId="sc-tab-cut-"+useId().replace(/[^a-zA-Z0-9_-]/g,"");
 const [mask,setMask]=useState<{w:number;h:number;path:string;edge:string}>({w:1,h:1,path:"",edge:""});
 useLayoutEffect(()=>{
   const bar=header.current,nav=strip.current;if(!bar||!nav)return;
   function measure(){if(!bar||!nav)return;const b=bar.getBoundingClientRect(),n=nav.getBoundingClientRect(),a=nav.querySelector<HTMLElement>('[data-active="true"]')?.getBoundingClientRect();if(!a)return;
    const l=a.left-b.left,r=a.right-b.left,y=a.top-b.top,h=b.height,rad=10;
    const left=Math.max(0,n.left-b.left),right=Math.min(b.width,n.right-b.left);
    const d="M"+(l-rad)+" "+h+"Q"+l+" "+h+" "+l+" "+(h-rad)+"V"+(y+rad)+"Q"+l+" "+y+" "+(l+rad)+" "+y+"H"+(r-rad)+"Q"+r+" "+y+" "+r+" "+(y+rad)+"V"+(h-rad)+"Q"+r+" "+h+" "+(r+rad)+" "+h+"Z";
    const inRange=r>left&&l<right;setMask({w:b.width,h,path:inRange?d:"",edge:inRange?"M0 "+h+"H"+(l-rad)+d.slice(d.indexOf("Q"),-1)+"H"+b.width:"M0 "+h+"H"+b.width});
   }
   measure();const ro=new ResizeObserver(measure);ro.observe(bar);ro.observe(nav);nav.addEventListener("scroll",measure,{passive:true});return()=>{ro.disconnect();nav.removeEventListener("scroll",measure)};
 },[visible,active]);
 const navigationTicket=useRef(0);
 function navigate(id:DMSection){if(locks.size)return;const ticket=++navigationTicket.current,from=location.hash;if(id==="reader"){const route=readNativeRoute(from);if(route&&route.page!=="native-library"){if(route.page!=="reader")location.hash=nativeHash({page:"reader",id:route.id,revision:route.revision});return;}if(active==="live"&&readerAction.current){readerAction.current();return;}location.hash=lastReader.current??hashes.reader;return;}if(id==="live"){void import("../data/browser-host").then(m=>{const session=m.currentActiveBrowserSession();if(navigationTicket.current===ticket&&location.hash===from)location.hash=session?"#/live/owner/"+session:hashes.live;},()=>{if(navigationTicket.current===ticket&&location.hash===from)location.hash=hashes.live});return}location.hash=hashes[id];}
 return <Frame.Provider value={context}><div className={visible?"sc-theme sc-dm-shell":"sc-dm-shell"} data-theme={theme} data-dm={visible}>
  {visible&&<header ref={header} className="sc-header sc-dm-chrome"><svg className="sc-browser-tab-background" aria-hidden="true" focusable="false" viewBox={`0 0 ${mask.w} ${mask.h}`} preserveAspectRatio="none"><defs><mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width={mask.w} height={mask.h}><rect width={mask.w} height={mask.h} fill="white"/><path d={mask.path} fill="black"/></mask></defs><rect width={mask.w} height={mask.h} fill="var(--sc-tab-sunken)" mask={`url(#${maskId})`}/><path className="sc-chrome-contour" d={mask.edge}/></svg><nav ref={strip} className="sc-browser-tabs" aria-label="Main navigation">
    {items.map(item=><div key={item.id} className="sc-browser-tab" data-active={active===item.id}>
      <button type="button" className="sc-browser-tab-label" aria-current={active===item.id?"page":undefined} disabled={locks.size>0} aria-label={item.label} title={item.label} onClick={()=>navigate(item.id)}><Glyph name={item.icon}/><span>{item.label}</span></button>
      <span className="sc-browser-tab-separator" aria-hidden="true"/>
    </div>)}
  </nav></header>}
  {children}
 </div></Frame.Provider>;
}
