import {DETAIL_KINDS,DETAIL_LIMITS,type SheetDetails,type DetailField,type DetailActivity,type DetailEntry,type DetailSection} from "./detail-contracts.ts";
import {safeContainerLinks} from "./containment.ts";
import {arr,exact,id,text,unique,visibility,choice,invalid} from "./validate.ts";
function description(v:unknown,p:string){return text(v,p,DETAIL_LIMITS.description,true);}
function fields(v:unknown,p:string):DetailField[]{return arr(v,p,DETAIL_LIMITS.fields).map((v,i)=>{const x=exact(v,["label","value","visibility"],p+"/"+i);return {label:text(x.label,p+"/label"),value:text(x.value,p+"/value",DETAIL_LIMITS.field,true),visibility:visibility(x.visibility,p+"/visibility")};});}
function activity(v:unknown,p:string):DetailActivity{const x=exact(v,["id","name","kind","visibility","fields","description","publicDescription"],p),access=visibility(x.visibility,p+"/visibility"),publicDescription=description(x.publicDescription,p+"/publicDescription");
 if(access==="private"&&publicDescription)invalid(p,"Private activity cannot have public description");
 return {id:id(x.id,p+"/id"),name:text(x.name,p+"/name"),kind:text(x.kind,p+"/kind"),visibility:access,fields:fields(x.fields,p+"/fields"),description:description(x.description,p+"/description"),publicDescription};}
function entry(v:unknown,p:string):DetailEntry{const x=exact(v,["id","name","kind","visibility","fields","description","publicDescription","activities"],p,["containerId"]),access=visibility(x.visibility,p+"/visibility"),publicDescription=description(x.publicDescription,p+"/publicDescription");
 if(access==="private"&&publicDescription)invalid(p,"Private item cannot have public description");
 return {id:id(x.id,p+"/id"),...(Object.hasOwn(x,"containerId")?{containerId:id(x.containerId,p+"/containerId")}:{}),name:text(x.name,p+"/name"),kind:choice(x.kind,DETAIL_KINDS,p+"/kind"),visibility:access,fields:fields(x.fields,p+"/fields"),description:description(x.description,p+"/description"),publicDescription,activities:unique(arr(x.activities,p+"/activities",DETAIL_LIMITS.activities).map((a,i)=>activity(a,p+"/activities/"+i)),p+"/activities")};}
function section(v:unknown,p:string):DetailSection{const x=exact(v,["id","title","visibility","fields","description","publicDescription"],p),access=visibility(x.visibility,p+"/visibility"),publicDescription=description(x.publicDescription,p+"/publicDescription");
 if(access==="private"&&publicDescription)invalid(p,"Private section cannot have public description");
 return {id:id(x.id,p+"/id"),title:text(x.title,p+"/title"),visibility:access,fields:fields(x.fields,p+"/fields"),description:description(x.description,p+"/description"),publicDescription};}
export function validateSheetDetails(value:unknown):SheetDetails{
 const p="character/details",o=exact(value,["version","sections","entries"],p);
 if(o.version!==1)invalid(p,"Unsupported sheet detail version");
 if(new TextEncoder().encode(JSON.stringify(value)).length>DETAIL_LIMITS.bytes)invalid(p,"Sheet detail byte budget exceeded");
 const entries=unique(arr(o.entries,p+"/entries",DETAIL_LIMITS.entries).map((s,i)=>entry(s,p+"/entries/"+i)),p+"/entries");
 const links=safeContainerLinks(entries);if(entries.some(e=>e.containerId!==undefined&&links.get(e.id)!==e.containerId))invalid(p,"Invalid container relation");
 return {version:1,sections:unique(arr(o.sections,p+"/sections",DETAIL_LIMITS.sections).map((s,i)=>section(s,p+"/sections/"+i)),p+"/sections"),entries};
}
