/* Lucide v0.456.0; license in MobileConditionGlyphs.tsx. */
import {createContext,useContext,useId,useState,type ReactNode} from "react";
import {Glyph,type GlyphName} from "../artwork";
import type {DetailEntry,PublicDetailEntry} from "../../domain/character/detail-contracts";
import {conditionGlyphs} from "./MobileConditionGlyphs";
const extraGlyphs={...conditionGlyphs,
"list-filter":<><path d="M3 6h18" />
  <path d="M7 12h10" />
  <path d="M10 18h4" /></>,
"swords":<><polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5" />
  <line x1="13" x2="19" y1="19" y2="13" />
  <line x1="16" x2="20" y1="16" y2="20" />
  <line x1="19" x2="21" y1="21" y2="19" />
  <polyline points="14.5 6.5 18 3 21 3 21 6 17.5 9.5" />
  <line x1="5" x2="9" y1="14" y2="18" />
  <line x1="7" x2="4" y1="17" y2="20" />
  <line x1="3" x2="5" y1="19" y2="21" /></>,
"flask-conical":<><path d="M10 2v7.527a2 2 0 0 1-.211.896L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.069-10.127A2 2 0 0 1 14 9.527V2" />
  <path d="M8.5 2h7" />
  <path d="M7 16h10" /></>,
"star":<><path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" /></>,
"activity":<><path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2" /></>,
"chart-no-axes-column":<><line x1="18" x2="18" y1="20" y2="10" />
  <line x1="12" x2="12" y1="20" y2="4" />
  <line x1="6" x2="6" y1="20" y2="14" /></>,
"brain":<><path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .556 6.588A4 4 0 1 0 12 18Z" />
  <path d="M12 5a3 3 0 1 1 5.997.125 4 4 0 0 1 2.526 5.77 4 4 0 0 1-.556 6.588A4 4 0 1 1 12 18Z" />
  <path d="M15 13a4.5 4.5 0 0 1-3-4 4.5 4.5 0 0 1-3 4" />
  <path d="M17.599 6.5a3 3 0 0 0 .399-1.375" />
  <path d="M6.003 5.125A3 3 0 0 0 6.401 6.5" />
  <path d="M3.477 10.896a4 4 0 0 1 .585-.396" />
  <path d="M19.938 10.5a4 4 0 0 1 .585.396" />
  <path d="M6 18a4 4 0 0 1-1.967-.516" />
  <path d="M19.967 17.484A4 4 0 0 1 18 18" /></>,
"footprints":<><path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z" />
  <path d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z" />
  <path d="M16 17h4" />
  <path d="M4 13h4" /></>,
"circle-check":<><circle cx="12" cy="12" r="10" />
  <path d="m9 12 2 2 4-4" /></>,
"circle-x":<><circle cx="12" cy="12" r="10" />
  <path d="m15 9-6 6" />
  <path d="m9 9 6 6" /></>,
"gem":<><path d="M6 3h12l4 6-10 13L2 9Z" />
  <path d="M11 3 8 9l4 13 4-13-3-6" />
  <path d="M2 9h20" /></>,
"wrench":<><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" /></>
} as const;
export type MobileIconName=GlyphName|keyof typeof extraGlyphs;
export function MobileIcon({name}:{name:MobileIconName}){
 if(Object.hasOwn(extraGlyphs,name))return <svg className="sc-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{extraGlyphs[name as keyof typeof extraGlyphs]}</svg>;
 return <Glyph name={name as GlyphName}/>;
}
export const MobileSheetPresentation=createContext(false);
export const MobileReferenceView=createContext({revision:"",active:true});
export const useMobileReferenceView=()=>useContext(MobileReferenceView);
export const useMobileSheet=()=>useContext(MobileSheetPresentation);
type Entry=DetailEntry|PublicDetailEntry;
export function entryIcon(kind:Entry["kind"]):MobileIconName{
 switch(kind){
 case "spell":return "spark";case "weapon":return "swords";case "consumable":return "flask-conical";case "equipment":return "shield";case "tool":return "wrench";case "loot":return "gem";case "container":return "bag";case "class":case "subclass":case "background":return "book";case "species":return "person";case "feature":return "star";default:return "bag";
 }
}
export function entryTone(kind:Entry["kind"]){return kind==="weapon"?"weapon":kind==="spell"?"spell":["class","subclass","species","background","feature"].includes(kind)?"ability":"gear";}
export function conditionIcon(name:string):MobileIconName{
 const map:Record<string,MobileIconName>={blinded:"eye-off",charmed:"heart",deafened:"ear-off",frightened:"ghost",grappled:"hand",incapacitated:"ban",invisible:"scan",paralyzed:"zap-off",petrified:"mountain",poisoned:"skull",prone:"arrow-down",restrained:"lock",stunned:"spark",unconscious:"moon",antimagic:"shield-off",exhaustion:"footprints",concentrating:"brain","heroic inspiration":"star","death save successes":"circle-check","death save failures":"circle-x"};
 const key=name.trim().toLowerCase();return Object.hasOwn(map,key)?map[key]!:"activity";
}
export function MobileSearchFilters({query,onQuery,placeholder,children,active=false,onReset}:{query:string;onQuery:(s:string)=>void;placeholder:string;children?:ReactNode;active?:boolean;onReset?:()=>void}){
 const [open,setOpen]=useState(false),id=useId();
 return <><div className="sc-m-search"><div className="sc-m-search-field"><MobileIcon name="search"/><input type="search" aria-label={placeholder} placeholder={placeholder} value={query} onChange={e=>onQuery(e.currentTarget.value)}/>{query&&<button type="button" className="sc-m-search-clear" aria-label="Clear search" title="Clear search" onClick={()=>onQuery("")}><MobileIcon name="close"/></button>}</div>{children&&<button type="button" className="sc-m-filter-toggle" aria-label="Toggle filters" aria-controls={id} aria-expanded={open} data-active={active} onClick={()=>setOpen(v=>!v)}><MobileIcon name="list-filter"/></button>}</div>{children&&<div className="sc-m-filter-panel" id={id} hidden={!open}>{children}{active&&onReset&&<button type="button" className="sc-m-filter-reset" onClick={onReset}><MobileIcon name="reset"/> Clear filters</button>}</div>}</>;
}
