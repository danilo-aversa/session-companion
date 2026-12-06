import {useEffect,useId,useRef,useState,type ReactNode} from "react";
import {referenceValue,referenceLabel,activityLabel} from "../../domain/character/reference-vocabulary";
import {useMobileSheet,useMobileReferenceView,MobileIcon,MobileSearchFilters,entryIcon,entryTone} from "./MobileSheetPresentation";
import type {DetailEntry,DetailSection,DetailActivity,DetailField,PublicDetailEntry,PublicDetailSection,PublicDetailActivity,PublicDetailField} from "../../domain/character/detail-contracts";
import type {PlayState} from "../../domain/character/play-contracts";
import {LoadReference,readAll,type LoadDetail,type FullReference} from "./LoadReference";
import {preparationEditable} from "../../domain/character/gameplay-state";
import {EntryPlayControls,type PlaySend} from "./PlayControls";
import {Button,Field} from "../primitives";
import {SheetPanel} from "./SheetPrimitives";
import {EmbeddedArtwork} from "./LiveReferenceMedia";
export type Entry=DetailEntry|PublicDetailEntry;
type Section=DetailSection|PublicDetailSection;
type Activity=DetailActivity|PublicDetailActivity;
type FieldRow=DetailField|PublicDetailField;
export function useSheetDisclosures(){
 const [values,setValues]=useState<ReadonlyMap<string,boolean>>(()=>new Map());
 return {values,set:(key:string,value:boolean)=>setValues(old=>{if(old.get(key)===value)return old;const next=new Map(old);next.set(key,value);return next;})};
}
export type DisclosureState=ReturnType<typeof useSheetDisclosures>;
export function Fold({id,label,state,children,defaultOpen=false,variant="section"}:{id:string;label:ReactNode;state:DisclosureState;children:ReactNode;defaultOpen?:boolean;variant?:"group"|"entry"|"section"}){
 const open=state.values.get(id)??defaultOpen,mobile=useMobileSheet(),controlId=useId(),[retained,setRetained]=useState(open);
 useEffect(()=>{if(!mobile)return;if(open){setRetained(true);return;}const timer=setTimeout(()=>setRetained(false),200);return()=>clearTimeout(timer)},[mobile,open]);
 if(mobile)return <div className={"sc-m-fold sc-m-fold--"+variant} data-open={open}><button type="button" className="sc-m-fold-summary" aria-expanded={open} aria-controls={controlId} onClick={()=>state.set(id,!open)}>{label}<span className="sc-m-fold-chevron"><MobileIcon name="next"/></span></button><div id={controlId} className="sc-m-fold-reveal" inert={!open}><div>{(open||retained)&&<div className="sc-m-fold-body">{children}</div>}</div></div></div>;
 return <details className="sc-c-detail-fold" open={open} onToggle={e=>state.set(id,e.currentTarget.open)}><summary>{label}</summary>{open&&<div className="sc-c-detail-body">{children}</div>}</details>;
}
const hiddenDisplayFields=new Set(["damage scope","equipped at import","attuned at import","weapon damage (reference)","versatile damage (reference)","walking speed baseline"]);
const visibleFields=(fields:FieldRow[])=>fields.filter(f=>!hiddenDisplayFields.has(f.label.trim().toLowerCase())&&f.value.trim()!=="");
function Fields({fields,kind}:{fields:FieldRow[];kind?:Entry["kind"]}){
 fields=visibleFields(fields);
 return fields.length?<dl className="sc-c-detail-fields">{fields.map((f,i)=><div key={i}><dt>{referenceLabel(f.label)}{"visibility" in f&&f.visibility==="private"?" · Private":""}</dt><dd>{referenceValue(f.label,f.value,kind)}</dd></div>)}</dl>:null;
}
function Copy({text}:{text:string}){if(!text.trim())return null;const rows=text.split("\n"),blocks:ReactNode[]=[];let i=0;while(i<rows.length){const line=rows[i]!;if(!line.trim()){i++;continue;}const start=i;if(line.startsWith("• ")){const list:string[]=[];while(i<rows.length&&rows[i]!.startsWith("• "))list.push(rows[i++]!.slice(2));blocks.push(<ul key={start}>{list.map((v,n)=><li key={n}>{v}</li>)}</ul>);continue;}if(line.includes(" | ")){const table:string[][]=[];while(i<rows.length&&rows[i]!.includes(" | "))table.push(rows[i++]!.split(" | ").filter((v,j,arr)=>j!==arr.length-1||v.trim()).map(v=>v.trim()));blocks.push(<div className="sc-c-detail-table" key={start}><table><tbody>{table.map((row,n)=><tr key={n}>{row.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></div>);continue;}blocks.push(<p key={i}>{line}</p>);i++;}return <div className="sc-c-detail-copy">{blocks}</div>;}
export const labelFor=(kind:Entry["kind"]):string=>({spell:"Spells",feature:"Features",weapon:"Weapons",equipment:"Equipment",consumable:"Consumables",tool:"Tools",loot:"Treasure",container:"Containers",class:"Classes",subclass:"Subclasses",species:"Species",background:"Background",other:"Other"}[kind]);
export const fieldValue=(e:Entry,label:string,play?:PlayState)=>{if(label==="Preparation"){if(e.fields.find(f=>f.label==="Casting method")?.value==="atwill")return "At will";const s=play?.spells.find(s=>s.id===e.id);if(s)return s.prepared===2?"Always prepared":s.prepared===1?"Prepared":"Not prepared";}return e.fields.find(f=>f.label===label)?.value;};
export function displayFieldValue(e:Entry,label:string,play?:PlayState){const value=fieldValue(e,label,play);return value===undefined?undefined:referenceValue(label,value,e.kind);}
export function referenceSearchTerms(e:Entry){return [e.name,...e.fields.flatMap(f=>[f.value,referenceValue(f.label,f.value,e.kind)])];}
const levelLabel=(e:Entry)=>fieldValue(e,"Level")==="0"?"Cantrips":fieldValue(e,"Level")?"Level "+fieldValue(e,"Level"):"Level unavailable";
const economyLabels={action:"Action",bonus:"Bonus action",reaction:"Reaction",free:"Free / no action",other:"Other timing",passive:"Passive / no activation"} as const;
 type Economy=keyof typeof economyLabels;
 export function entryEconomy(entry:Entry):Economy[]{const values=[fieldValue(entry,"Activation"),...entry.activities.map(a=>a.fields.find(f=>f.label==="Activation")?.value)].filter((v):v is string=>!!v);const kinds=new Set<Economy>();for(const value of values){const match=/(?:^|\s)(bonus(?:\s+action)?|reaction|free(?:\s+action)?|no\s+action|action)(?:\s|$)/i.exec(value);const timing=match?.[1]?.toLowerCase();kinds.add(timing?.startsWith("bonus")?"bonus":timing?.startsWith("free")||timing?.startsWith("no")?"free":timing==="reaction"?"reaction":timing==="action"?"action":"other");}return kinds.size?[...kinds]:["passive"];}
 const restricted=(entry:Entry|Section|Activity)=>"visibility" in entry&&entry.visibility==="private";
/** Compact reference facts. Stored formulas are not presented as calculated damage. */
const factLabels:Partial<Record<Entry["kind"],readonly (readonly [string,string])[]>>={
 weapon:[["Base damage formula","Base damage"],["Versatile damage formula","Versatile damage"],["Weapon reach / range","Reach / range"],["Weapon mastery","Mastery"]],
 spell:[["Activation","Casting time"],["Range","Range"],["Duration","Duration"],["Components","Components"],["Targets","Targets"],["Area","Area"]],
 equipment:[["Rarity","Rarity"],["Weight per item","Weight"],["Price","Price"],["Attunement","Attunement"]],
 consumable:[["Rarity","Rarity"],["Weight per item","Weight"],["Price","Price"]],
 tool:[["Weight per item","Weight"],["Price","Price"]]
};
function quickFacts(fields:FieldRow[],kind:Entry["kind"]){return (factLabels[kind]??[]).flatMap(([label,title])=>{const f=fields.find(x=>x.label===label);return f&&f.value.trim()&&!(label==="Area"&&/^(?:—|-|none|n\/a|0)$/i.test(f.value.trim()))?[{field:f,title}]:[]});}
function QuickFacts({facts,kind}:{facts:ReturnType<typeof quickFacts>;kind:Entry["kind"]}){return facts.length?<div className="sc-m-reference-facts" data-kind={kind}>{facts.map(f=><div key={f.field.label} className="sc-m-reference-fact" data-fact={f.field.label}><small>{f.title}</small><strong>{referenceValue(f.field.label,f.field.value,kind)}</strong></div>)}</div>:null;}
const dynamicFact=(f:FieldRow)=>/^(Base damage formula|Versatile damage formula|Damage formula \d+|Damage scope|Scaling)$/.test(f.label);
function useOpenedReference(target:Parameters<typeof readAll>[0],open:boolean,loadDetail:LoadDetail|undefined,disabled:boolean,mobile:boolean){
 const {revision,active}=useMobileReferenceView(),[earlyCopy,setEarlyCopy]=useState<{identity:string;text:string}|null>(null),[stored,setStored]=useState<{identity:string;revision:string;value:FullReference;complete:boolean}|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState("");
 const loader=useRef(loadDetail);loader.current=loadDetail;
 const identity=JSON.stringify(target),prior=stored?.identity===identity?stored:null,complete=!!(prior?.revision===revision&&prior.complete);
 // Preserve static reference text and activities on a stat change, but never
 // display old computed formulas as if they were current.
 const loaded=prior?{...prior.value,fields:prior.revision===revision?prior.value.fields:prior.value.fields.filter(f=>!dynamicFact(f))}:null;
 function setLoaded(value:FullReference){setStored({identity,revision,value,complete:true});}
 useEffect(()=>{if(!mobile||!active||!open||disabled||!loader.current||complete)return;let alive=true;const load=loader.current;setLoading(true);setError("");const current=()=>alive;
  void (async()=>{
   const staticReady=prior?.complete===true;
   // Read the description first on initial opening. Keep validated static text
   // and activities during later stat revisions without requesting them again.
   const description=staticReady?{description:prior.value.description}:await readAll(target,"description",load,current);if(!alive)return;setEarlyCopy({identity,text:description.description});
   const retainedFields=prior?.revision===revision?prior.value.fields:prior?.value.fields.filter(f=>!dynamicFact(f));
   // An initial partial result has no complete field list yet: retain the
   // entry's snapshot fields until the field request returns.
   if(retainedFields)setStored({identity,revision,value:{fields:retainedFields,activities:prior?.value.activities??[],description:description.description},complete:false});
   const fields=await readAll(target,"fields",load,current);if(!alive)return;
   setStored({identity,revision,value:{fields:fields.fields,activities:prior?.value.activities??[],description:description.description},complete:false});
   const activities=target.target==="entry"?(staticReady?{activities:prior.value.activities}:await readAll(target,"activities",load,current)):null;if(!alive)return;
   setStored({identity,revision,value:{fields:fields.fields,activities:activities?.activities??[],description:description.description},complete:true});
  })().catch(e=>{if(alive)setError(e instanceof Error?e.message:"Reference unavailable");}).finally(()=>{if(alive)setLoading(false);});
  return()=>{alive=false;setLoading(false);};
 },[identity,open,!!loadDetail,disabled,mobile,complete,revision,active]);
 return {loaded,setLoaded,loading,error,complete,earlyDescription:earlyCopy?.identity===identity?earlyCopy.text:undefined};
}
export function EntryDetails({entry,state,prefix="entry",label,play,send,disabled=false,extra,activityExtra,loadDetail,summaryEnd,summarySubtitle}:{entry:Entry;state:DisclosureState;prefix?:string;label?:string;play?:PlayState|undefined;send?:PlaySend|undefined;disabled?:boolean;extra?:ReactNode;activityExtra?:(activity:Activity)=>ReactNode;loadDetail?:LoadDetail|undefined;summaryEnd?:ReactNode;summarySubtitle?:string|undefined}){
 const mobile=useMobileSheet(),key=prefix+"/"+entry.id,open=state.values.get(key)??false,{active}=useMobileReferenceView();
 const {loaded:full,setLoaded:setFull,loading,error,complete,earlyDescription}=useOpenedReference({target:"entry",id:entry.id},open,loadDetail,disabled,mobile);
 const currentFields=visibleFields(full?.fields??entry.fields).map(f=>f.label==="Preparation"&&play?.spells.some(s=>s.id===entry.id)?{...f,value:fieldValue(entry,"Preparation",play)??f.value}:f);
 const facts=mobile?quickFacts(currentFields,entry.kind):[];
 const subtitle=entry.kind==="spell"?[levelLabel(entry),displayFieldValue(entry,"School"),fieldValue(entry,"Preparation",play)].filter(Boolean).join(" · "):displayFieldValue(entry,"Type")??"";
 const rawTiming=fieldValue(entry,"Activation")??entry.activities[0]?.fields.find(f=>f.label==="Activation")?.value;
 const timing=rawTiming?referenceValue("Activation",rawTiming,entry.kind):undefined;
 const mobileSubtitle=summarySubtitle??(entry.kind==="spell"?[displayFieldValue(entry,"School"),timing,fieldValue(entry,"Concentration")==="Yes"||fieldValue(entry,"Properties")?.includes("concentration")?"C":null,fieldValue(entry,"Ritual")==="Yes"||fieldValue(entry,"Properties")?.includes("ritual")?"R":null].filter(Boolean).join(" · "):[displayFieldValue(entry,"Type")??labelFor(entry.kind),displayFieldValue(entry,"Subtype"),timing].filter(Boolean).join(" · "));
 const end=summaryEnd??(entry.kind==="spell"?(fieldValue(entry,"Level")==="0"?"Cantrip":fieldValue(entry,"Preparation",play)):undefined);
 return <Fold id={key} state={state} variant="entry" label={mobile?<><span className="sc-m-entry-icon" data-tone={entryTone(entry.kind)}><EmbeddedArtwork scope="entry" id={entry.id} load={loadDetail} disabled={disabled} active={active&&open&&complete}><MobileIcon name={entryIcon(entry.kind)}/></EmbeddedArtwork></span><span className="sc-m-entry-name"><strong>{play?.favorites.includes(entry.id)&&<MobileIcon name="star"/>}{label??entry.name}</strong>{mobileSubtitle&&<small>{mobileSubtitle}</small>}{restricted(entry)&&<small>Private</small>}</span><span className="sc-m-entry-end" data-preparation={entry.kind==="spell"?fieldValue(entry,"Preparation",play):undefined}>{end}</span></>:<span className="sc-c-detail-summary"><strong>{play?.favorites.includes(entry.id)?"★ ":""}{label??entry.name}</strong>{subtitle&&<span className="sc-meta">{subtitle}</span>}{restricted(entry)&&<span className="sc-meta">Private</span>}</span>}>
  <Copy text={complete?full?.description??entry.description:earlyDescription??(full?.description||entry.description)}/>{mobile&&<QuickFacts facts={facts} kind={entry.kind}/>}<Fields fields={currentFields.filter(f=>!facts.some(x=>x.field===f)&&f.label.toLowerCase()!=="source rules"&&!(f.label==="Area"&&entry.kind==="spell"&&(!f.value.trim()||/^(?:—|-|none|n\/a|0)$/i.test(f.value.trim())))&&!(play&&f.label==="Preparation"))} kind={entry.kind}/>
  {loading&&<p role="status" className="sc-meta">Loading details…</p>}{error&&<p role="alert" className="sc-meta">{error}</p>}{!loading&&complete&&!(full?.description||entry.description)&&<p className="sc-meta">No description.</p>}
  {loadDetail&&(!mobile?!full:!complete&&!!error)&&<LoadReference target={{target:"entry",id:entry.id}} load={loadDetail} disabled={disabled} onLoaded={setFull}/>}
  {(full?.activities.length?full.activities.map(a=>entry.activities.find(x=>x.id===a.id)??{...a,fields:[],description:""}):entry.activities).map(a=><ActivityReference key={a.id} entryId={entry.id} activity={a} foldId={key+"/activity/"+a.id} state={state} disabled={disabled} loadDetail={loadDetail} extra={activityExtra?.(a)}/>)} 
  {extra}{play&&<EntryPlayControls entryId={entry.id} castingMethod={fieldValue(entry,"Casting method")} canPrepare={preparationEditable(fieldValue(entry,"Casting method"),fieldValue(entry,"Level")==="0"?0:undefined)} state={play} send={send} disabled={disabled}/>}<Fields fields={currentFields.filter(f=>f.label.toLowerCase()==="source rules")} kind={entry.kind}/>
 </Fold>;
}
function ActivityReference({entryId,activity:a,foldId,state,disabled,loadDetail,extra}:{entryId:string;activity:Activity;foldId:string;state:DisclosureState;disabled:boolean;loadDetail?:LoadDetail|undefined;extra?:ReactNode}){const mobile=useMobileSheet(),{loaded:full,setLoaded:setFull,loading,error,complete,earlyDescription}=useOpenedReference({target:"activity",id:a.id,entryId},state.values.get(foldId)??false,loadDetail,disabled,mobile);return <Fold id={foldId} state={state} label={<span className="sc-c-detail-summary"><strong>{a.name===a.kind?activityLabel(a.name):a.name}</strong><span className="sc-meta">{activityLabel(a.kind)}{restricted(a)?" · Private":""}</span></span>}><Copy text={complete?full?.description??a.description:earlyDescription??(full?.description||a.description)}/>{mobile&&<QuickFacts facts={(full?.fields??a.fields).filter(f=>/^(Base damage formula|Versatile damage formula|Damage formula \d+)$/.test(f.label)).map(field=>({field,title:field.label}))} kind="weapon"/>}<Fields fields={(full?.fields??a.fields).filter(f=>!mobile||!/^(Base damage formula|Versatile damage formula|Damage formula \d+)$/.test(f.label))}/>{loading&&<p role="status" className="sc-meta">Loading details…</p>}{error&&<p role="alert" className="sc-meta">{error}</p>}{loadDetail&&(!mobile?!full:!complete&&!!error)&&<LoadReference target={{target:"activity",entryId,id:a.id}} load={loadDetail} disabled={disabled} onLoaded={setFull}/>} {extra}</Fold>;}
const narrativeIds=new Set(["biography","public-biography","appearance","trait","ideal","bond","flaw"]);
const sectionTitles:Record<string,string>={trait:"Personality traits",ideal:"Ideals",bond:"Bonds",flaw:"Flaws",proficiencies:"Proficiencies & languages",movement:"Movement & senses",ancillary:"Other traits"};
function SectionReference({section:s,state,prefix,loadDetail,disabled,defaultOpen=false}:{section:Section;state:DisclosureState;prefix:string;loadDetail?:LoadDetail|undefined;disabled:boolean;defaultOpen?:boolean}){
 const [full,setFull]=useState<FullReference|null>(null),[loaded,setLoaded]=useState<{id:string;fields:FieldRow[]}|null>(null),[reading,setReading]=useState<{id:string;text:string;next:number|null}|null>(null),[loading,setLoading]=useState(false),[error,setError]=useState("");
 const mobile=useMobileSheet(),{active}=useMobileReferenceView(),open=state.values.get(prefix+"/"+s.id)??defaultOpen,loader=useRef(loadDetail);loader.current=loadDetail;
 const narrative=narrativeIds.has(s.id),continuation=useRef<object|null>(null);
 useEffect(()=>{if(!open||!active||disabled)setLoading(false);return()=>{continuation.current=null;};},[s.id,open,active,disabled]);
 // Load only the first authorized narrative page on expansion. Long biographies
 // can be read immediately without blocking on the whole document.
 useEffect(()=>{if(!mobile||!active||!open||disabled||!loader.current||full||(narrative?reading?.id===s.id:loaded?.id===s.id))return;let alive=true;setLoading(true);setError("");const load=loader.current;
  const task=narrative?load({target:"section",id:s.id,part:"description",offset:0}).then(v=>{if(alive)setReading({id:s.id,text:v.description??"",next:v.nextOffset})}):readAll({target:"section",id:s.id},"fields",load,()=>alive).then(v=>{if(alive)setLoaded({id:s.id,fields:v.fields})});
  void task.catch(e=>{if(alive)setError(e instanceof Error?e.message:"Reference unavailable")}).finally(()=>{if(alive)setLoading(false)});return()=>{alive=false;setLoading(false)};},[mobile,active,open,disabled,s.id,!!loadDetail,full,loaded?.id,reading?.id,narrative]);
 async function nextPage(){if(!loader.current||disabled||loading||!reading||reading.next===null||continuation.current)return;const cursor=reading.next,token={};continuation.current=token;setLoading(true);setError("");try{const page=await loader.current({target:"section",id:s.id,part:"description",offset:cursor});if(continuation.current===token)setReading(previous=>previous?.id===s.id&&previous.next===cursor?{id:s.id,text:previous.text+(page.description??""),next:page.nextOffset}:previous);}catch(e){if(continuation.current===token)setError(e instanceof Error?e.message:"Reference unavailable");}finally{if(continuation.current===token){continuation.current=null;setLoading(false);}}}
 const originalFields=full?.fields??(loaded?.id===s.id?loaded.fields:s.fields);
 const fields=prefix==="abilities-senses"?originalFields.filter(f=>!/(?:\(stored\)|^Species base |^Hover$|^Walking speed baseline$)/i.test(f.label)&&f.value.trim()&&!/^0(?:\s+(?:ft|m))?$/i.test(f.value.trim())):originalFields,copy=full?.description??(reading?.id===s.id?reading.text:s.description);
 const title=prefix==="abilities-senses"?"Senses":Object.hasOwn(sectionTitles,s.id)?sectionTitles[s.id]:s.title;
 return <Fold id={prefix+"/"+s.id} state={state} defaultOpen={defaultOpen} label={<span>{title}{restricted(s)?" · Private":""}</span>}><Fields fields={fields}/><Copy text={copy}/>{loading&&<p className="sc-meta" role="status">Loading…</p>}{error&&<p className="sc-meta" role="alert">{error}</p>}{reading?.id===s.id&&reading.next!==null&&!full&&<Button disabled={disabled||loading} onClick={()=>void nextPage()}>Continue reading</Button>}{!loading&&!error&&!fields.length&&!copy&&<p className="sc-meta">No details available.</p>}{loadDetail&&!full&&(!mobile||!!error||(!narrative&&!loading&&!!s.description))&&<LoadReference target={{target:"section",id:s.id}} load={loadDetail} disabled={disabled} onLoaded={setFull}/>}</Fold>;
}
export function DetailSections({sections,state,prefix="section",loadDetail,disabled=false,defaultOpen=false}:{sections:Section[];state:DisclosureState;prefix?:string;loadDetail?:LoadDetail|undefined;disabled?:boolean;defaultOpen?:boolean}){return <>{sections.map(s=><SectionReference key={s.id} section={s} state={state} prefix={prefix} loadDetail={loadDetail} disabled={disabled} defaultOpen={defaultOpen}/>)}</>;}

export function DetailsBrowser({entries,state,title,prefix,spells=false,play,send,disabled=false,extra,activityExtra,loadDetail,editableIds,hideFilters=false,ungrouped=false,summaryEnd}:{entries:Entry[];state:DisclosureState;title:string;prefix:string;spells?:boolean;play?:PlayState|undefined;send?:PlaySend|undefined;disabled?:boolean;extra?:(entry:Entry)=>ReactNode;activityExtra?:(entry:Entry,activity:Activity)=>ReactNode;loadDetail?:LoadDetail|undefined;editableIds?:ReadonlySet<string>|undefined;hideFilters?:boolean;ungrouped?:boolean;summaryEnd?:(entry:Entry)=>ReactNode}){
 const [query,setQuery]=useState(""),[school,setSchool]=useState(""),[preparation,setPreparation]=useState(""),[favoritesOnly,setFavoritesOnly]=useState(false),[castingClass,setCastingClass]=useState(""),[timing,setTiming]=useState(""),[availability,setAvailability]=useState(""),[ritualOnly,setRitualOnly]=useState(false),[concentrationOnly,setConcentrationOnly]=useState(false);
 const mobile=useMobileSheet();
 const schools=Array.from(new Set(entries.map(e=>fieldValue(e,"School")).filter((s):s is string=>!!s))).sort();
 const classes=Array.from(new Set(entries.map(e=>fieldValue(e,"Casting class")).filter((s):s is string=>!!s))).sort();
 const q=query.trim().toLocaleLowerCase();
 const filtered=entries.filter(e=>(!q||referenceSearchTerms(e).some(s=>s.toLocaleLowerCase().includes(q)))&&(!school||fieldValue(e,"School")===school)&&(!preparation||fieldValue(e,"Preparation",play)===preparation)&&(!favoritesOnly||play?.favorites.includes(e.id))&&(!castingClass||fieldValue(e,"Casting class")===castingClass)&&(!timing||entryEconomy(e).includes(timing as Economy))&&(!availability||availability==="prepared"&&["Prepared","Always prepared"].includes(fieldValue(e,"Preparation",play)??"")||availability==="cantrip"&&fieldValue(e,"Level")==="0")&&(!ritualOnly||fieldValue(e,"Ritual")==="Yes"||fieldValue(e,"Properties")?.includes("ritual"))&&(!concentrationOnly||fieldValue(e,"Concentration")==="Yes"||fieldValue(e,"Properties")?.includes("concentration")));
 const groups=new Map<string,Entry[]>();
 for(const e of [...filtered].sort((a,b)=>spells?(Number(fieldValue(a,"Level")??99)-Number(fieldValue(b,"Level")??99)||a.name.localeCompare(b.name)):a.name.localeCompare(b.name))){
  const timings=entryEconomy(e);const group=spells?levelLabel(e):mobile&&prefix==="features"?(displayFieldValue(e,"Type")??"Features"):prefix==="features"?timing?economyLabels[timing as Economy]:timings.length>1?"Multiple timings":economyLabels[timings[0]??"passive"]:labelFor(e.kind);const rows=groups.get(group)??[];rows.push(e);groups.set(group,rows);
 }
 const filterControls=<>{play&&<label className="sc-c-check"><input type="checkbox" checked={favoritesOnly} onChange={e=>setFavoritesOnly(e.currentTarget.checked)}/> Favorites only</label>}{(spells||prefix==="features")&&<Field label="Action economy"><select className="sc-a-input" value={timing} onChange={e=>setTiming(e.currentTarget.value)}><option value="">All timings</option>{Object.entries(economyLabels).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></Field>}
 {spells&&<><Field label="Availability"><select className="sc-a-input" value={availability} onChange={e=>setAvailability(e.currentTarget.value)}><option value="">All</option><option value="prepared">Prepared or always prepared</option><option value="cantrip">Cantrips</option></select></Field><label className="sc-c-check"><input type="checkbox" checked={ritualOnly} onChange={e=>setRitualOnly(e.currentTarget.checked)}/> Rituals only</label><label className="sc-c-check"><input type="checkbox" checked={concentrationOnly} onChange={e=>setConcentrationOnly(e.currentTarget.checked)}/> Concentration only</label><Field label="School"><select className="sc-a-input" value={school} onChange={e=>setSchool(e.currentTarget.value)}><option value="">All schools</option>{schools.map(s=><option key={s} value={s}>{referenceValue("School",s,"spell")}</option>)}</select></Field><Field label="Preparation"><select className="sc-a-input" value={preparation} onChange={e=>setPreparation(e.currentTarget.value)}><option value="">All spells</option><option>Prepared</option><option>Always prepared</option><option>Not prepared</option></select></Field>{classes.length>0&&<Field label="Casting class"><select className="sc-a-input" value={castingClass} onChange={e=>setCastingClass(e.currentTarget.value)}><option value="">All classes</option>{classes.map(c=><option key={c}>{c}</option>)}</select></Field>}</>}</>;
 const renderEntry=(e:Entry)=><EntryDetails key={e.id} entry={e} state={state} prefix={prefix} play={play} send={editableIds&&!editableIds.has(e.id)?undefined:send} disabled={disabled} extra={extra?.(e)} activityExtra={a=>activityExtra?.(e,a)} loadDetail={loadDetail} summaryEnd={summaryEnd?.(e)}/>;
 return <SheetPanel title={title}>
 {!hideFilters&&(mobile?<MobileSearchFilters query={query} onQuery={setQuery} placeholder={"Search "+(spells?"spells":title.toLowerCase())} active={!!(school||preparation||favoritesOnly||castingClass||timing||availability||ritualOnly||concentrationOnly)}>{play||spells||prefix==="features"?filterControls:null}</MobileSearchFilters>:<div className="sc-c-detail-filters"><Field label={"Search "+title.toLowerCase()}><input className="sc-a-input" type="search" placeholder={"Search "+title.toLowerCase()} value={query} onChange={e=>setQuery(e.currentTarget.value)}/></Field>{filterControls}</div>)}
 {groups.size===0?<p className="sc-meta">No matching entries.</p>:ungrouped?Array.from(groups.values()).flat().map(renderEntry):Array.from(groups,([group,rows])=><Fold key={group} id={prefix+"/group/"+group} state={state} variant="group" defaultOpen label={<strong>{group} <span className="sc-meta">· {rows.length}</span></strong>}>{rows.map(renderEntry)}</Fold>)}
 </SheetPanel>;
}
