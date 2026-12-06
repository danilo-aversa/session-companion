import type {CharacterRecord,CharacterSession} from "./contracts.ts";
import {liveDamageFields,liveEffectFields} from "./live-reference.ts";
import {ARTWORK_CHARS,ARTWORK_PAGE,findArtwork} from "./embedded-artwork.ts";
import {DETAIL_KINDS,type PublicDetailEntry,type PublicDetailSection,type PublicDetailField,type PublicDetailActivity} from "./detail-contracts.ts";
import {characterDetails,parseCharacterJson} from "./importer.ts";
import {extractFoundryEntry,extractFoundrySectionDescription} from "./foundry-details.ts";
import {privateDetailIds,publicDetailEntries} from "./public-details.ts";
import {arr,exact,id,invalid,choice,num,text,object} from "./validate.ts";

/** Each read is separately scoped by the live authority to the assigned character.
 * No document, original, effect provenance, URL or unbounded item is returned.
 */
export type DetailRequest={target:"artwork";scope:"actor"|"entry";id:string;part:"description";offset:number}|{target:"catalog";part:"entries"|"sections";offset:number}|{target:"entry"|"section";id:string;part:"description"|"fields"|"activities";offset:number}|{target:"activity";id:string;entryId:string;part:"description"|"fields";offset:number};
type EntryHeader=Omit<PublicDetailEntry,"description"|"activities">;
type SectionHeader=Pick<PublicDetailSection,"id"|"title">;
type ActivityHeader=Pick<PublicDetailActivity,"id"|"name"|"kind">;
export interface DetailPage {version:1;request:DetailRequest;name:string;nextOffset:number|null;description?:string;fields?:PublicDetailField[];activities?:ActivityHeader[];entries?:EntryHeader[];sections?:SectionHeader[]}
const p="sheet/detail-read",MAX_PAGE=24*1024,MAX_CHARS=4096,enc=new TextEncoder();
const bytes=(v:unknown)=>enc.encode(JSON.stringify(v)).length;
export function validateDetailRequest(value:unknown):DetailRequest{
 const a=object(value,p),target=choice(a.target,["entry","section","activity","catalog","artwork"] as const,p),offset=num(a.offset,p,0,target==="artwork"?ARTWORK_CHARS:65536);
 if(target==="artwork"){exact(a,["target","scope","id","part","offset"],p);const scope=choice(a.scope,["actor","entry"] as const,p),key=id(a.id,p+"/id");if(a.part!=="description"||scope==="actor"&&key!=="actor")invalid(p,"Invalid artwork request");return {target,scope,id:key,part:"description",offset};}
 if(target==="catalog"){exact(a,["target","part","offset"],p);return {target,part:choice(a.part,["entries","sections"] as const,p),offset};}
 const key=id(a.id,p+"/id");
 if(target==="activity"){exact(a,["target","id","entryId","part","offset"],p);return {target,id:key,entryId:id(a.entryId,p+"/entryId"),part:choice(a.part,["description","fields"] as const,p),offset};}
 exact(a,["target","id","part","offset"],p);const part=choice(a.part,["description","fields","activities"] as const,p);if(target==="section"&&part==="activities")invalid(p,"Section has no activities");return {target,id:key,part,offset};
}
function field(v:unknown):PublicDetailField{const x=exact(v,["label","value"],p);return {label:text(x.label,p),value:text(x.value,p,2048,true)};}
function header(v:unknown):ActivityHeader{const x=exact(v,["id","name","kind"],p);return {id:id(x.id,p),name:text(x.name,p),kind:text(x.kind,p)};}
function entryHeader(v:unknown):EntryHeader{const x=exact(v,["id","name","kind","fields"],p,["containerId"]);return {id:id(x.id,p),name:text(x.name,p),kind:choice(x.kind,DETAIL_KINDS,p),fields:arr(x.fields,p,16).map(field),...(Object.hasOwn(x,"containerId")?{containerId:id(x.containerId,p)}:{})};}
function sectionHeader(v:unknown):SectionHeader{const x=exact(v,["id","title"],p);return {id:id(x.id,p),title:text(x.title,p)};}
export function validateDetailPage(value:unknown,expected:DetailRequest):DetailPage{
 if(bytes(value)>MAX_PAGE)invalid(p,"Detail response exceeds budget");
 const request=validateDetailRequest(expected),o=exact(value,["version","request","name","nextOffset",request.part],p);
 if(o.version!==1||JSON.stringify(validateDetailRequest(o.request))!==JSON.stringify(request))invalid(p,"Detail response identity mismatch");
 const name=text(o.name,p),nextOffset=o.nextOffset===null?null:num(o.nextOffset,p,request.offset+1,request.target==="artwork"?ARTWORK_CHARS:65536);
 const base={version:1 as const,request,name,nextOffset};
 if(request.part==="description"){
  const description=text(o.description,p,request.target==="artwork"?ARTWORK_PAGE:MAX_CHARS,true);if(request.target==="artwork"&&!/^[A-Za-z0-9+/:;,=.-]*$/.test(description))invalid(p,"Invalid artwork fragment");if(nextOffset!==null&&nextOffset!==request.offset+description.length)invalid(p,"Description page offset mismatch");
  return {...base,description};
 }
 if(request.part==="fields"){const fields=arr(o.fields,p,16).map(field);if(nextOffset!==null&&nextOffset!==request.offset+fields.length)invalid(p,"Field page offset mismatch");return {...base,fields};}
 if(request.target==="catalog"){
  if(request.part==="entries"){const entries=arr(o.entries,p,16).map(entryHeader);checkRows(entries,request,nextOffset);return {...base,entries};}
  const sections=arr(o.sections,p,16).map(sectionHeader);checkRows(sections,request,nextOffset);return {...base,sections};
 }
 const activities=arr(o.activities,p,16).map(header);if(new Set(activities.map(a=>a.id)).size!==activities.length||nextOffset!==null&&nextOffset!==request.offset+activities.length)invalid(p,"Activity page offset mismatch");return {...base,activities};
}
function checkRows(rows:readonly {id:string}[],request:DetailRequest,nextOffset:number|null){if(new Set(rows.map(r=>r.id)).size!==rows.length||nextOffset!==null&&(rows.length===0||nextOffset!==request.offset+rows.length))invalid(p,"Catalogue page offset mismatch");}
const rawCache=new WeakMap<CharacterRecord,unknown>();
 function rawSource(record:CharacterRecord){if(rawCache.has(record))return rawCache.get(record);const raw=parseCharacterJson(enc.encode(record.original));rawCache.set(record,raw);return raw;}
 const publicFields=(rows:readonly {label:string;value:string;visibility:string}[])=>rows.filter(r=>r.visibility==="player").map(({label,value})=>({label,value}));
/** Authority resolves record from its private binding, never from a guest-supplied archive id. */
export function readPublicDetailPage(record:CharacterRecord,raw:unknown,state?:CharacterSession):DetailPage{return readDetailPage(record,raw,false,false,state);}
/** Only after authority verifies the active player owns the exact assigned slot.
 * This scope grants Foundry character-authored narrative, never private items,
 * effects, notes, original JSON, flags, or native private content. */
export function readAssignedDetailPage(record:CharacterRecord,raw:unknown,state?:CharacterSession):DetailPage{return readDetailPage(record,raw,false,true,state);}
/** Local owner view only; never register this function as an RPC. */
export function readPrivateDetailPage(record:CharacterRecord,raw:unknown):DetailPage{return readDetailPage(record,raw,true);}
function readDetailPage(record:CharacterRecord,raw:unknown,owner:boolean,assigned=false,state?:CharacterSession):DetailPage{
 const request=validateDetailRequest(raw),details=characterDetails(record),hidden=privateDetailIds(record);
 if(!details)invalid(p,"Details unavailable");
 if(request.target==="artwork"){
  if(record.origin!=="foundry"||request.scope==="actor"&&!assigned&&!owner||request.scope==="entry"&&(!details.entries.some(e=>e.id===request.id&&e.visibility==="player")||hidden.has(request.id)))invalid(p,"Artwork unavailable");
  const data=findArtwork(rawSource(record),request.scope,request.id);if(request.offset>data.length)invalid(p,"Invalid artwork cursor");const end=Math.min(data.length,request.offset+ARTWORK_PAGE);
  return validateDetailPage({version:1,request,name:"Artwork",description:data.slice(request.offset,end),nextOffset:end<data.length?end:null},request);
 }
 const allowed=(r:{visibility:string})=>owner||r.visibility==="player";
 const personal=assigned&&record.origin==="foundry";
 const personalSections=new Set(["biography","appearance","trait","ideal","bond","flaw"]);
 const personalFields=new Set(["Age","Gender","Height","Weight","Eyes","Hair","Skin","Faith"]);
 const sectionAllowed=(s:{id:string;visibility:string})=>allowed(s)||personal&&personalSections.has(s.id);
 const visibleFields=(rows:readonly {label:string;value:string;visibility:string}[])=>owner?rows.map(({label,value})=>({label,value})):publicFields(rows);
 if(request.target==="catalog"){
  if(owner)invalid(p,"Use local detail identities");
  const priority=new Set(["Level","School","Preparation","Casting class","Casting method","Type","Activation","Duration","Range","Properties","Ritual","Concentration"]);
  const rows=request.part==="entries"?publicDetailEntries(record).map(({id,name,kind,containerId,fields})=>({id,name,kind,...(containerId?{containerId}:{}),fields:fields.filter(f=>priority.has(f.label)).slice(0,12)})):details.sections.filter(sectionAllowed).map(({id,title})=>({id,title}));
  if(request.offset>rows.length)invalid(p,"Invalid catalogue cursor");
  let end=Math.min(request.offset+16,rows.length);
  for(;;){const page={version:1,request,name:"Reference catalogue",nextOffset:end<rows.length?end:null,[request.part]:rows.slice(request.offset,end)};if(bytes(page)<=MAX_PAGE)return validateDetailPage(page,request);if(--end<=request.offset)invalid(p,"Catalogue row exceeds page budget");}
 }

 let name:string,description:string,fields:PublicDetailField[],activities:ActivityHeader[]=[];
 if(request.target==="section"){
  if(request.id==="live-effects"&&state){
   if(request.part==="description")return validateDetailPage({version:1,request,name:"Current effect review",nextOffset:null,description:""},request);
   const rows=record.origin==="foundry"?liveEffectFields(record,state,rawSource(record)):[];if(request.offset>rows.length)invalid(p,"Invalid effect cursor");const end=Math.min(rows.length,request.offset+8);
   return validateDetailPage({version:1,request,name:"Current effect review",nextOffset:end<rows.length?end:null,fields:rows.slice(request.offset,end)},request);
  }
  const s=details.sections.find(s=>s.id===request.id&&sectionAllowed(s));if(!s)invalid(p,"Detail unavailable");name=s.title;description=owner?s.description:s.publicDescription;fields=personal&&s.id==="identity"?s.fields.filter(f=>f.visibility==="player"||personalFields.has(f.label)).map(({label,value})=>({label,value})):visibleFields(s.fields);
  if(personal&&personalSections.has(s.id)){try{description=extractFoundrySectionDescription(rawSource(record),s.id,false,true)??"";}catch{description="";}}
  else if(record.origin==="foundry"&&!description){try{description=extractFoundrySectionDescription(rawSource(record),s.id,owner)??description;}catch{/* bounded archive fallback */}}
 }else{
  const key=request.target==="activity"?request.entryId:request.id;
  const stored=details.entries.find(e=>e.id===key&&allowed(e));if(!stored||(!owner&&hidden.has(key)))invalid(p,"Detail unavailable");
  let entry=stored;
  if(record.origin==="foundry"){
   try{const source=rawSource(record),candidate=extractFoundryEntry(source,key,record.source.gameplay?.version===3);if(candidate&&allowed(candidate))entry=candidate;}catch{/* use bounded stored data */}
  }
  if(request.target==="activity"){
   const prior=stored.activities.find(a=>a.id===request.id&&allowed(a)),a=entry.activities.find(a=>a.id===request.id&&allowed(a));
   if(!prior||!a)invalid(p,"Detail unavailable");name=a.name;description=owner?a.description:a.publicDescription;fields=visibleFields(a.fields);
   if(request.part==="fields"&&state&&record.origin==="foundry"&&stored.visibility==="player"&&prior.visibility==="player"&&!hidden.has(key))fields=[...liveDamageFields(record,state,rawSource(record),key,a.id),...fields].slice(0,64);
  }else{
   name=entry.name;description=owner?entry.description:entry.publicDescription;fields=visibleFields(entry.fields);
   if(request.part==="fields"&&state&&record.origin==="foundry"&&stored.visibility==="player"&&!hidden.has(key)&&entry.kind==="weapon")fields=[...liveDamageFields(record,state,rawSource(record),key),...fields].slice(0,64);
   const permitted=new Set(stored.activities.filter(allowed).map(a=>a.id));
   activities=entry.activities.filter(a=>allowed(a)&&permitted.has(a.id)).map(({id,name,kind})=>({id,name,kind}));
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
