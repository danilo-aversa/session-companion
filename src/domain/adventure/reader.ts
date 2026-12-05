import {type Adventure,type Block,type Inline,type EntityRef,type SearchFilter,type SearchHit,type Backlink,type Position,type ReaderState,type Entity,type Section,type AssetMedia,reject,validId} from "./contracts.ts";
import {refKey} from "./package.ts";
import {visitInlines} from "./markdown.ts";
const normalize=(s:string)=>s.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
function prefix(s:string,n=240){let result="",i=0;for(const c of s){if(i++>=n)break;result+=c;}return result;}
function textOf(nodes:Inline[]):string{return nodes.map(n=>n.kind==="text"||n.kind==="code"?n.text:n.kind==="emphasis"||n.kind==="strong"?textOf(n.children):n.kind==="image"?n.alt:"label" in n?n.label:"").join("");}
export function blockText(blocks:Block[]):string{return blocks.map(b=>b.kind==="paragraph"?textOf(b.inlines):b.kind==="code"?b.text:b.kind==="list"?b.items.map(textOf).join(" "):b.kind==="semantic"?blockText(b.blocks):[...b.header,...b.rows.flat()].map(textOf).join(" ")).join("\n");}
interface Indexed {hit:Omit<SearchHit,"score">;title:string;text:string;order:number}
export interface ReaderIndex {search(query:string,filter?:SearchFilter):SearchHit[];backlinks(ref:EntityRef):Backlink[]}
export function createReaderIndex(adventure:Adventure):ReaderIndex{
 const records:Indexed[]=[],reverse=new Map<string,Backlink[]>();
 const push=(hit:Omit<SearchHit,"score">,body:string)=>records.push({hit:{...hit,excerpt:prefix(body)},title:normalize(hit.title),text:normalize(body),order:records.length});
 const add=(ref:EntityRef,link:Backlink)=>{const k=refKey(ref);const list=reverse.get(k)??[];list.push(link);reverse.set(k,list);};
 for(const c of adventure.chapters)for(const s of c.sections){
  push({kind:"section",title:s.title,excerpt:"",chapterId:c.id,sectionId:s.id},blockText(s.blocks));
  const seen=new Set<string>();visitInlines(s.blocks,n=>{if(n.kind==="entity"&&!seen.has(refKey(n.ref))){seen.add(refKey(n.ref));add(n.ref,{kind:"section",title:s.title,chapterId:c.id,sectionId:s.id});}});
 }
 for(const e of adventure.entities){
  const entity={type:e.type,id:e.id};push({kind:"entity",title:e.title,excerpt:"",entity},e.description);
  for(const ref of e.relationships)add(ref,{kind:"entity",title:e.title,entity});
 }
 return {search(query,filter={}){
  const q=normalize(prefix(query,256)),tokens=[...new Set(q.split(" ").filter(Boolean))].slice(0,16);
  const hits:{hit:SearchHit;order:number}[]=[];
  for(const row of records){
   if(filter.kind&&row.hit.kind!==filter.kind)continue;
   if(filter.entityType&&row.hit.entity?.type!==filter.entityType)continue;
   if(tokens.some(t=>!row.title.includes(t)&&!row.text.includes(t)))continue;
   const score=q?(row.title===q?100:row.title.startsWith(q)?60:row.title.includes(q)?40:0)+tokens.reduce((n,t)=>n+(row.title.includes(t)?10:0)+(row.text.includes(t)?1:0),0):0;
   hits.push({hit:{...row.hit,score},order:row.order});
  }
  return hits.sort((a,b)=>b.hit.score-a.hit.score||a.order-b.order).slice(0,100).map(x=>structuredClone(x.hit));
 },backlinks(ref){return structuredClone(reverse.get(refKey(ref))??[]);}};
}
export function searchAdventure(adventure:Adventure,query:string,filter?:SearchFilter):SearchHit[]{return createReaderIndex(adventure).search(query,filter);}
export function backlinks(adventure:Adventure,ref:EntityRef):Backlink[]{return createReaderIndex(adventure).backlinks(ref);}
export function positionKey(p:Position):string{return JSON.stringify([p.chapterId,p.sectionId]);}
export function checkPosition(a:Adventure,p:unknown):Position{
 if(!p||typeof p!=="object"||Array.isArray(p)||Object.keys(p).length!==2||!("chapterId" in p)||!("sectionId" in p)||!validId(p.chapterId)||!validId(p.sectionId)||!a.chapters.some(c=>c.id===p.chapterId&&c.sections.some(s=>s.id===p.sectionId)))reject("POSITION","reader","Unknown chapter/section");
 return {chapterId:p.chapterId,sectionId:p.sectionId};
}
export function validateReaderState(a:Adventure,value:unknown):ReaderState{
 if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).length!==2||!("position" in value)||!("bookmarks" in value)||!Array.isArray(value.bookmarks)||value.bookmarks.length>128)reject("READER_STATE","reader","Invalid reader state");
 const state:ReaderState={position:value.position===null?null:checkPosition(a,value.position),bookmarks:value.bookmarks.map(p=>checkPosition(a,p))};
 if(new Set(state.bookmarks.map(positionKey)).size!==state.bookmarks.length||new TextEncoder().encode(JSON.stringify(state)).length>12*1024)reject("READER_STATE","reader","Duplicate or excessive bookmarks");
 return state;
}
/** Explicit future-public DTO. No raw manifest, chapter descriptor, source paths,
 * original archive, private backlinks, metadata or DM-only section/semantic nodes. */
export interface PublicAdventure {chapters:{id:string;sections:Section[]}[];entities:Entity[];assets:{id:string;mediaType:AssetMedia}[]}
export function publicContent(a:Adventure):PublicAdventure{
 const sections=new Set(a.chapters.flatMap(c=>c.sections.filter(s=>s.visibility==="public").map(s=>c.id+"/"+s.id)));
 const entities=new Set(a.entities.filter(e=>e.visibility==="public").map(refKey));
 const assets=new Map(a.assets.filter(x=>x.visibility==="public").map(x=>[x.id,x.mediaType]));
 const used=new Set<string>();
 const inline=(nodes:Inline[]):Inline[]=>nodes.flatMap((n):Inline[]=>{
  if(n.kind==="entity")return entities.has(refKey(n.ref))?[{kind:"entity",ref:{...n.ref},label:n.label}]:[];
  if(n.kind==="section")return sections.has(n.chapterId+"/"+n.sectionId)?[{kind:"section",chapterId:n.chapterId,sectionId:n.sectionId,label:n.label}]:[];
  if(n.kind==="image"){if(!assets.has(n.assetId))return [];used.add(n.assetId);return [{kind:"image",assetId:n.assetId,alt:n.alt}];}
  if(n.kind==="link"||n.kind==="map")return []; // external destinations/labels never part of projection eligibility.
  if(n.kind==="strong"||n.kind==="emphasis"){const children=inline(n.children);return children.length?[{kind:n.kind,children}]:[];}
  return "text" in n?[{kind:n.kind,text:n.text}]:[];
 });
 const blocks=(items:Block[]):Block[]=>items.flatMap((b):Block[]=>{
  if(b.kind==="semantic"){if(b.visibility!=="public"||b.semantic==="dm-note"||b.semantic==="secret")return [];return [{kind:"semantic",semantic:b.semantic,visibility:"public",blocks:blocks(b.blocks)}];}
  if(b.kind==="paragraph")return [{kind:"paragraph",inlines:inline(b.inlines)}];
  if(b.kind==="list")return [{kind:"list",ordered:b.ordered,items:b.items.map(inline)}];
  if(b.kind==="table")return [{kind:"table",header:b.header.map(inline),rows:b.rows.map(row=>row.map(inline))}];
  return [{kind:"code",text:b.text,language:b.language}];
 });
 const chapters=a.chapters.map(c=>({id:c.id,sections:c.sections.filter(s=>s.visibility==="public").map(s=>({id:s.id,title:s.title,level:s.level,visibility:"public" as const,blocks:blocks(s.blocks)}))})).filter(c=>c.sections.length);
 return {chapters,entities:a.entities.filter(e=>entities.has(refKey(e))).map(e=>({id:e.id,type:e.type,title:e.title,description:e.description,visibility:"public",relationships:e.relationships.filter(r=>entities.has(refKey(r))).map(r=>({...r}))})),assets:[...used].map(id=>({id,mediaType:assets.get(id)!}))};
}
