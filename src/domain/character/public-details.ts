import {DETAIL_KINDS,DETAIL_LIMITS,PUBLIC_DETAIL_BYTES,type PublicSheetDetails,type PublicDetailEntry,type PublicDetailSection,type PublicDetailActivity,type PublicDetailField,type DetailField} from "./detail-contracts.ts";
import type {CharacterRecord} from "./contracts.ts";
import {characterDetails,parseCharacterJson} from "./importer.ts";
import {isExecutableFoundryDocument} from "./foundry-details.ts";
import {safeContainerLinks} from "./containment.ts";
import {arr,exact,id,text,unique,choice,bounded,invalid} from "./validate.ts";
const enc=new TextEncoder();
const bytes=(v:unknown)=>enc.encode(JSON.stringify(v)).length;
function fields(v:unknown,p:string):PublicDetailField[]{return arr(v,p,DETAIL_LIMITS.fields).map((v,i)=>{const x=exact(v,["label","value"],p+"/"+i);return {label:text(x.label,p+"/label"),value:text(x.value,p+"/value",DETAIL_LIMITS.field,true)};});}
const description=(v:unknown,p:string)=>text(v,p,DETAIL_LIMITS.description,true);
function activity(v:unknown,p:string):PublicDetailActivity{const x=exact(v,["id","name","kind","fields","description"],p);return {id:id(x.id,p+"/id"),name:text(x.name,p+"/name"),kind:text(x.kind,p+"/kind"),fields:fields(x.fields,p+"/fields"),description:description(x.description,p+"/description")};}
function entry(v:unknown,p:string):PublicDetailEntry{const x=exact(v,["id","name","kind","fields","description","activities"],p,["containerId"]);return {id:id(x.id,p+"/id"),...(Object.hasOwn(x,"containerId")?{containerId:id(x.containerId,p+"/containerId")}:{}),name:text(x.name,p+"/name"),kind:choice(x.kind,DETAIL_KINDS,p+"/kind"),fields:fields(x.fields,p+"/fields"),description:description(x.description,p+"/description"),activities:unique(arr(x.activities,p+"/activities",DETAIL_LIMITS.activities).map((a,i)=>activity(a,p+"/activities/"+i)),p+"/activities")};}
function section(v:unknown,p:string):PublicDetailSection{const x=exact(v,["id","title","fields","description"],p);return {id:id(x.id,p+"/id"),title:text(x.title,p+"/title"),fields:fields(x.fields,p+"/fields"),description:description(x.description,p+"/description")};}
export function validatePublicSheetDetails(v:unknown):PublicSheetDetails{
 const p="sheet/details",o=exact(v,["version","sections","entries","omittedEntries","omittedSections","omittedDescriptions"],p,["omittedMetadata"]);
 if(o.version!==1||bytes(v)>PUBLIC_DETAIL_BYTES)invalid(p,"Unsupported or oversized sheet details");
 const entries=unique(arr(o.entries,p+"/entries",DETAIL_LIMITS.entries).map((v,i)=>entry(v,p+"/entries/"+i)),p+"/entries");
 const links=safeContainerLinks(entries);if(entries.some(e=>e.containerId!==undefined&&links.get(e.id)!==e.containerId))invalid(p,"Invalid visible container relation");
 return {version:1,sections:unique(arr(o.sections,p+"/sections",DETAIL_LIMITS.sections).map((v,i)=>section(v,p+"/sections/"+i)),p+"/sections"),entries,omittedEntries:bounded(o.omittedEntries,p+"/omittedEntries"),omittedSections:bounded(o.omittedSections,p+"/omittedSections"),omittedDescriptions:bounded(o.omittedDescriptions,p+"/omittedDescriptions"),...(Object.hasOwn(o,"omittedMetadata")?{omittedMetadata:bounded(o.omittedMetadata,p+"/omittedMetadata")}:{})};
}
const publicFields=(f:DetailField[])=>f.filter(x=>x.visibility==="player").map(({label,value})=>({label,value}));
/** A private canonical item always wins over a contradictory detail visibility. */
const executableCache=new WeakMap<CharacterRecord,Set<string>>();
function executableIds(record:CharacterRecord){let result=executableCache.get(record);if(result)return result;result=new Set<string>();if(record.origin==="foundry"){try{const raw=parseCharacterJson(enc.encode(record.original)) as {items?:unknown[]};for(const item of Array.isArray(raw?.items)?raw.items:[])if(isExecutableFoundryDocument(item)&&item&&typeof item==="object"&&"_id" in item&&typeof item._id==="string")result.add(item._id);}catch{/* invalid source handled by archive validation */}}executableCache.set(record,result);return result;}
export function privateDetailIds(record:CharacterRecord):Set<string>{
 const c=record.source,details=characterDetails(record),ids=new Set<string>(executableIds(record));
 for(const e of details?.entries??[])if(e.visibility==="private")ids.add(e.id);
 for(const e of [...c.items,...c.spells,...c.attacks])if(e.visibility==="private")ids.add(e.id);
 for(const r of c.resources)if(r.visibility==="private"&&r.id.startsWith("uses-"))ids.add(r.id.slice(5));
 // Legacy malformed/unavailable Foundry metadata: withhold potentially unidentified item data.
 if(record.origin==="foundry"&&!details)for(const e of [...c.items,...c.spells,...c.attacks])ids.add(e.id);
 return ids;
}
/** For a future authorized, bounded detail-read endpoint. The caller must enforce character assignment. */
export function publicDetailEntries(record:CharacterRecord):PublicDetailEntry[]{
 const details=characterDetails(record);if(!details)return [];
 const hidden=privateDetailIds(record);
 const visible=details.entries.filter(e=>e.visibility==="player"&&!hidden.has(e.id)),visibleIds=new Set(visible.map(e=>e.id));
 const links=safeContainerLinks(visible.map(e=>{const {containerId,...entry}=e;return containerId&&visibleIds.has(containerId)?{...entry,containerId}:entry;}));
 return visible.map(e=>({id:e.id,...(links.has(e.id)?{containerId:links.get(e.id)!}:{}),name:e.name,kind:e.kind,fields:publicFields(e.fields),description:e.publicDescription,activities:e.activities.filter(a=>a.visibility==="player").map(a=>({id:a.id,name:a.name,kind:a.kind,fields:publicFields(a.fields),description:a.publicDescription}))}));
}
/** Compact snapshot projection. Explicit omission counters, no silent clipping or private fallback. */
const projectionCache=new WeakMap<CharacterRecord,Map<string,PublicSheetDetails|undefined>>();
export type DetailProjectionPolicy="legacy"|"play-first";
export function publicSheetDetails(record:CharacterRecord,byteBudget:number=PUBLIC_DETAIL_BYTES,policy:DetailProjectionPolicy="legacy"):PublicSheetDetails|undefined{
 const budget=Math.min(PUBLIC_DETAIL_BYTES,Math.max(0,byteBudget)),key=policy+":"+budget;let cache=projectionCache.get(record);if(!cache){cache=new Map();projectionCache.set(record,cache);}
 if(cache.has(key))return structuredClone(cache.get(key));const result=buildPublicSheetDetails(record,budget,policy);if(cache.size>=4)cache.delete(cache.keys().next().value!);cache.set(key,result);return structuredClone(result);
}
function buildPublicSheetDetails(record:CharacterRecord,byteBudget:number,policy:DetailProjectionPolicy):PublicSheetDetails|undefined{
 const details=characterDetails(record);if(!details)return undefined;
 const budget=Math.min(PUBLIC_DETAIL_BYTES,Math.max(0,byteBudget));
 const out:PublicSheetDetails={version:1,sections:[],entries:[],omittedEntries:0,omittedSections:0,omittedDescriptions:0,omittedMetadata:0};
 if(budget<bytes(out)+128)return undefined;
 const sections=details.sections.filter(s=>s.visibility==="player").map(s=>({id:s.id,title:s.title,fields:publicFields(s.fields),description:s.publicDescription}));
 const entries=publicDetailEntries(record);
 const fits=()=>bytes(out)<=budget-128;
 const descriptions:{target:{description:string};text:string}[]=[];
 const metadata:{target:{fields:PublicDetailField[]};fields:PublicDetailField[]}[]=[];
 const activities:{target:PublicDetailEntry;source:PublicDetailActivity[]}[]=[];
 // Pass 1: retain identities of ALL feasible entries before spending bytes on rich data.
 for(const e of entries){
  const summary:PublicDetailEntry={id:e.id,name:e.name,kind:e.kind,fields:[],description:"",activities:[]};
  out.entries.push(summary);
  if(!fits()){out.entries.pop();out.omittedEntries++;continue;}
  metadata.push({target:summary,fields:e.fields});
  if(e.description)descriptions.push({target:summary,text:e.description});
  if(e.activities.length)activities.push({target:summary,source:e.activities});
 }
 for(const s of sections){
  const summary:PublicDetailSection={id:s.id,title:s.title,fields:[],description:""};out.sections.push(summary);
  if(!fits()){out.sections.pop();out.omittedSections++;continue;}
  metadata.push({target:summary,fields:s.fields});
  if(s.description)descriptions.push({target:summary,text:s.description});
 }
 // Containment only references included visible identities. Missing parents become root rows.
 const included=new Set(out.entries.map(e=>e.id));
 for(const source of entries){if(!source.containerId||!included.has(source.containerId))continue;const target=out.entries.find(e=>e.id===source.id);if(!target)continue;target.containerId=source.containerId;if(!fits()){delete target.containerId;out.omittedMetadata!++;}}
 // The old packing order remains reproducible for saved live snapshots.
 const priority=new Set(["Level","School","Preparation","Casting class","Casting method","Type","Activation","Duration","Range","Properties"]);
 const playFields=new Set(["Concentration","Ritual","Level","Preparation","Casting method"]);
 const attempted=new Set<PublicDetailField>();
 const packFields=(select:(field:PublicDetailField)=>boolean)=>{for(const m of metadata)for(const f of m.fields.filter(select)){
  if(policy==="play-first"&&attempted.has(f))continue;
  attempted.add(f);m.target.fields.push(f);if(!fits()){m.target.fields.pop();out.omittedMetadata!++;}
 }};
 const packActivities=()=>{for(const group of activities)for(const a of group.source){
  const row:PublicDetailActivity={id:a.id,name:a.name,kind:a.kind,fields:[],description:""};group.target.activities.push(row);
  if(!fits()){group.target.activities.pop();out.omittedMetadata!++;continue;}
  metadata.push({target:row,fields:a.fields});
  if(a.description)descriptions.push({target:row,text:a.description});
 }};
 if(policy==="play-first"){
  // Preserve decision-critical spell metadata and playable activity identities
  // before long navigation/reference fields and descriptions.
  packFields(f=>playFields.has(f.label));packActivities();
  packFields(f=>playFields.has(f.label)||priority.has(f.label));
 }else{packFields(f=>priority.has(f.label));packActivities();}
 for(const d of descriptions){d.target.description=d.text;if(!fits()){d.target.description="";out.omittedDescriptions++;}}
 for(const m of metadata)for(const f of m.fields){
  if(m.target.fields.includes(f))continue;
  // Priority fields already attempted; don't double-count omissions.
  if(policy==="play-first"?attempted.has(f):priority.has(f.label)&&!activities.some(g=>g.target.activities.includes(m.target as PublicDetailActivity)))continue;
  m.target.fields.push(f);if(!fits()){m.target.fields.pop();out.omittedMetadata!++;}
 }
 return validatePublicSheetDetails(out);
}
