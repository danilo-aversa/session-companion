import { useEffect, useId, useState, type ReactNode } from "react";
import { Button, IconButton, Field } from "../primitives";
import { Glyph, type GlyphName } from "../artwork";
import { parseIntegerDraft, resourcePercent, stepIntegerValue } from "./edit-values";

export type SheetSection = "overview" | "actions" | "resources" | "inventory" | "notes";
export const SHEET_SECTIONS:readonly {id:SheetSection;label:string;icon:GlyphName}[]=[
 {id:"overview",label:"Overview",icon:"person"},{id:"actions",label:"Actions",icon:"bolt"},{id:"resources",label:"Resources",icon:"heart"},{id:"inventory",label:"Inventory",icon:"bag"},{id:"notes",label:"Notes",icon:"notes"}
];
export function SheetNavigation({section,onChange}:{section:SheetSection;onChange:(value:SheetSection)=>void}){
 return <nav className="sc-c-sheet-nav" aria-label="Character sheet sections">{SHEET_SECTIONS.map(item=><Button key={item.id} icon={item.icon} aria-current={item.id===section?"page":undefined} onClick={()=>onChange(item.id)}>{item.label}</Button>)}</nav>;
}
export function SheetPanel({title,children,action}:{title:string;children:ReactNode;action?:ReactNode}){
 const id=useId();return <section className="sc-c-panel" aria-labelledby={id}><div className="sc-c-panel-heading"><h2 id={id}>{title}</h2>{action}</div>{children}</section>;
}
export function StatValue({label,value,detail,icon,status,children}:{label:string;value:string|number|null;detail?:string;icon?:GlyphName;status?:string;children?:ReactNode}){
 const [expanded,setExpanded]=useState(false);const id=useId();
 return <div className="sc-c-stat">
  <div className="sc-c-stat-label">{icon&&<Glyph name={icon}/>}<span>{label}</span></div>
  <div className="sc-c-stat-number">{value??"—"}</div>
  {detail&&<span className="sc-meta">{detail}</span>}{status&&<span className="sc-c-stat-status">{status}</span>}
  {children&&<><IconButton icon="info" label={"Calculation: "+label} aria-expanded={expanded} aria-controls={id} onClick={()=>setExpanded(old=>!old)}/><div className="sc-c-breakdown" id={id} hidden={!expanded}>{expanded?children:null}</div></>}
 </div>;
}
/** Explicit integer editing. The parent owns limits and commits; never coerce a blank input to zero. */
export function IntegerControl({label,value,min=0,max,disabled=false,onChange}:{label:string;value:number;min?:number;max:number;disabled?:boolean;onChange:(value:number)=>void}){
 const [draft,setDraft]=useState<string|null>(null),[editBase,setEditBase]=useState<number|null>(null);const number=draft===null?(value>=min&&value<=max?value:null):parseIntegerDraft(draft,min,max);
 const stale=draft!==null&&editBase!==value&&draft!==String(value);
 const valid=number!==null;
 // A confirmed value may be outside a newly reduced edit bound (depleted item).
 // Permit correction toward the bound, but never coerce an invalid typed draft.
 const stepBase=draft===null?value:number;
 function step(delta:-1|1){if(disabled||stale)return;const next=stepIntegerValue(stepBase,min,max,delta);if(next===null)return;if(draft!==null)setDraft(String(next));else if(next!==value)onChange(next);}
 useEffect(()=>{if(draft===String(value))setDraft(null);},[draft,value]);
 return <div className="sc-c-number-control">
  <IconButton label={"Decrease "+label} icon="minus" disabled={disabled||stale||stepIntegerValue(stepBase,min,max,-1)===null} onClick={()=>step(-1)}/>
  <Field label={label} compact><input className="sc-a-input sc-c-number-input" inputMode="numeric" pattern="-?[0-9]*" value={draft??String(value)} disabled={disabled||stale}
   aria-invalid={draft!==null&&(!valid||stale)} onChange={event=>{if(draft===null)setEditBase(value);setDraft(event.currentTarget.value);}}
   onKeyDown={event=>{if(event.key==="Enter"){event.preventDefault();if(draft!==null&&valid&&!stale&&!disabled&&number!==value)onChange(number!);}else if(event.key==="Escape"){setDraft(null);}}}
   onBlur={()=>{if(draft===String(value))setDraft(null);}}/></Field>
  <IconButton label={"Increase "+label} icon="plus" disabled={disabled||stale||stepIntegerValue(stepBase,min,max,1)===null} onClick={()=>step(1)}/>
  {draft!==null&&<div className="sc-c-number-draft"><Button disabled={disabled||stale||!valid||number===value} variant="primary" aria-label={"Set "+label} onClick={()=>{onChange(number!);}}>Set</Button><IconButton label={"Cancel "+label+" edit"} icon="close" onClick={()=>setDraft(null)}/>{stale?<span role="status" className="sc-meta">Changed to {value}. Cancel to review.</span>:!valid&&<span className="sc-meta">Enter {min}–{max}.</span>}</div>}
 </div>;
}
export function ResourceControl({label,current,max,disabled,onChange,detail,editMax=max,pips=false}:{pips?:boolean;label:string;current:number;max:number;disabled:boolean;onChange:(value:number)=>void;detail?:string;editMax?:number}){
 return <div className="sc-c-resource"><div className="sc-c-resource-label"><strong>{label}</strong><span className="sc-meta">{current} / {max}{detail?" · "+detail:""}</span></div>
 {pips&&Number.isInteger(max)&&max>0&&max<=12&&editMax===max?<><div className="sc-v18-pips" aria-label={label+" remaining uses"}>{Array.from({length:max},(_,i)=>i+1).map(n=><button type="button" className="sc-v18-pip" key={n} aria-label={"Set remaining "+label+" uses to "+(n===current?n-1:n)} aria-pressed={n<=current} disabled={disabled} onClick={()=>onChange(n===current?n-1:n)}/>)}</div><details className="sc-v18-hp-edit"><summary>Set value</summary><IntegerControl label={label} value={current} max={editMax} disabled={disabled} onChange={onChange}/></details></>:<><div className="sc-c-resource-bar" aria-hidden="true"><span style={{width:resourcePercent(current,max)+"%"}}/></div><IntegerControl label={label} value={current} max={editMax} disabled={disabled||editMax===0&&current===0} onChange={onChange}/></>}</div>;
}
export interface TextDraft{value:string;base:string}
export function TextEditor({label,value,maxLength,disabled,onSave,draft,setDraft}:{label:string;value:string;maxLength:number;disabled:boolean;onSave:(value:string)=>void;draft:TextDraft|null;setDraft:(value:TextDraft|null)=>void}){
 const shown=draft?.value??value,stale=draft!==null&&draft.value!==value&&draft.base!==value;
 useEffect(()=>{if(draft?.value===value)setDraft(null);},[draft,value,setDraft]);
 return <div className="sc-c-text-edit"><Field label={label}><textarea className="sc-c-textarea" value={shown} maxLength={maxLength} rows={5} disabled={disabled||stale} onChange={event=>setDraft({value:event.currentTarget.value,base:draft?.base??value})}/></Field>
 {draft!==null&&draft.value!==value&&<div className="sc-actions"><Button variant="primary" disabled={disabled||stale} onClick={()=>{onSave(draft.value);}}>Save {label}</Button><Button onClick={()=>setDraft(null)}>Cancel</Button>{stale&&<span role="status" className="sc-meta">The confirmed notes changed. Cancel and review the current notes before saving.</span>}</div>}</div>;
}
