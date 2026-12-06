import type {Adventure,Block,Inline} from "../domain/adventure/contracts.ts";
import {COMPAT_VIEW_BYTES,COMPAT_IMAGE_BYTES,checkedCompatView,type CompatRequest,type CompatView,type CompatNode,type CompatTarget,type CompatTag} from "../domain/adventure/reader-compat-contract.ts";
const text=(value:string):CompatNode=>({kind:"text",text:value});
const el=(tag:CompatTag,children:CompatNode[]):CompatNode=>({kind:"element",tag,children});
const jump=(label:string,target:CompatTarget):CompatNode=>({kind:"jump",label,target});
function inline(items:Inline[]):CompatNode[]{return items.map(item=>{
 switch(item.kind){
 case "text":return text(item.text);
 case "code":return el("code",[text(item.text)]);
 case "emphasis":return el("em",inline(item.children));
 case "strong":return el("strong",inline(item.children));
 case "entity":return jump(item.label,{kind:"entity",type:item.ref.type,id:item.ref.id});
 case "section":return jump(item.label,{kind:"section",chapterId:item.chapterId,sectionId:item.sectionId});
 case "image":return {kind:"image",assetId:item.assetId,alt:item.alt};
 // No external requests or map engine on the compatibility Reader.
 case "link":return text(item.label+" ("+item.href+")");
 case "map":return text(item.label+" [map]");
 }
});}
function blocks(rows:Block[]):CompatNode[]{return rows.map(b=>{
 switch(b.kind){
 case "paragraph":return el("p",inline(b.inlines));
 case "code":return el("pre",[el("code",[text(b.text)])]);
 case "list":return el(b.ordered?"ol":"ul",b.items.map(item=>el("li",inline(item))));
 case "table":return el("table",[el("thead",[el("tr",b.header.map(c=>el("th",inline(c))))]),el("tbody",b.rows.map(row=>el("tr",row.map(c=>el("td",inline(c))))))]);
 case "semantic":return el("aside",[el("strong",[text(b.semantic+(b.visibility==="private"?" · Master only":""))]),...blocks(b.blocks)]);
 }
});}
/** Derive display-only data from the exact fully validated Master archive.
 * No private map geometry, interaction reducer, or executable imported markup. */
export function readerCompatView(a:Adventure,request:CompatRequest):CompatView{
 const target=request.target;let title:string,nodes:CompatNode[];
 if(target.kind==="outline"){
  title=a.manifest.title;nodes=[el("p",[text(a.manifest.summary)]),...a.chapters.flatMap(c=>[el("h2",[text(c.title)]),el("ul",c.sections.map(s=>el("li",[jump(s.title,{kind:"section",chapterId:c.id,sectionId:s.id})])))])];
  if(a.entities.length)nodes.push(el("h2",[text("References")]),el("ul",a.entities.map(e=>el("li",[jump(e.title+" · "+e.type,{kind:"entity",type:e.type,id:e.id})]))));
 }else if(target.kind==="section"){
  const c=a.chapters.find(ch=>ch.id===target.chapterId),s=c?.sections.find(sec=>sec.id===target.sectionId);if(!s||!c)throw Error("Reader section unavailable");
  title=s.title;nodes=blocks(s.blocks);
  const positions=a.chapters.flatMap(ch=>ch.sections.map(sec=>({chapterId:ch.id,sectionId:sec.id,title:sec.title})));
  const index=positions.findIndex(p=>p.chapterId===c.id&&p.sectionId===s.id),links:CompatNode[]=[];
  for(const p of [positions[index-1],positions[index+1]])if(p)links.push(el("p",[jump(p.title,{kind:"section",chapterId:p.chapterId,sectionId:p.sectionId})]));
  nodes.push(...links);
 }else{
  const e=a.entities.find(e=>e.id===target.id&&e.type===target.type);if(!e)throw Error("Reader reference unavailable");
  title=e.title;nodes=[el("p",[text(e.description)]),...e.relationships.map(ref=>el("p",[jump(a.entities.find(x=>x.id===ref.id&&x.type===ref.type)?.title??ref.id,{kind:"entity",type:ref.type,id:ref.id})]))];
 }
 const view=checkedCompatView({schemaVersion:1,identity:request.identity,target,title,nodes},request);
 if(new TextEncoder().encode(JSON.stringify(view)).length>COMPAT_VIEW_BYTES)throw Error("Reader page exceeds compatibility limit");
 return view;
}
/** Re-encode validated local raster bytes to a bounded browser-compatible
 * image. Do not send unsupported WebP or full-resolution bitmaps to old iPad. */
export async function readerCompatImage(bytes:Uint8Array,mediaType:string):Promise<Uint8Array>{
 if(!bytes.length||bytes.length>8*1024*1024||!["image/png","image/jpeg","image/webp"].includes(mediaType))throw Error("Reader image unavailable");
 const bitmap=await createImageBitmap(new Blob([Uint8Array.from(bytes).buffer],{type:mediaType}));
 try{
  if(bitmap.width<1||bitmap.height<1||bitmap.width>4096||bitmap.height>4096||bitmap.width*bitmap.height>16000000)throw Error("Reader image dimensions");
  const scale=Math.min(1,1024/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.floor(bitmap.width*scale));canvas.height=Math.max(1,Math.floor(bitmap.height*scale));
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("Reader image conversion unavailable");
  ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  let result=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/png"));
  if(!result||result.size>COMPAT_IMAGE_BYTES){ctx.globalCompositeOperation="destination-over";ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);result=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/jpeg",.84));}
  if(!result||result.size<8||result.size>COMPAT_IMAGE_BYTES||!["image/png","image/jpeg"].includes(result.type))throw Error("Reader image exceeds compatibility limit");
  return new Uint8Array(await result.arrayBuffer());
 }finally{bitmap.close()}
}
