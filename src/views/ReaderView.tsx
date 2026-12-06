import {useEffect,useId,useLayoutEffect,useMemo,useRef,useState,type ReactNode,type CSSProperties} from "react";
import type {ContextRef} from "../domain/session-tools/contracts";
import type {Adventure,Block,Inline,EntityRef,EntityType,Position,ReaderState,SearchHit} from "../domain/adventure/contracts";
import type {NativeRoute} from "../app/native-router";
import {Button,EmptyState,IconButton,Glyph,SearchField,Status} from "../ui";
import {BlockContent,type RenderContext,type ReaderQueryStore} from "../ui/adventure-content";
import {orderedPositions,readerRoute,referenceRoute,resolvePosition,samePosition,sectionAt,entityAt,entityLabel} from "./adventure-presentation";
import {ReferenceBrowser,EntityDetail} from "./ReferenceBrowser";

export interface ReaderProps {
 store:ReaderQueryStore;remote?:boolean;adventure:Adventure;readerState:ReaderState;route:Extract<NativeRoute,{page:"reader"}>;
 onNavigate:(route:NativeRoute)=>void;onPosition:(position:Position)=>void;onBookmark:(position:Position)=>void;saving:boolean;sessionTools?:(context:ContextRef)=>ReactNode;
}
const semanticNames={ "read-aloud":"Read aloud","dm-note":"Master only",check:"Ability check",encounter:"Encounter",secret:"Secret",handout:"Handout" } as const;
function referencedEntities(blocks:readonly Block[]):EntityRef[]{
 const refs=new Map<string,EntityRef>();
 function inlines(items:readonly Inline[]){for(const i of items){if(i.kind==="entity")refs.set(i.ref.type+":"+i.ref.id,i.ref);else if(i.kind==="emphasis"||i.kind==="strong")inlines(i.children)}}
 function walk(rows:readonly Block[]){for(const b of rows){switch(b.kind){case "paragraph":inlines(b.inlines);break;case "list":b.items.forEach(inlines);break;case "table":b.header.forEach(inlines);b.rows.forEach(row=>row.forEach(inlines));break;case "semantic":walk(b.blocks);break;}}}
 walk(blocks);return [...refs.values()];
}
// Display-only, bounded scroll cache. Canonical progress remains onPosition and onBookmark.
const scrollMemory=new Map<string,number>();
function rememberScroll(key:string,value:number){scrollMemory.delete(key);scrollMemory.set(key,value);while(scrollMemory.size>128){const first=scrollMemory.keys().next().value;if(first===undefined)break;scrollMemory.delete(first)}}
export function ReaderView({store,adventure,readerState,route,onNavigate,onPosition,onBookmark,saving,remote=false,sessionTools}:ReaderProps){
 const uid=useId(),indexId=uid+"-contents",referenceId=uid+"-references";
 const [width,setWidth]=useState(()=>window.innerWidth),[indexOpen,setIndexOpen]=useState<boolean|null>(null),[rightOpen,setRightOpen]=useState<boolean|null>(null),[focus,setFocus]=useState(false);
 const [fontSize,setFontSize]=useState(()=>{try{const n=Number(localStorage.getItem("sc-reader-font-size"));return n>=14&&n<=26?n:18}catch{return 18}});
 const [mode,setMode]=useState<"contents"|"bookmarks">("contents"),[query,setQuery]=useState(""),[hits,setHits]=useState<SearchHit[]|null>(null),[searchError,setSearchError]=useState(false);
 const [entity,setEntity]=useState<EntityRef|undefined>(),[filter,setFilter]=useState<EntityType|"all">("all"),[browse,setBrowse]=useState(false);
 const heading=useRef<HTMLHeadingElement>(null),searchArea=useRef<HTMLDivElement>(null),lastPositionRequest=useRef<string|null>(null);
 const [anchor,setAnchor]=useState("overview"),[searchTicket,setSearchTicket]=useState(0);
 const revision={id:adventure.manifest.id,revision:adventure.manifest.revision};
 const position=resolvePosition(adventure,readerState,route),positions=orderedPositions(adventure),current=position?sectionAt(adventure,position):undefined,index=positions.findIndex(p=>samePosition(p,position));
 const previous=index>0?positions[index-1]:undefined,next=index>=0?positions[index+1]:undefined,bookmarked=readerState.bookmarks.some(b=>samePosition(b,position));
 const chapterId=position?.chapterId,sectionId=position?.sectionId;
 const scrollKey=JSON.stringify([remote,revision.id,revision.revision,chapterId,sectionId]);
 let left=!focus&&(indexOpen??width>=1000),right=!focus&&(rightOpen??width>=1280);
 if(width<1280&&left&&right){if(rightOpen===true)left=false;else right=false}
 const refs=useMemo(()=>referencedEntities(current?.section.blocks??[]).filter(ref=>!!entityAt(adventure,ref)),[adventure,current?.section]);
 const types=[...new Set(refs.map(ref=>ref.type))];
 const outline=[{id:"overview",label:"Overview"},...(current?.section.blocks.flatMap((block,i)=>block.kind==="semantic"?[{id:"block-"+i,label:semanticNames[block.semantic]}]:[])??[]),...(refs.length?[{id:"related",label:"Related references"}]:[])];
 const outlineKey=outline.map(x=>x.id).join(",");
 useEffect(()=>{const resize=()=>setWidth(window.innerWidth);window.addEventListener("resize",resize);return()=>window.removeEventListener("resize",resize)},[]);
 useEffect(()=>{try{localStorage.setItem("sc-reader-font-size",String(fontSize))}catch{}},[fontSize]);
 useEffect(()=>{if(!chapterId||!sectionId){lastPositionRequest.current=null;return}const target={chapterId,sectionId},request=JSON.stringify([chapterId,sectionId]);if(lastPositionRequest.current!==request){const wasNavigating=lastPositionRequest.current!==null;lastPositionRequest.current=request;if(wasNavigating||!samePosition(readerState.position,target))onPosition(target);heading.current?.focus({preventScroll:true})}},[chapterId,sectionId,readerState.position,onPosition]);
 useLayoutEffect(()=>{let restoring=true;const frame=requestAnimationFrame(()=>{window.scrollTo(0,scrollMemory.get(scrollKey)??0);restoring=false});const track=()=>{if(!restoring)rememberScroll(scrollKey,window.scrollY)};window.addEventListener("scroll",track,{passive:true});return()=>{cancelAnimationFrame(frame);window.removeEventListener("scroll",track);if(!restoring)rememberScroll(scrollKey,window.scrollY)}},[scrollKey]);
 useEffect(()=>{const ids=outlineKey.split(",");const update=()=>{let nextAnchor=ids[0]??"overview";for(const id of ids){const node=document.getElementById(uid+"-"+id);if(node&&node.getBoundingClientRect().top<=156)nextAnchor=id}setAnchor(nextAnchor)};update();window.addEventListener("scroll",update,{passive:true});return()=>window.removeEventListener("scroll",update)},[outlineKey,uid]);
 useEffect(()=>{const q=query.trim();let alive=true;setHits(null);setSearchError(false);if(!q)return;const timer=window.setTimeout(()=>void store.search({id:revision.id,revision:revision.revision},q,{kind:"section"}).then(rows=>{if(alive)setHits(rows)}).catch(()=>{if(alive)setSearchError(true)}),140);return()=>{alive=false;window.clearTimeout(timer)}},[store,revision.id,revision.revision,query]);
 useEffect(()=>{if(searchTicket)requestAnimationFrame(()=>searchArea.current?.querySelector("input")?.focus({preventScroll:true}))},[searchTicket]);
 function go(target:Position){rememberScroll(scrollKey,window.scrollY);const targetKey=JSON.stringify([remote,revision.id,revision.revision,target.chapterId,target.sectionId]);rememberScroll(targetKey,0);setEntity(undefined);setFilter("all");setBrowse(false);if(width<1000)setIndexOpen(false);onNavigate(readerRoute(revision,target))}
 function toggle(which:"index"|"reference"){setFocus(false);if(which==="index"){setIndexOpen(!left);if(!left&&width<1280)setRightOpen(false)}else{setRightOpen(!right);if(!right&&width<1280)setIndexOpen(false)}}
 function openEntity(ref:EntityRef){setEntity(ref);setBrowse(false);setFilter("all");setFocus(false);setRightOpen(true);if(width<1280)setIndexOpen(false)}
 function openSearch(){setMode("contents");setFocus(false);setIndexOpen(true);if(width<1280)setRightOpen(false);setSearchTicket(n=>n+1)}
 function jump(id:string){if(width<1000)setRightOpen(false);requestAnimationFrame(()=>{document.getElementById(uid+"-"+id)?.scrollIntoView({block:"start"});setAnchor(id)})}
 if(!position||!current)return <div className="sc-a-shell"><h1>{adventure.manifest.title}</h1><EmptyState title="Section not found"><Button onClick={()=>onNavigate(readerRoute(revision))}>Resume reader</Button></EmptyState></div>;
 const context:RenderContext={store,revision,onEntity:openEntity,onSection:go,...(remote?{remote:true}:{onMap:(ref:import("../domain/map/contracts").MapLink)=>onNavigate({page:"map",...revision,...ref})})};
 const sectionLink=(target:Position,title:string)=><button type="button" className="sc-v18-reader-link" aria-current={samePosition(target,position)?"page":undefined} onClick={()=>go(target)}><span>{title}</span>{readerState.bookmarks.some(b=>samePosition(b,target))&&<Glyph name="bookmark"/>}</button>;
 return <div className="sc-a-shell sc-v18-reader" data-focus={focus}>
 <header className="sc-a-heading sc-v18-reader-toolbar"><div className="sc-v18-reader-identity">{!remote&&<IconButton label="Exit Reader" icon="back" onClick={()=>onNavigate({page:"native-library"})}/>}<div><strong>{adventure.manifest.title}</strong><span className="sc-meta">Private Reader</span></div></div><div className="sc-a-toolbar sc-v18-reader-tools">
 <Button icon="panel-left" aria-controls={indexId} aria-expanded={left} aria-label={left?"Hide contents":"Show contents"} onClick={()=>toggle("index")}>Contents</Button>
 <Button icon="panel-right" aria-controls={referenceId} aria-expanded={right} aria-label={right?"Hide reference":"Show reference"} onClick={()=>toggle("reference")}>Reference</Button>
 <IconButton label="Search adventure" icon="search" onClick={openSearch}/>
 <div className="sc-v18-type-controls" aria-label="Reading text size"><IconButton label="Decrease text size" icon="minus" disabled={fontSize<=14} onClick={()=>setFontSize(v=>Math.max(14,v-1))}/><output aria-label="Text size">{fontSize}</output><IconButton label="Increase text size" icon="plus" disabled={fontSize>=26} onClick={()=>setFontSize(v=>Math.min(26,v+1))}/></div>
 <IconButton label={focus?"Exit focus mode":"Focus reading"} icon="fit" aria-pressed={focus} onClick={()=>setFocus(v=>!v)}/>
 {!remote&&!!adventure.maps?.length&&<IconButton label="Open map" icon="map" onClick={()=>{const map=adventure.maps?.[0];if(map)onNavigate({page:"map",...revision,mapId:map.id})}}/>}
 </div></header>
 <div className="sc-a-reader-grid sc-meridian-reader-grid sc-v18-reader-layout" data-index={left} data-reference={right} style={{"--sc-reader-size":fontSize+"px"} as CSSProperties}>
 <div className="sc-meridian-reader-rail sc-meridian-reader-left" aria-hidden={!left} inert={!left}><aside id={indexId} className="sc-a-toc" aria-label="Adventure index">
 <div className="sc-v18-reader-side-title"><h2>Contents</h2><IconButton label="Close contents" icon="close" onClick={()=>toggle("index")}/></div>
 <div ref={searchArea}><SearchField value={query} onChange={setQuery} label="Search adventure text"/></div>
 <div className="sc-v18-reader-index-tabs"><button type="button" aria-pressed={mode==="contents"} onClick={()=>{setMode("contents");setQuery("")}}>Chapters</button><button type="button" aria-pressed={mode==="bookmarks"} onClick={()=>{setMode("bookmarks");setQuery("")}}>Bookmarks ({readerState.bookmarks.length})</button></div>
 {query.trim()?<div className="sc-v18-reader-search-results">{searchError?<Status tone="error">Search unavailable.</Status>:hits===null?<p className="sc-meta">Searching…</p>:<><p className="sc-meta">{hits.length} matching sections</p>{hits.map((hit,i)=>hit.chapterId&&hit.sectionId?<div key={i}>{sectionLink({chapterId:hit.chapterId,sectionId:hit.sectionId},hit.title)}</div>:null)}</>}</div>:mode==="bookmarks"?<div>{readerState.bookmarks.length?readerState.bookmarks.map(b=>{const target=sectionAt(adventure,b);return target?<div key={b.chapterId+":"+b.sectionId}>{sectionLink(b,target.section.title)}</div>:null}):<p className="sc-meta">Save a section with the bookmark button.</p>}</div>:<nav className="sc-a-toc-nav" aria-label="Adventure chapters">{adventure.chapters.map((chapter,i)=><section key={chapter.id} className="sc-a-toc-chapter"><h3>{String(i+1).padStart(2,"0")} · {chapter.title}</h3>{chapter.sections.map(s=><div key={s.id}>{sectionLink({chapterId:chapter.id,sectionId:s.id},s.title)}</div>)}</section>)}</nav>}
 </aside></div>
 <article className="sc-a-document sc-v18-reader-document" aria-label="Adventure text">
 <div className="sc-v18-reader-document-head"><div className="sc-v18-reader-breadcrumb"><span>Chapter {adventure.chapters.findIndex(c=>c.id===chapterId)+1}</span><Glyph name="next"/><span>{current.chapter.title}</span></div><IconButton label={bookmarked?"Remove bookmark":"Save bookmark"} icon="bookmark" aria-pressed={bookmarked} disabled={saving} onClick={()=>onBookmark(position)}/></div>
 <h1 ref={heading} id={uid+"-overview"} tabIndex={-1}>{current.section.title}</h1>
 <div className="sc-v18-reader-progress"><span>Section {index+1} of {positions.length}</span><span className="sc-v18-progress-track"><i style={{width:((index+1)/Math.max(1,positions.length)*100)+"%"}}/></span>{current.section.visibility!=="public"&&<span className="sc-a-private">DM only</span>}</div>
 <section className="sc-a-reading-section" aria-label={current.section.title}><div className="sc-a-prose">{current.section.blocks.map((block,i)=><div key={i} id={uid+"-block-"+i}><BlockContent blocks={[block]} context={context} visibility={current.section.visibility}/></div>)}</div></section>
 {refs.length>0&&<section className="sc-v18-inline-refs" id={uid+"-related"}><h3>Related references</h3><div className="sc-actions">{refs.map(ref=><Button key={ref.type+":"+ref.id} icon="reference" onClick={()=>openEntity(ref)}>{entityAt(adventure,ref)?.title??ref.id}</Button>)}</div></section>}
 {sessionTools?.({kind:"section",position})}
 <nav className="sc-a-reader-pagination" aria-label="Section navigation"><Button icon="back" disabled={!previous} onClick={()=>previous&&go(previous)}>{previous?sectionAt(adventure,previous)?.section.title??"Previous":"Previous"}</Button><Button icon="next" disabled={!next} onClick={()=>next&&go(next)}>{next?sectionAt(adventure,next)?.section.title??"Next":"Next"}</Button></nav>
 </article>
 <div className="sc-meridian-reader-rail sc-meridian-reader-right" aria-hidden={!right} inert={!right}><aside id={referenceId} className="sc-a-reference-panel" aria-label="Contextual references">
 <div className="sc-v18-reader-side-title"><h2>On this page</h2><IconButton label="Close reference" icon="close" onClick={()=>toggle("reference")}/></div>
 <nav className="sc-v18-reader-outline" aria-label="On this page">{outline.map(x=><button type="button" key={x.id} aria-current={anchor===x.id?"location":undefined} onClick={()=>jump(x.id)}>{x.label}</button>)}</nav>
 <h3 className="sc-v18-reader-reference-title">References</h3><div className="sc-v18-reader-filters">{(["all",...types] as const).map(type=><button type="button" key={type} aria-pressed={filter===type} onClick={()=>{setFilter(type);setEntity(undefined);setBrowse(false)}}>{type==="all"?"All":entityLabel(type)}</button>)}</div>
 {browse?<ReferenceBrowser store={store} adventure={adventure} compact selected={entity} onEntity={openEntity} onSection={go}/>:entity?<><Button icon="back" onClick={()=>setEntity(undefined)}>Section references</Button><EntityDetail store={store} adventure={adventure} selected={entity} onEntity={openEntity} onSection={go}/>{sessionTools?.({kind:"entity",ref:entity})}{!remote&&<IconButton label="Open reference view" icon="reference" onClick={()=>onNavigate(referenceRoute(revision,entity))}/>}</>:<div className="sc-v18-reader-ref-list">{refs.filter(ref=>filter==="all"||ref.type===filter).map(ref=><button type="button" key={ref.type+":"+ref.id} className="sc-v18-reader-ref-row" onClick={()=>openEntity(ref)}><Glyph name={ref.type==="location"?"map":"reference"}/><span><strong>{entityAt(adventure,ref)?.title??ref.id}</strong><small>{entityLabel(ref.type)}</small></span><Glyph name="next"/></button>)}{refs.length===0&&<p className="sc-meta">No references in this section.</p>}</div>}
 <Button icon="search" aria-pressed={browse} onClick={()=>{setBrowse(v=>!v);setEntity(undefined)}}>{browse?"Section references":"Browse all references"}</Button>
 </aside></div>
 </div>{saving&&<span className="sc-visually-hidden" role="status">Saving</span>}</div>;
}
