import {useState,type ReactNode} from "react";
import type {DetailEntry,DetailSection,DetailActivity,DetailField,PublicDetailEntry,PublicDetailSection,PublicDetailActivity,PublicDetailField} from "../../domain/character/detail-contracts";
import {Field} from "../primitives";
import {SheetPanel} from "./SheetPrimitives";
type Entry=DetailEntry|PublicDetailEntry;
type Section=DetailSection|PublicDetailSection;
type Activity=DetailActivity|PublicDetailActivity;
type FieldRow=DetailField|PublicDetailField;
export function useSheetDisclosures(){
 const [open,setOpen]=useState<ReadonlySet<string>>(()=>new Set());
 return {open,set:(key:string,value:boolean)=>setOpen(old=>{if(old.has(key)===value)return old;const next=new Set(old);if(value)next.add(key);else next.delete(key);return next;})};
}
type DisclosureState=ReturnType<typeof useSheetDisclosures>;
function Fold({id,label,state,children}:{id:string;label:ReactNode;state:DisclosureState;children:ReactNode}){
 return <details className="sc-c-detail-fold" open={state.open.has(id)} onToggle={e=>state.set(id,e.currentTarget.open)}><summary>{label}</summary>{state.open.has(id)&&<div className="sc-c-detail-body">{children}</div>}</details>;
}
function Fields({fields}:{fields:FieldRow[]}){
 return fields.length?<dl className="sc-c-detail-fields">{fields.map((f,i)=><div key={i}><dt>{f.label}{"visibility" in f&&f.visibility==="private"?" · Private":""}</dt><dd>{f.value}</dd></div>)}</dl>:null;
}
function Copy({text}:{text:string}){return text?<div className="sc-c-detail-copy">{text}</div>:null;}
const labelFor=(kind:Entry["kind"]):string=>({spell:"Spells",feature:"Features",weapon:"Weapons",equipment:"Equipment",consumable:"Consumables",tool:"Tools",loot:"Treasure",container:"Containers",class:"Classes",subclass:"Subclasses",species:"Species",background:"Background",other:"Other"}[kind]);
const fieldValue=(e:Entry,label:string)=>e.fields.find(f=>f.label===label)?.value;
const levelLabel=(e:Entry)=>fieldValue(e,"Level")==="0"?"Cantrips":fieldValue(e,"Level")?"Level "+fieldValue(e,"Level"):"Level unavailable";
const restricted=(entry:Entry|Section|Activity)=>"visibility" in entry&&entry.visibility==="private";
export function EntryDetails({entry,state,prefix="entry",label}:{entry:Entry;state:DisclosureState;prefix?:string;label?:string}){
 const key=prefix+"/"+entry.id;
 const subtitle=entry.kind==="spell"?[levelLabel(entry),fieldValue(entry,"School"),fieldValue(entry,"Preparation")].filter(Boolean).join(" · "):fieldValue(entry,"Type")??"";
 return <Fold id={key} state={state} label={<span className="sc-c-detail-summary"><strong>{label??entry.name}</strong>{subtitle&&<span className="sc-meta">{subtitle}</span>}{restricted(entry)&&<span className="sc-meta">Private</span>}</span>}>
  <Fields fields={entry.fields}/><Copy text={entry.description}/>
  {!entry.description&&<p className="sc-meta">Description unavailable in this view.</p>}
  {entry.activities.map(a=><Fold key={a.id} id={key+"/activity/"+a.id} state={state} label={<span className="sc-c-detail-summary"><strong>{a.name}</strong><span className="sc-meta">{a.kind}{restricted(a)?" · Private":""}</span></span>}><Fields fields={a.fields}/><Copy text={a.description}/></Fold>)}
 </Fold>;
}
export function DetailSections({sections,state,prefix="section"}:{sections:Section[];state:DisclosureState;prefix?:string}){
 return <>{sections.map(s=><Fold key={s.id} id={prefix+"/"+s.id} state={state} label={<span>{s.title}{restricted(s)?" · Private":""}</span>}><Fields fields={s.fields}/><Copy text={s.description}/></Fold>)}</>;
}
export function DetailsBrowser({entries,state,title,prefix,spells=false}:{entries:Entry[];state:DisclosureState;title:string;prefix:string;spells?:boolean}){
 const [query,setQuery]=useState(""),[school,setSchool]=useState(""),[preparation,setPreparation]=useState("");
 const schools=Array.from(new Set(entries.map(e=>fieldValue(e,"School")).filter((s):s is string=>!!s))).sort();
 const q=query.trim().toLocaleLowerCase();
 const filtered=entries.filter(e=>(!q||[e.name,...e.fields.map(f=>f.value)].some(s=>s.toLocaleLowerCase().includes(q)))&&(!school||fieldValue(e,"School")===school)&&(!preparation||fieldValue(e,"Preparation")===preparation));
 const groups=new Map<string,Entry[]>();
 for(const e of [...filtered].sort((a,b)=>spells?(Number(fieldValue(a,"Level")??99)-Number(fieldValue(b,"Level")??99)||a.name.localeCompare(b.name)):a.name.localeCompare(b.name))){
  const group=spells?levelLabel(e):labelFor(e.kind);const rows=groups.get(group)??[];rows.push(e);groups.set(group,rows);
 }
 return <SheetPanel title={title}>
  <div className="sc-c-detail-filters"><Field label={"Search "+title.toLowerCase()}><input className="sc-a-input" type="search" value={query} onChange={e=>setQuery(e.currentTarget.value)}/></Field>
  {spells&&<><Field label="School"><select className="sc-a-input" value={school} onChange={e=>setSchool(e.currentTarget.value)}><option value="">All schools</option>{schools.map(s=><option key={s} value={s}>{s}</option>)}</select></Field><Field label="Preparation"><select className="sc-a-input" value={preparation} onChange={e=>setPreparation(e.currentTarget.value)}><option value="">All spells</option><option>Prepared</option><option>Always prepared</option><option>Not prepared</option></select></Field></>}
  </div>
  {groups.size===0?<p className="sc-meta">No matching entries.</p>:Array.from(groups,([group,rows])=><section key={group} className="sc-c-detail-group"><h3>{group} <span className="sc-meta">({rows.length})</span></h3>{rows.map(e=><EntryDetails key={e.id} entry={e} state={state} prefix={prefix}/>)}</section>)}
 </SheetPanel>;
}
