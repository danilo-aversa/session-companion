import {createContext,useCallback,useContext,useEffect,useId,useMemo,useState,useLayoutEffect,useRef,type ReactNode} from "react";
import {Glyph,type Theme,type GlyphName} from "../ui";
import {ArcaneField,SharedArcaneField} from "../ui/artwork";
import {nativeHash,readNativeRoute} from "./native-router";
export type DMSection="library"|"characters"|"live"|"reader"|"settings";
type Mode="dm"|"guest"|"session";
type Context={reportLock:(id:string,locked:boolean)=>void;reportOwner:(sessionId:string|null)=>void;reportReader:(action:(()=>void)|null)=>void;rememberReader:(hash:string)=>void};
const Frame=createContext<Context|null>(null);
const items=[{id:"library",label:"Library",icon:"library"},{id:"characters",label:"Characters",icon:"users"},{id:"live",label:"Live session",icon:"radio"},{id:"reader",label:"Reader",icon:"book"},{id:"settings",label:"Preferences",icon:"settings"}] as const satisfies readonly {id:DMSection;label:string;icon:GlyphName}[];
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
 const [shape,setShape]=useState<{w:number;h:number;curve:string;fill:string}|null>(null);
 useLayoutEffect(()=>{
 const bar=header.current,nav=strip.current;if(!bar||!nav)return;
 function measure(){if(!bar||!nav)return;const a=nav.querySelector('[aria-current="page"]');if(!a)return;const b=bar.getBoundingClientRect(),t=a.getBoundingClientRect(),w=b.width,hh=b.height;if(!w||!hh)return;
 const l=t.left-b.left,r=t.right-b.left,y=t.top-b.top,rr=Math.min(12,(r-l)/4,(hh-y)/3),shoulder=Math.max(0,Math.min(rr,l,w-r));
 const curve='M 0 '+hh+' H '+(l-shoulder)+' Q '+l+' '+hh+' '+l+' '+(hh-shoulder)+' V '+(y+rr)+' Q '+l+' '+y+' '+(l+rr)+' '+y+' H '+(r-rr)+' Q '+r+' '+y+' '+r+' '+(y+rr)+' V '+(hh-shoulder)+' Q '+r+' '+hh+' '+(r+shoulder)+' '+hh+' H '+w;
 const fill=curve+' V 0 H 0 Z';setShape(old=>old&&old.w===w&&old.h===hh&&old.curve===curve?old:{w,h:hh,curve,fill});}
 measure();const ro=new ResizeObserver(measure);ro.observe(bar);ro.observe(nav);Array.from(nav.children).forEach(el=>ro.observe(el));window.addEventListener("resize",measure);nav.addEventListener("scroll",measure,{passive:true});return()=>{ro.disconnect();window.removeEventListener("resize",measure);nav.removeEventListener("scroll",measure)};
 },[visible,active]);
 const content=useRef<HTMLDivElement>(null),previousSection=useRef(active);
 useLayoutEffect(()=>{const changed=previousSection.current!==active;previousSection.current=active;if(!changed||!visible||window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;const node=content.current;if(!node?.animate)return;const animation=node.animate([{opacity:.25},{opacity:1}],{duration:280,easing:"cubic-bezier(.22,.8,.25,1)"});return()=>animation.cancel();},[active,visible]);
 const navigationTicket=useRef(0);
 function navigate(id:DMSection){if(locks.size)return;const ticket=++navigationTicket.current,from=location.hash;if(id==="reader"){const route=readNativeRoute(from);if(route&&route.page!=="native-library"){if(route.page!=="reader")location.hash=nativeHash({page:"reader",id:route.id,revision:route.revision});return;}if(active==="live"&&readerAction.current){readerAction.current();return;}location.hash=lastReader.current??hashes.reader;return;}if(id==="live"){void import("../data/browser-host").then(m=>{const session=m.currentActiveBrowserSession();if(navigationTicket.current===ticket&&location.hash===from)location.hash=session?"#/live/owner/"+session:hashes.live;},()=>{if(navigationTicket.current===ticket&&location.hash===from)location.hash=hashes.live});return}location.hash=hashes[id];}
 return <Frame.Provider value={context}><div className={visible?"sc-theme sc-dm-shell":"sc-dm-shell"} data-theme={theme} data-dm={visible} data-section={active}>
  <div className="sc-persistent-arcane" aria-hidden="true"><ArcaneField/></div>
  {visible&&<header ref={header} className="sc-header sc-dm-chrome sc-chrome-v18">{shape&&<svg className="sc-browser-tab-background" aria-hidden="true" focusable="false" viewBox={`0 0 ${shape.w} ${shape.h}`} preserveAspectRatio="none"><path className="sc-chrome-fill" d={shape.fill}/><path className="sc-chrome-contour" d={shape.curve}/></svg>}<nav ref={strip} className="sc-browser-tabs" aria-label="Main navigation">
 {items.map(item=><button key={item.id} type="button" className="sc-browser-tab-label" aria-current={active===item.id?"page":undefined} disabled={locks.size>0} aria-label={item.label} title={item.label} onClick={()=>navigate(item.id)}><Glyph name={item.icon}/><span>{item.label}</span></button>)}
 </nav></header>}
  <SharedArcaneField.Provider value={visible}><div ref={content} className="sc-dm-route-content">{children}</div></SharedArcaneField.Provider>
 </div></Frame.Provider>;
}
