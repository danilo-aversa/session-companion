import {useState,type ReactNode} from "react";
import type {DetailEntry,DetailSection,DetailActivity,DetailField,PublicDetailEntry,PublicDetailSection,PublicDetailActivity,PublicDetailField} from "../../domain/character/detail-contracts";
import type {PlayState} from "../../domain/character/play-contracts";
import {LoadReference,type LoadDetail,type FullReference} from "./LoadReference";
import {EntryPlayControls,type PlaySend} from "./PlayControls";
import {Field} from "../primitives";
import {SheetPanel} from "./SheetPrimitives";
export type Entry=DetailEntry|PublicDetailEntry;
type Section=DetailSection|PublicDetailSection;
type Activity=DetailActivity|PublicDetailActivity;
type FieldRow=DetailField|PublicDetailField;
export function useSheetDisclosures(){
 const [values,setValues]=useState<ReadonlyMap<string,boolean>>(()=>new Map());
 return {values,set:(key:string,value:boolean)=>setValues(old=>{if(old.get(key)===value)return old;const next=new Map(old);next.set(key,value);return next;})};
}
export type DisclosureState=ReturnType<typeof useSheetDisclosures>;
export function Fold({id,label,state,children,defaultOpen=false}:{id:string;label:ReactNode;state:DisclosureState;children:ReactNode;defaultOpen?:boolean}){
 const open=state.values.get(id)??defaultOpen;return <details className="sc-c-detail-fold" open={open} onToggle={e=>state.set(id,e.currentTarget.open)}><summary>{label}</summary>{open&&<div className="sc-c-detail-body">{children}</div>}</details>;
}
function Fields({fields}:{fields:FieldRow[]}){
 return fields.length?<dl className="sc-c-detail-fields">{fields.map((f,i)=><div key={i}><dt>{f.label}{"visibility" in f&&f.visibility==="private"?" · Private":""}</dt><dd>{f.value}</dd></div>)}</dl>:null;
}
function Copy({text}:{text:string}){if(!text)return null;const rows=text.split("\n"),blocks:ReactNode[]=[];let i=0;while(i<rows.length){const line=rows[i]!;if(!line.trim()){i++;continue;}const start=i;if(line.startsWith("• ")){const list:string[]=[];while(i<rows.length&&rows[i]!.startsWith("• "))list.push(rows[i++]!.slice(2));blocks.push(<ul key={start}>{list.map((v,n)=><li key={n}>{v}</li>)}</ul>);continue;}if(line.includes(" | ")){const table:string[][]=[];while(i<rows.length&&rows[i]!.includes(" | "))table.push(rows[i++]!.split(" | ").filter((v,j,arr)=>j!==arr.length-1||v.trim()).map(v=>v.trim()));blocks.push(<div className="sc-c-detail-table" key={start}><table><tbody>{table.map((row,n)=><tr key={n}>{row.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></div>);continue;}blocks.push(<p key={i}>{line}</p>);i++;}return <div className="sc-c-detail-copy">{blocks}</div>;}
export const labelFor=(kind:Entry["kind"]):string=>({spell:"Spells",feature:"Features",weapon:"Weapons",equipment:"Equipment",consumable:"Consumables",tool:"Tools",loot:"Treasure",container:"Containers",class:"Classes",subclass:"Subclasses",species:"Species",background:"Background",other:"Other"}[kind]);
export const fieldValue=(e:Entry,label:string,play?:PlayState)=>{if(label==="Preparation"){const s=play?.spells.find(s=>s.id===e.id);if(s)return s.prepared===2?"Always prepared":s.prepared===1?"Prepared":"Not prepared";}return e.fields.find(f=>f.label===label)?.value;};
const levelLabel=(e:Entry)=>fieldValue(e,"Level")==="0"?"Cantrips":fieldValue(e,"Level")?"Level "+fieldValue(e,"Level"):"Level unavailable";
const economyLabels={action:"Action",bonus:"Bonus action",reaction:"Reaction",other:"Other timing",passive:"Passive / no activation"} as const;
 type Economy=keyof typeof economyLabels;
 function economy(entry:Entry):Economy[]{const values=[fieldValue(entry,"Activation"),...entry.activities.map(a=>a.fields.find(f=>f.label==="Activation")?.value)].filter((v):v is string=>!!v);const kinds=new Set<Economy>();for(const value of values){const match=/(?:^|\s)(action|bonus|reaction)(?:\s|$)/i.exec(value);kinds.add(match?match[1]!.toLowerCase() as Economy:"other");}return kinds.size?[...kinds]:["passive"];}
 const restricted=(entry:Entry|Section|Activity)=>"visibility" in entry&&entry.visibility==="private";
export function EntryDetails({entry,state,prefix="entry",label,play,send,disabled=false,extra,activityExtra,loadDetail}:{entry:Entry;state:DisclosureState;prefix?:string;label?:string;play?:PlayState|undefined;send?:PlaySend|undefined;disabled?:boolean;extra?:ReactNode;activityExtra?:(activity:Activity)=>ReactNode;loadDetail?:LoadDetail|undefined}){
 const [full,setFull]=useState<FullReference|null>(null);
 const key=prefix+"/"+entry.id;
 const subtitle=entry.kind==="spell"?[levelLabel(entry),fieldValue(entry,"School"),fieldValue(entry,"Preparation",play)].filter(Boolean).join(" · "):fieldValue(entry,"Type")??"";
 return <Fold id={key} state={state} label={<span className="sc-c-detail-summary"><strong>{play?.favorites.includes(entry.id)?"★ ":""}{label??entry.name}</strong>{subtitle&&<span className="sc-meta">{subtitle}</span>}{restricted(entry)&&<span className="sc-meta">Private</span>}</span>}>
  {play&&<EntryPlayControls entryId={entry.id} state={play} send={send} disabled={disabled}/>} {extra}<Fields fields={full?.fields??entry.fields}/><Copy text={full?.description??entry.description}/>
  {!(full?.description??entry.description)&&<p className="sc-meta">Description unavailable in this view.</p>}
  {loadDetail&&!full&&<LoadReference target={{target:"entry",id:entry.id}} load={loadDetail} disabled={disabled} onLoaded={setFull}/>}
  {(full?full.activities.map(a=>entry.activities.find(x=>x.id===a.id)??{...a,fields:[],description:""}):entry.activities).map(a=><ActivityReference key={a.id} entryId={entry.id} activity={a} foldId={key+"/activity/"+a.id} state={state} disabled={disabled} loadDetail={loadDetail} extra={activityExtra?.(a)}/>)} 
 </Fold>;
}
function ActivityReference({entryId,activity:a,foldId,state,disabled,loadDetail,extra}:{entryId:string;activity:Activity;foldId:string;state:DisclosureState;disabled:boolean;loadDetail?:LoadDetail|undefined;extra?:ReactNode}){const [full,setFull]=useState<FullReference|null>(null);return <Fold id={foldId} state={state} label={<span className="sc-c-detail-summary"><strong>{a.name}</strong><span className="sc-meta">{a.kind}{restricted(a)?" · Private":""}</span></span>}>{extra}<Fields fields={full?.fields??a.fields}/><Copy text={full?.description??a.description}/>{loadDetail&&!full&&<LoadReference target={{target:"activity",entryId,id:a.id}} load={loadDetail} disabled={disabled} onLoaded={setFull}/>}</Fold>;}
export function DetailSections({sections,state,prefix="section"}:{sections:Section[];state:DisclosureState;prefix?:string}){
 return <>{sections.map(s=><Fold key={s.id} id={prefix+"/"+s.id} state={state} label={<span>{s.title}{restricted(s)?" · Private":""}</span>}><Fields fields={s.fields}/><Copy text={s.description}/></Fold>)}</>;
}
export function DetailsBrowser({entries,state,title,prefix,spells=false,play,send,disabled=false,extra,activityExtra,loadDetail}:{entries:Entry[];state:DisclosureState;title:string;prefix:string;spells?:boolean;play?:PlayState|undefined;send?:PlaySend|undefined;disabled?:boolean;extra?:(entry:Entry)=>ReactNode;activityExtra?:(entry:Entry,activity:Activity)=>ReactNode;loadDetail?:LoadDetail|undefined}){
 const [query,setQuery]=useState(""),[school,setSchool]=useState(""),[preparation,setPreparation]=useState(""),[favoritesOnly,setFavoritesOnly]=useState(false),[castingClass,setCastingClass]=useState(""),[timing,setTiming]=useState(""),[availability,setAvailability]=useState(""),[ritualOnly,setRitualOnly]=useState(false),[concentrationOnly,setConcentrationOnly]=useState(false);
 const schools=Array.from(new Set(entries.map(e=>fieldValue(e,"School")).filter((s):s is string=>!!s))).sort();
 const classes=Array.from(new Set(entries.map(e=>fieldValue(e,"Casting class")).filter((s):s is string=>!!s))).sort();
 const q=query.trim().toLocaleLowerCase();
 const filtered=entries.filter(e=>(!q||[e.name,...e.fields.map(f=>f.value)].some(s=>s.toLocaleLowerCase().includes(q)))&&(!school||fieldValue(e,"School")===school)&&(!preparation||fieldValue(e,"Preparation",play)===preparation)&&(!favoritesOnly||play?.favorites.includes(e.id))&&(!castingClass||fieldValue(e,"Casting class")===castingClass)&&(!timing||economy(e).includes(timing as Economy))&&(!availability||availability==="prepared"&&["Prepared","Always prepared"].includes(fieldValue(e,"Preparation",play)??"")||availability==="cantrip"&&fieldValue(e,"Level")==="0")&&(!ritualOnly||fieldValue(e,"Ritual")==="Yes"||fieldValue(e,"Properties")?.includes("ritual"))&&(!concentrationOnly||fieldValue(e,"Concentration")==="Yes"||fieldValue(e,"Properties")?.includes("concentration")));
 const groups=new Map<string,Entry[]>();
 for(const e of [...filtered].sort((a,b)=>spells?(Number(fieldValue(a,"Level")??99)-Number(fieldValue(b,"Level")??99)||a.name.localeCompare(b.name)):a.name.localeCompare(b.name))){
  const group=spells?levelLabel(e):prefix==="features"?economyLabels[economy(e)[0]??"passive"]:labelFor(e.kind);const rows=groups.get(group)??[];rows.push(e);groups.set(group,rows);
 }
 return <SheetPanel title={title}>
  <div className="sc-c-detail-filters">{play&&<label className="sc-c-check"><input type="checkbox" checked={favoritesOnly} onChange={e=>setFavoritesOnly(e.currentTarget.checked)}/> Favorites only</label>}<Field label={"Search "+title.toLowerCase()}><input className="sc-a-input" type="search" placeholder={"Search "+title.toLowerCase()} value={query} onChange={e=>setQuery(e.currentTarget.value)}/></Field>{(spells||prefix==="features")&&<Field label="Action economy"><select className="sc-a-input" value={timing} onChange={e=>setTiming(e.currentTarget.value)}><option value="">All timings</option>{Object.entries(economyLabels).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></Field>}
  {spells&&<><Field label="Availability"><select className="sc-a-input" value={availability} onChange={e=>setAvailability(e.currentTarget.value)}><option value="">All</option><option value="prepared">Prepared or always prepared</option><option value="cantrip">Cantrips</option></select></Field><label className="sc-c-check"><input type="checkbox" checked={ritualOnly} onChange={e=>setRitualOnly(e.currentTarget.checked)}/> Rituals only</label><label className="sc-c-check"><input type="checkbox" checked={concentrationOnly} onChange={e=>setConcentrationOnly(e.currentTarget.checked)}/> Concentration only</label><Field label="School"><select className="sc-a-input" value={school} onChange={e=>setSchool(e.currentTarget.value)}><option value="">All schools</option>{schools.map(s=><option key={s} value={s}>{s}</option>)}</select></Field><Field label="Preparation"><select className="sc-a-input" value={preparation} onChange={e=>setPreparation(e.currentTarget.value)}><option value="">All spells</option><option>Prepared</option><option>Always prepared</option><option>Not prepared</option></select></Field>{classes.length>0&&<Field label="Casting class"><select className="sc-a-input" value={castingClass} onChange={e=>setCastingClass(e.currentTarget.value)}><option value="">All classes</option>{classes.map(c=><option key={c}>{c}</option>)}</select></Field>}</>}
  </div>
  {groups.size===0?<p className="sc-meta">No matching entries.</p>:Array.from(groups,([group,rows])=><Fold key={group} id={prefix+"/group/"+group} state={state} defaultOpen label={<strong>{group} <span className="sc-meta">({rows.length})</span></strong>}>{rows.map(e=><EntryDetails key={e.id} entry={e} state={state} prefix={prefix} play={play} send={send} disabled={disabled} extra={extra?.(e)} activityExtra={a=>activityExtra?.(e,a)} loadDetail={loadDetail}/>)}</Fold>)}
 </SheetPanel>;
}
