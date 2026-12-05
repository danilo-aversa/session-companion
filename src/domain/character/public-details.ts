import {DETAIL_KINDS,DETAIL_LIMITS,PUBLIC_DETAIL_BYTES,type PublicSheetDetails,type PublicDetailEntry,type PublicDetailSection,type PublicDetailActivity,type PublicDetailField,type DetailField} from "./detail-contracts.ts";
import type {CharacterRecord} from "./contracts.ts";
import {characterDetails} from "./importer.ts";
import {arr,exact,id,text,unique,choice,bounded,invalid} from "./validate.ts";
const enc=new TextEncoder();
const bytes=(v:unknown)=>enc.encode(JSON.stringify(v)).length;
function fields(v:unknown,p:string):PublicDetailField[]{return arr(v,p,DETAIL_LIMITS.fields).map((v,i)=>{const x=exact(v,["label","value"],p+"/"+i);return {label:text(x.label,p+"/label"),value:text(x.value,p+"/value",DETAIL_LIMITS.field,true)};});}
const description=(v:unknown,p:string)=>text(v,p,DETAIL_LIMITS.description,true);
function activity(v:unknown,p:string):PublicDetailActivity{const x=exact(v,["id","name","kind","fields","description"],p);return {id:id(x.id,p+"/id"),name:text(x.name,p+"/name"),kind:text(x.kind,p+"/kind"),fields:fields(x.fields,p+"/fields"),description:description(x.description,p+"/description")};}
function entry(v:unknown,p:string):PublicDetailEntry{const x=exact(v,["id","name","kind","fields","description","activities"],p);return {id:id(x.id,p+"/id"),name:text(x.name,p+"/name"),kind:choice(x.kind,DETAIL_KINDS,p+"/kind"),fields:fields(x.fields,p+"/fields"),description:description(x.description,p+"/description"),activities:unique(arr(x.activities,p+"/activities",DETAIL_LIMITS.activities).map((a,i)=>activity(a,p+"/activities/"+i)),p+"/activities")};}
function section(v:unknown,p:string):PublicDetailSection{const x=exact(v,["id","title","fields","description"],p);return {id:id(x.id,p+"/id"),title:text(x.title,p+"/title"),fields:fields(x.fields,p+"/fields"),description:description(x.description,p+"/description")};}
export function validatePublicSheetDetails(v:unknown):PublicSheetDetails{
 const p="sheet/details",o=exact(v,["version","sections","entries","omittedEntries","omittedSections","omittedDescriptions"],p);
 if(o.version!==1||bytes(v)>PUBLIC_DETAIL_BYTES)invalid(p,"Unsupported or oversized sheet details");
 return {version:1,sections:unique(arr(o.sections,p+"/sections",DETAIL_LIMITS.sections).map((v,i)=>section(v,p+"/sections/"+i)),p+"/sections"),entries:unique(arr(o.entries,p+"/entries",DETAIL_LIMITS.entries).map((v,i)=>entry(v,p+"/entries/"+i)),p+"/entries"),omittedEntries:bounded(o.omittedEntries,p+"/omittedEntries"),omittedSections:bounded(o.omittedSections,p+"/omittedSections"),omittedDescriptions:bounded(o.omittedDescriptions,p+"/omittedDescriptions")};
}
const publicFields=(f:DetailField[])=>f.filter(x=>x.visibility==="player").map(({label,value})=>({label,value}));
/** A private canonical item always wins over a contradictory detail visibility. */
export function privateDetailIds(record:CharacterRecord):Set<string>{
 const c=record.source,details=characterDetails(record),ids=new Set<string>();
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
 return details.entries.filter(e=>e.visibility==="player"&&!hidden.has(e.id)).map(e=>({id:e.id,name:e.name,kind:e.kind,fields:publicFields(e.fields),description:e.publicDescription,activities:e.activities.filter(a=>a.visibility==="player").map(a=>({id:a.id,name:a.name,kind:a.kind,fields:publicFields(a.fields),description:a.publicDescription}))}));
}
/** Compact snapshot projection. Explicit omission counters, no silent clipping or private fallback. */
export function publicSheetDetails(record:CharacterRecord):PublicSheetDetails|undefined{
 const details=characterDetails(record);if(!details)return undefined;
 const out:PublicSheetDetails={version:1,sections:[],entries:[],omittedEntries:0,omittedSections:0,omittedDescriptions:0};
 const sections=details.sections.filter(s=>s.visibility==="player").map(s=>({id:s.id,title:s.title,fields:publicFields(s.fields),description:s.publicDescription}));
 const entries=publicDetailEntries(record);
 // Prioritize metadata for every entry; append descriptions only within the fixed snapshot budget.
 const fits=()=>bytes(out)<=PUBLIC_DETAIL_BYTES-128;
 const descriptions:{target:{description:string};text:string}[]=[];
 for(const s of sections){const summary={...s,description:""};out.sections.push(summary);
  if(!fits()){out.sections.pop();out.omittedSections++;continue;}
  if(s.description)descriptions.push({target:summary,text:s.description});
 }
 for(const e of entries){const summary:PublicDetailEntry={...e,description:"",activities:e.activities.map(a=>({...a,description:""}))};out.entries.push(summary);
  if(!fits()){out.entries.pop();out.omittedEntries++;continue;}
  if(e.description)descriptions.push({target:summary,text:e.description});
  for(const [i,a] of e.activities.entries())if(a.description)descriptions.push({target:summary.activities[i]!,text:a.description});
 }
 // Spells and features are represented even if the full reference text must be fetched separately.
 for(const d of descriptions){d.target.description=d.text;if(!fits()){d.target.description="";out.omittedDescriptions++;}}
 return validatePublicSheetDetails(out);
}
