import {SEMANTICS,ENTITY_TYPES,reject,validId,type Inline,type Block,type Section,type Chapter,type ChapterDescriptor,type SemanticKind,type Visibility,type EntityType} from "./contracts.ts";
const id="[A-Za-z0-9_-]{1,128}";
function inline(text:string,path:string,line:number,depth=0):Inline[]{
 if(text.length>16384)reject("MARKDOWN_LIMIT",path,"Inline group exceeds 16 KiB",line);
 if(depth>4)reject("MARKDOWN",path,"Inline nesting too deep",line);
 const result:Inline[]=[];const firstLine=line;const newlines:number[]=[];for(let p=0;p<text.length;p++)if(text[p]==="\n")newlines.push(p);const sourceLine=(offset:number)=>{let lo=0,hi=newlines.length;while(lo<hi){const mid=(lo+hi)>>>1;if(newlines[mid]!<offset)lo=mid+1;else hi=mid;}return firstLine+lo;};let plain="",i=0;let noMoreLinks=false;const hasReferenceStyle=text.includes("][");
 const flush=()=>{if(plain){result.push({kind:"text",text:plain});plain="";}};
 while(i<text.length){
  const c=text[i]!;line=sourceLine(i);
  if(c==="\n"){plain+=" ";i++;continue;}
  if(c==="\\"&&i+1<text.length&&/[\\`*_[\]()!<>|]/.test(text[i+1]!)){plain+=text[i+1];i+=2;continue;}
  if(c==="`"){const end=text.indexOf("`",i+1);if(end>i+1){flush();result.push({kind:"code",text:text.slice(i+1,end).replace(/\n/g," ")});i=end+1;continue;}}
  if(c==="["||(c==="!"&&text[i+1]==="[")){
   const image=c==="!",start=i+(image?2:1),close=noMoreLinks?-1:text.indexOf("](",start);if(close<0)noMoreLinks=true;
   if(close>=start){const end=text.indexOf(")",close+2);if(end<0)reject("MARKDOWN",path,"Unclosed link",line);
    const label=text.slice(start,close),url=text.slice(close+2,end);flush();
    if(!label||/[\r\n\[\]<>]/.test(label))reject("MARKDOWN",path,"Invalid link label",line);
    if(image){const asset=url.startsWith("asset:")?url.slice(6):null;if(!validId(asset))reject("ASSET_URL",path,"Images must use local asset:ID",line);result.push({kind:"image",assetId:asset,alt:label,line});}
    else if(url.startsWith("entity:")){const m=new RegExp("^entity:([a-z]+)/("+id+")$").exec(url);if(!m||!ENTITY_TYPES.includes(m[1] as EntityType))reject("REFERENCE",path,"Invalid typed entity reference",line);result.push({kind:"entity",ref:{type:m[1] as EntityType,id:m[2]!},label,line});}
    else if(url.startsWith("map:")){const m=new RegExp("^map:("+id+")/("+id+")/("+id+")$").exec(url);if(!m)reject("REFERENCE",path,"Invalid map reference",line);result.push({kind:"map",ref:{mapId:m[1]!,floorId:m[2]!,regionId:m[3]!},label,line});}
    else if(url.startsWith("section:")){const m=new RegExp("^section:("+id+")/("+id+")$").exec(url);if(!m)reject("REFERENCE",path,"Invalid section reference",line);result.push({kind:"section",chapterId:m[1]!,sectionId:m[2]!,label,line});}
    else {let safe=false;try{const u=new URL(url);safe=u.protocol==="https:"&&!u.username&&!u.password&&!/[\s<>\\]/.test(url)&&url.length<=2048;}catch{}if(!safe)reject("LINK_URL",path,"Only HTTPS or typed local references allowed",line);result.push({kind:"link",href:url,label});}
    i=end+1;continue;
   }
   if(image||hasReferenceStyle)reject("MARKDOWN",path,"Unsupported image or reference-style link",line);
  }
  if(c==="*"||c==="_"){const marker=text[i+1]===c?c+c:c;const word=(s:string)=>/[\p{L}\p{N}\p{M}]/u.test(s);const left=text[i-1]??"",right=text[i+marker.length]??"";if(right&&!/\s/.test(right)&&!(c==="_"&&word(left))){let end=text.indexOf(marker,i+marker.length);while(end>=0&&(end===i+marker.length||/\s/.test(text[end-1]??"")||(c==="_"&&word(text[end+marker.length]??""))))end=text.indexOf(marker,end+marker.length);if(end>i+marker.length&&text.slice(i+marker.length,end).trim()){flush();result.push({kind:marker.length===2?"strong":"emphasis",children:inline(text.slice(i+marker.length,end),path,line,depth+1)});i=end+marker.length;continue;}}if(c==="_"&&marker.length===2){plain+=marker;i+=2;continue;}}
  // No raw HTML, autolink or executable extensions. Code spans are inert.
  if(c==="<"&&/[A-Za-z/!?]/.test(text[i+1]??""))reject("HTML",path,"Raw HTML and angle autolinks are unsupported",line);
  plain+=c;i++;
 }
 flush();if(result.length>4096)reject("MARKDOWN_LIMIT",path,"Too many inline nodes",line);return result;
}
const heading=new RegExp("^(#{1,6}) (.+) \\{#("+id+")( public)?\\}$");
const list=/^\s*(?:(\d+)\. |[-+*] )(.*)$/;
interface ChapterBudget {blocks:number;nodes:number}
function parseBlocks(lines:string[],path:string,start:number,budget:ChapterBudget,allowSemantic=true):Block[]{
 const blocks:Block[]=[];let i=0;
 const at=(n:number)=>start+n;
 const inl=(s:string,n:number)=>{const nodes=inline(s,path,at(n));const count=(items:Inline[])=>{for(const node of items){if(++budget.nodes>32768)reject("MARKDOWN_LIMIT",path,"Chapter inline node budget exceeded",at(n));if(node.kind==="strong"||node.kind==="emphasis")count(node.children);}};count(nodes);return nodes;};
 while(i<lines.length){
  const line=lines[i]!;
  if(!line.trim()){i++;continue;}
  if(++budget.blocks>8192)reject("MARKDOWN_LIMIT",path,"Chapter block budget exceeded",at(i));
  if(line.startsWith(":::")){
   const m=/^:::([a-z-]+)( public)?$/.exec(line);if(!allowSemantic||!m||!SEMANTICS.includes(m[1] as SemanticKind))reject("SEMANTIC",path,"Unknown or nested semantic block",at(i));
   const semantic=m[1] as SemanticKind,visibility:Visibility=m[2]?"public":"private";
   if(visibility==="public"&&(semantic==="dm-note"||semantic==="secret"))reject("PRIVACY",path,"DM notes and secrets cannot be public",at(i));
   const end=lines.indexOf(":::",i+1);if(end<0)reject("SEMANTIC",path,"Unclosed semantic block",at(i));
   blocks.push({kind:"semantic",semantic,visibility,blocks:parseBlocks(lines.slice(i+1,end),path,at(i+1),budget,false)});i=end+1;continue;
  }
  if(line.startsWith("```")){
   const lang=line.slice(3).trim();if(!/^[A-Za-z0-9_-]{0,32}$/.test(lang))reject("MARKDOWN",path,"Invalid code fence language",at(i));const end=lines.indexOf("```",i+1);if(end<0)reject("MARKDOWN",path,"Unclosed code fence",at(i));blocks.push({kind:"code",text:lines.slice(i+1,end).join("\n"),language:lang});i=end+1;continue;
  }
  const lm=list.exec(line);
  if(lm){const ordered=Boolean(lm[1]),items:Inline[][]=[];while(i<lines.length){const match=list.exec(lines[i]!);if(!match||Boolean(match[1])!==ordered)break;if(/^\s/.test(lines[i]!))reject("MARKDOWN",path,"Nested lists are unsupported",at(i));if(items.length>=4096)reject("MARKDOWN_LIMIT",path,"List item budget exceeded",at(i));items.push(inl(match[2]!,i));i++;}blocks.push({kind:"list",ordered,items});continue;}
  if(line.startsWith("|")&&i+1<lines.length&&/^\|(?:\s*:?-{3,}:?\s*\|)+$/.test(lines[i+1]!)){
   const cells=(s:string,j:number)=>{if(!s.endsWith("|"))reject("MARKDOWN",path,"Table rows need closing pipe",at(j));return s.slice(1,-1).split("|").map(v=>inl(v.trim(),j));};
   const header=cells(line,i);if(header.length>64)reject("MARKDOWN_LIMIT",path,"Table column budget exceeded",at(i));const divider=lines[i+1]!.slice(1,-1).split("|");if(divider.length!==header.length)reject("MARKDOWN",path,"Table column mismatch",at(i+1));i+=2;const rows:Inline[][][]=[];while(i<lines.length&&lines[i]!.startsWith("|")){if(rows.length>=4096)reject("MARKDOWN_LIMIT",path,"Table row budget exceeded",at(i));const row=cells(lines[i]!,i);if(row.length!==header.length)reject("MARKDOWN",path,"Table column mismatch",at(i));rows.push(row);i++;}blocks.push({kind:"table",header,rows});continue;
  }
  if(/^#{1,6}\s|^> |^\s{4}|^---$/.test(line))reject("MARKDOWN",path,"Unsupported block or missing explicit section ID",at(i));
  const parts=[line];const begin=i++;
  while(i<lines.length&&lines[i]!.trim()&&!/^(:::|```|#|\|)/.test(lines[i]!)&&!list.test(lines[i]!)){if(/^> |^\s{4}/.test(lines[i]!))reject("MARKDOWN",path,"Unsupported block",at(i));parts.push(lines[i++]!);}
  blocks.push({kind:"paragraph",inlines:inl(parts.join("\n"),begin)});
  if(blocks.length>8192)reject("MARKDOWN_LIMIT",path,"Too many blocks",at(i));
 }
 return blocks;
}
export function parseChapter(text:string,descriptor:ChapterDescriptor):Chapter{
 const {path}=descriptor;const lines=text.replace(/\r\n/g,"\n").split("\n");if(/\r|\u0000/.test(text.replace(/\r\n/g,"")))reject("MARKDOWN",path,"Unsupported control character");
 const sections:Section[]=[],ids=new Set<string>(),budget:ChapterBudget={blocks:0,nodes:0};let current:{id:string;title:string;level:number;visibility:Visibility;start:number}|null=null;let fenced=false,semantic=false;
 function finish(end:number){if(!current)return;sections.push({id:current.id,title:current.title,level:current.level,visibility:current.visibility,blocks:parseBlocks(lines.slice(current.start,end),path,current.start+1,budget)});}
 for(let i=0;i<lines.length;i++){const line=lines[i]!;
  if(!current&&line.trim()&&!/^#{1,6} /.test(line))reject("SECTION_ID",path,"Content must begin with a section heading",i+1);
  if(line.startsWith("```")){fenced=!fenced;continue;}
  if(!fenced&&line.startsWith(":::")){semantic=line!==":::";continue;}
  if(fenced||semantic)continue;
  if(/^#{1,6} /.test(line)){
   const m=heading.exec(line);if(!m)reject("SECTION_ID",path,"Heading requires explicit {#id} or {#id public}",i+1);
   if(ids.has(m[3]!))reject("SECTION_ID",path,"Duplicate section ID",i+1);
   if(!m[2]!.trim()||Array.from(m[2]!).length>256||/[<>]/.test(m[2]!))reject("SECTION_TITLE",path,"Invalid section title",i+1);
   finish(i);ids.add(m[3]!);current={id:m[3]!,title:m[2]!,level:m[1]!.length,visibility:m[4]?"public":"private",start:i+1};
   if(ids.size>512)reject("MARKDOWN_LIMIT",path,"Too many sections",i+1);
  }else if(!current&&line.trim())reject("SECTION_ID",path,"Content must begin with a section heading",i+1);
 }
 if(!current)reject("SECTION_ID",path,"Chapter has no sections");finish(lines.length);return {id:descriptor.id,title:descriptor.title,sections};
}
export function visitInlines(blocks:Block[],visit:(node:Inline)=>void){const walk=(nodes:Inline[])=>{for(const n of nodes){visit(n);if(n.kind==="strong"||n.kind==="emphasis")walk(n.children);}};for(const b of blocks){switch(b.kind){case "paragraph":walk(b.inlines);break;case "list":b.items.forEach(walk);break;case "table":b.header.forEach(walk);b.rows.forEach(row=>row.forEach(walk));break;case "semantic":visitInlines(b.blocks,visit);break;}}}
