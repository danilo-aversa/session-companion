import type {CharacterRecord} from "./contracts.ts";
import type {PublicDetailField,PublicDetailActivity} from "./detail-contracts.ts";
import {characterDetails,parseCharacterJson} from "./importer.ts";
import {extractFoundryEntry} from "./foundry-details.ts";
import {privateDetailIds} from "./public-details.ts";
import {arr,exact,id,invalid,choice,num,text,object} from "./validate.ts";

/** Each read is separately scoped by the live authority to the assigned character.
 * No document, original, effect provenance, URL or unbounded item is returned.
 */
export type DetailRequest={target:"entry"|"section";id:string;part:"description"|"fields"|"activities";offset:number}|{target:"activity";id:string;entryId:string;part:"description"|"fields";offset:number};
type ActivityHeader=Pick<PublicDetailActivity,"id"|"name"|"kind">;
export interface DetailPage {version:1;request:DetailRequest;name:string;nextOffset:number|null;description?:string;fields?:PublicDetailField[];activities?:ActivityHeader[]}
const p="sheet/detail-read",MAX_PAGE=24*1024,MAX_CHARS=4096,enc=new TextEncoder();
const bytes=(v:unknown)=>enc.encode(JSON.stringify(v)).length;
export function validateDetailRequest(value:unknown):DetailRequest{
 const a=object(value,p),target=choice(a.target,["entry","section","activity"] as const,p),offset=num(a.offset,p,0,65536),key=id(a.id,p+"/id");
 if(target==="activity"){exact(a,["target","id","entryId","part","offset"],p);return {target,id:key,entryId:id(a.entryId,p+"/entryId"),part:choice(a.part,["description","fields"] as const,p),offset};}
 exact(a,["target","id","part","offset"],p);const part=choice(a.part,["description","fields","activities"] as const,p);if(target==="section"&&part==="activities")invalid(p,"Section has no activities");return {target,id:key,part,offset};
}
function field(v:unknown):PublicDetailField{const x=exact(v,["label","value"],p);return {label:text(x.label,p),value:text(x.value,p,2048,true)};}
function header(v:unknown):ActivityHeader{const x=exact(v,["id","name","kind"],p);return {id:id(x.id,p),name:text(x.name,p),kind:text(x.kind,p)};}
export function validateDetailPage(value:unknown,expected:DetailRequest):DetailPage{
 if(bytes(value)>MAX_PAGE)invalid(p,"Detail response exceeds budget");
 const request=validateDetailRequest(expected),o=exact(value,["version","request","name","nextOffset",request.part],p);
 if(o.version!==1||JSON.stringify(validateDetailRequest(o.request))!==JSON.stringify(request))invalid(p,"Detail response identity mismatch");
 const name=text(o.name,p),nextOffset=o.nextOffset===null?null:num(o.nextOffset,p,request.offset+1,65536);
 const base={version:1 as const,request,name,nextOffset};
 if(request.part==="description"){
  const description=text(o.description,p,MAX_CHARS,true);if(nextOffset!==null&&nextOffset!==request.offset+description.length)invalid(p,"Description page offset mismatch");
  return {...base,description};
 }
 if(request.part==="fields"){const fields=arr(o.fields,p,16).map(field);if(nextOffset!==null&&nextOffset!==request.offset+fields.length)invalid(p,"Field page offset mismatch");return {...base,fields};}
 const activities=arr(o.activities,p,16).map(header);if(new Set(activities.map(a=>a.id)).size!==activities.length||nextOffset!==null&&nextOffset!==request.offset+activities.length)invalid(p,"Activity page offset mismatch");return {...base,activities};
}
const rawCache=new WeakMap<CharacterRecord,unknown>();
 function rawSource(record:CharacterRecord){if(rawCache.has(record))return rawCache.get(record);const raw=parseCharacterJson(enc.encode(record.original));rawCache.set(record,raw);return raw;}
 const publicFields=(rows:readonly {label:string;value:string;visibility:string}[])=>rows.filter(r=>r.visibility==="player").map(({label,value})=>({label,value}));
/** Authority resolves record from its private binding, never from a guest-supplied archive id. */
export function readPublicDetailPage(record:CharacterRecord,raw:unknown):DetailPage{
 const request=validateDetailRequest(raw),details=characterDetails(record),hidden=privateDetailIds(record);
 if(!details)invalid(p,"Details unavailable");
 let name:string,description:string,fields:PublicDetailField[],activities:ActivityHeader[]=[];
 if(request.target==="section"){
  const s=details.sections.find(s=>s.id===request.id&&s.visibility==="player");if(!s)invalid(p,"Detail unavailable");name=s.title;description=s.publicDescription;fields=publicFields(s.fields);
 }else{
  const key=request.target==="activity"?request.entryId:request.id;
  const stored=details.entries.find(e=>e.id===key&&e.visibility==="player");if(!stored||hidden.has(key))invalid(p,"Detail unavailable");
  let entry=stored;
  if(record.origin==="foundry"){
   try{const source=rawSource(record),candidate=extractFoundryEntry(source,key);if(candidate?.visibility==="player")entry=candidate;}catch{/* use bounded stored data */}
  }
  if(request.target==="activity"){
   const prior=stored.activities.find(a=>a.id===request.id&&a.visibility==="player"),a=entry.activities.find(a=>a.id===request.id&&a.visibility==="player");
   if(!prior||!a)invalid(p,"Detail unavailable");name=a.name;description=a.publicDescription;fields=publicFields(a.fields);
  }else{
   name=entry.name;description=entry.publicDescription;fields=publicFields(entry.fields);
   const permitted=new Set(stored.activities.filter(a=>a.visibility==="player").map(a=>a.id));
   activities=entry.activities.filter(a=>a.visibility==="player"&&permitted.has(a.id)).map(({id,name,kind})=>({id,name,kind}));
  }
 }
 const base={version:1 as const,request,name,nextOffset:null as number|null};
 if(request.part==="description"){
  if(request.offset>description.length||request.offset>0&&/[\uDC00-\uDFFF]/.test(description[request.offset]??""))invalid(p,"Invalid text cursor");
  let end=Math.min(description.length,request.offset+MAX_CHARS);if(end<description.length&&/[\uDC00-\uDFFF]/.test(description[end]??""))end--;
  const out={...base,description:description.slice(request.offset,end),nextOffset:end<description.length?end:null};return validateDetailPage(out,request);
 }
 const rows=request.part==="fields"?fields:activities;if(request.offset>rows.length)invalid(p,"Invalid row cursor");
 let end=request.offset;let page:DetailPage;
 do{if(end<rows.length)end++;page={...base,nextOffset:end<rows.length?end:null,...(request.part==="fields"?{fields:fields.slice(request.offset,end)}:{activities:activities.slice(request.offset,end)})};if(bytes(page)>MAX_PAGE){end--;if(end===request.offset)invalid(p,"Individual detail exceeds page budget");page={...base,nextOffset:end,...(request.part==="fields"?{fields:fields.slice(request.offset,end)}:{activities:activities.slice(request.offset,end)})};break;}}while(end<rows.length&&end-request.offset<16);
 return validateDetailPage(page,request);
}
