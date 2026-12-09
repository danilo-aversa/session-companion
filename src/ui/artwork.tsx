import {createContext,useContext,useEffect,useId,useState,useSyncExternalStore,type CSSProperties,type ReactNode} from "react";
import {readArcaneGlints,subscribeArcaneGlints} from "../app/preferences";

/** Software-owned decoration; never participates in an accessible name or interaction. */
export function Sigil({ className = "" }: { className?: string }) {
  return <svg className={`sc-sigil ${className}`} viewBox="0 0 64 64" fill="none" stroke="currentColor"
    strokeWidth="1.25" aria-hidden="true" focusable="false">
    <circle cx="32" cy="32" r="26" opacity=".8" />
    <circle cx="32" cy="32" r="19" opacity=".32" />
    <path d="M32 13 51 32 32 51 13 32Z" strokeLinejoin="round" />
    <path d="M32 23v18M23 32h18" opacity=".55" />
    <circle cx="32" cy="32" r="2" fill="currentColor" stroke="none" />
  </svg>;
}

export type GlyphName = "play" | "library" | "settings" | "download" | "trash" | "info" | "check" | "warning" | "spark" | "file" | "book" | "bookmark" | "search" | "reference" | "back" | "next" | "close" | "chevron" | "upload" | "map" | "layers" | "grid" | "zoom-in" | "zoom-out" | "fit" | "project" | "eye" | "eye-off" | "reset" | "pan" | "sun" | "moon" | "person" | "heart" | "shield" | "bolt" | "plus" | "minus" | "bag" | "notes" | "edit" | "rest" | "users" | "radio" | "list" | "screen" | "panel-left" | "panel-right" | "arrow" | "cursor" | "pen" | "type" | "shapes" | "pin" | "eraser" | "undo" | "redo" | "magnet" | "ruler" | "ping" | "pin-list" | "keyboard" | "swords" | "lock" | "unlock";
// Selected Lucide v0.456.0 paths from the approved review 18 (ISC).
const glyphs: Record<GlyphName, ReactNode> = {
 lock:<><rect x="3" y="11" width="18" height="10" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></>,
 unlock:<><rect x="3" y="11" width="18" height="10" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.5-2"/></>,
 ruler:<><path d="m3 16 13-13 5 5L8 21Z"/><path d="m7 12 3 3m1-7 3 3m1-7 3 3"/></>,ping:<><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8" strokeDasharray="3 3"/></>, "pin-list":<><path d="M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12"/><circle cx="4" cy="12" r="2"/></>,keyboard:<><rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h1m3 0h1m3 0h1m3 0h1M6 13h1m3 0h1m3 0h1m3 0h1M8 16h8"/></>,swords:<><path d="m3 3 7 2 10 10-5 5L5 10 3 3Zm18 0-7 2-3 3m-3 6-4 4 2 3 5-5m1 1 5 5m-2-7 7 7"/></>,
 magnet:<><path d="M6 4v9a6 6 0 0 0 12 0V4h-4v9a2 2 0 0 1-4 0V4Z"/><path d="M6 8h4m4 0h4"/></>,
 cursor:<path d="m3 3 7 19 3-9 9-3Z"/>,pen:<><path d="m12 19 7-7 3 3-7 7-4 1Z"/><path d="m2 2 3 12 7 5 7-7-5-7Z"/><path d="m2 2 10 10"/></>,type:<><path d="M4 5h16M12 5v15M8 20h8M4 5v3m16-3v3"/></>,shapes:<><path d="M3 3h7v7H3zM14 21l4-8 4 8z"/><circle cx="18" cy="6" r="3"/></>,pin:<><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,eraser:<><path d="m3 15 11-11 7 7-10 10H8Z"/><path d="m7 11 8 8m-4 2h10"/></>,undo:<><path d="M3 12h12a6 6 0 0 1 6 6M3 12l5-5m-5 5 5 5"/></>,redo:<><path d="M21 12H9a6 6 0 0 0-6 6m18-6-5-5m5 5-5 5"/></>,
  users:<><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>,
  radio:<><path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19 19.1"/></>,
  list:<path d="M3 12h.01M3 18h.01M3 6h.01M8 12h13M8 18h13M8 6h13"/>,
  screen:<><rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8M12 17v4"/></>,
  "panel-left":<><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/></>,
  "panel-right":<><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/></>,
  arrow:<path d="M5 12h14m-7-7 7 7-7 7"/>,
  play: <polygon points="6 3 20 12 6 21 6 3"/>,
  library: <><path d="m16 6 4 14"/><path d="M12 6v14"/><path d="M8 8v12"/><path d="M4 4v16"/></>,
  settings: <><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.1a2 2 0 0 1-1-1.72v-.51a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></>,
  download: <><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></>,
  trash: <><path d="M4 6h16M9 6V3h6v3M6 6l1 14h10l1-14M10 10v6m4-6v6"/></>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.2"/></>,
  check: <><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></>,
  warning: <><path d="M12 3 22 20H2Z M12 9v5m0 3v.2"/></>,
  spark: <><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.582a.5.5 0 0 1 0 .963L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4M22 5h-4M4 17v2M5 18H3"/></>,
  file: <><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 13h6m-6 4h6"/></>,
  book: <><path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/></>,
  bookmark: <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>,
  search: <><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></>,
  reference: <><path d="M4 4h16v16H4zM8 8h8M8 12h8M8 16h5"/></>,
  back: <path d="m15 18-6-6 6-6"/>,
  next: <path d="m9 18 6-6-6-6"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  chevron: <path d="m6 9 6 6 6-6"/>,
  upload: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></>,
  map: <><path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-3.659 1.83a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l3.659-1.83a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15"/><path d="M9 3.236v15"/></>,
  layers: <path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>,
  grid: <><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 12h18"/><path d="M12 3v18"/></>,
  "zoom-in": <><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M7 10h6m-3-3v6"/></>,
  "zoom-out": <><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M7 10h6"/></>,
  fit: <><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></>,
  project: <><rect x="3" y="4" width="18" height="13" rx="1"/><path d="M8 21h8m-4-4v4"/></>,
  eye: <><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></>,
  "eye-off": <><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.744 10.744 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></>,
  reset: <path d="M3 10a9 9 0 1 1 2 9M3 4v6h6"/>,
  pan: <path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3"/>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/></>,
  moon: <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>,
  person: <><circle cx="12" cy="7" r="4"/><path d="M4 21v-3a8 8 0 0 1 16 0v3"/></>,
  heart: <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>,
  shield: <path d="m12 3 8 3v6c0 5-4 8-8 10-4-2-8-5-8-10V6z"/>,
  bolt: <path d="m13 2-9 12h7l-1 8 10-12h-8z"/>,
  plus: <path d="M12 5v14M5 12h14"/>,
  minus: <path d="M5 12h14"/>,
  bag: <><path d="M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M8 10h8"/><path d="M8 18h8"/><path d="M8 22v-6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v6"/><path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></>,
  notes: <path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h5"/>,
  edit: <path d="m4 20 5-1L21 7l-4-4L5 15zM14 6l4 4"/>,
  rest: <path d="M3 17h18M3 21V8m18 13V9M3 13h18M6 9h5v4H6z"/>,
};
export function Glyph({ name }: { name: GlyphName }) {
  return <svg className="sc-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{glyphs[name]}</svg>;
}

export function Brand({ title, subtitle }: { title: string; subtitle?: string }) {
  return <div className="sc-brand"><span className="sc-brand-mark"><Sigil/></span><div className="sc-brand-copy">{title}{subtitle && <small>{subtitle}</small>}</div></div>;
}

/** Static drafting geometry; separate from reading surfaces and input hit targets. */
export const SharedArcaneField=createContext(false);
export function DraftingField(){return useContext(SharedArcaneField)?null:<ArcaneField/>;}
export function ArcaneField(){
 const ink=useId().replace(/[^a-zA-Z0-9_-]/g,""),enabled=useSyncExternalStore(subscribeArcaneGlints,readArcaneGlints,()=>true),[glint,setGlint]=useState<{id:number;side:string;tone:string;top:number}|null>(null);
 useEffect(()=>{const mq=window.matchMedia("(prefers-reduced-motion: reduce)");let timer:number|undefined,clear:number|undefined,serial=0;const allowed=()=>enabled&&!document.hidden&&!mq.matches;function stop(){window.clearTimeout(timer);window.clearTimeout(clear)}function schedule(first:boolean){timer=window.setTimeout(()=>{if(!allowed())return;setGlint({id:++serial,side:Math.random()<.5?"left":"right",tone:Math.random()<.5?"violet":"cyan",top:Math.round(55+Math.random()*33)});clear=window.setTimeout(()=>{setGlint(null);if(allowed())schedule(false)},2600)},(first?12+Math.random()*9:34+Math.random()*31)*1000)}function sync(){stop();setGlint(null);if(allowed())schedule(true)}document.addEventListener("visibilitychange",sync);mq.addEventListener("change",sync);sync();return()=>{stop();document.removeEventListener("visibilitychange",sync);mq.removeEventListener("change",sync)}},[enabled]);
 return <><div className="sc-drafting-field" aria-hidden="true"><svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" focusable="false"><defs><linearGradient id={ink} x1="0%" y1="0%" x2="100%" y2="100%"><stop className="sc-arcane-ink-a" offset="0%" stopColor="#a18aff"/><stop className="sc-arcane-ink-b" offset="52%" stopColor="#8ca7ff"/><stop className="sc-arcane-ink-c" offset="100%" stopColor="#4ed8ff"/></linearGradient></defs>
 <g transform="translate(100 630)" fill="none" stroke={"url(#"+ink+")"} strokeWidth={1}>
   <circle r={254} opacity=".4"/><circle r={228} className="sc-arcane-pulse-b"/><circle r={120} className="sc-arcane-pulse-a"/>
   <g className="sc-arcane-west sc-arcane-spin"><circle r={190}/><path d="M0 -228L197 114H-197ZM0 228L197 -114H-197Z"/><circle r={190} pathLength={100} className="sc-v18-sigil-trace trace-violet"/><path d="M0 -228L197 114H-197Z" pathLength={100} className="sc-v18-sigil-trace trace-violet trace-geometry"/></g>
   <g className="sc-arcane-west-runes sc-arcane-spin"><circle r={175} strokeDasharray="2 8"/>{Array.from({length:24},(_,i)=><g key={i} transform={"rotate("+(i*15)+")"}><path d="M0 -190v-14 M-4 -212h8m-4-4v8" opacity=".8"/></g>)}</g>
   <g className="sc-arcane-west-axis sc-arcane-spin"><path d="M-254 0H254M0-254V254" opacity=".6"/></g>
 </g>
 <g transform="translate(1270 190)" fill="none" stroke={"url(#"+ink+")"} strokeWidth={1}>
   <circle r={235} className="sc-arcane-pulse-a"/><circle r={140} className="sc-arcane-pulse-b"/><circle r={90}/>
   <g className="sc-arcane-east sc-arcane-spin"><circle r={208}/><path d="M0 -208L208 0 0 208 -208 0Z"/><path d="M0 -208L208 0 0 208 -208 0Z" pathLength={100} className="sc-v18-sigil-trace trace-cyan trace-geometry"/></g>
   <g className="sc-arcane-east-inner sc-arcane-spin"><path d="M0 -140L121 70H-121ZM0 140L121 -70H-121Z"/><circle r={165} strokeDasharray="1 6"/><circle r={165} pathLength={100} className="sc-v18-sigil-trace trace-cyan"/></g>
   <g className="sc-arcane-east-runes sc-arcane-spin">{Array.from({length:12},(_,i)=><g key={i} transform={"rotate("+(i*30)+")"}><path d="M0 -165v-20m-5 5 5-5 5 5"/></g>)}</g>
 </g><path d="M0 780L330 450 720 530 1060 230 1440 340 M0 840L350 510 730 590 1080 290 1440 400" fill="none" stroke={"url(#"+ink+")"} opacity=".23" strokeDasharray="3 10"/></svg></div><div className="sc-v18-glints" aria-hidden="true">{glint&&<i key={glint.id} className={"sc-v18-glint "+glint.side+" "+glint.tone} style={{"--glint-y":glint.top+"vh"} as CSSProperties}/>}</div></>;
}
/** Review 18's neutral observatory illustration, used only when an archive has no explicit cover. */
export function AdventureArtwork(){return <svg viewBox="0 0 600 320" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><rect width="600" height="320" fill="#202641"/><circle cx="310" cy="137" r="101" fill="none" stroke="#a7a5ed" opacity=".45"/><circle cx="310" cy="137" r="92" fill="none" stroke="#a7a5ed" strokeDasharray="1 5" opacity=".6"/><path d="M0 262L85 215 145 252 220 178 270 230 330 202 430 249 510 198 600 246V320H0Z" fill="#343760" stroke="#a7a5ed" opacity=".7"/>{Array.from({length:16},(_,i)=><path key={i} d={"M"+(i*42-80)+" 0l-145 320"} stroke="#a7a5ed" opacity=".08"/>)}<g stroke="#a7a5ed" fill="none" strokeWidth="1.5"><ellipse cx="310" cy="155" rx="124" ry="45" transform="rotate(-35 310 155)"/><ellipse cx="310" cy="155" rx="124" ry="45" transform="rotate(35 310 155)"/><circle cx="310" cy="155" r="61" fill="#202641"/><path d="M310 94v122M249 155h122M263 108l94 94m0-94-94 94M263 274l47-55 47 55M230 274h160"/><circle cx="310" cy="155" r="15" fill="#343760"/></g><g stroke="#a7a5ed" opacity=".4" fill="none"><path d="M30 30h32M30 30v32M570 30h-32M570 30v32M30 290h32M30 290v-32M570 290h-32M570 290v-32"/><path d="M310 15v24M298 27h24M310 291v20M300 301h20"/></g></svg>;}
