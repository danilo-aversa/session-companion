import {useMemo,useState} from "react";
import type {CharacterRecord,CharacterSource,ResourceInput,Stat} from "../../domain/character/contracts";
import {CHARACTER_LIMITS} from "../../domain/character/contracts";
import {validId} from "../../domain/adventure/contracts";
import {resourceReviewDiagnostics,resourceReviewTarget,characterViewSource} from "../../domain/character/importer";
import {deriveCharacter} from "../../domain/character/rules";
import {validateCharacter} from "../../domain/character/validate";
import {initialCharacterSession} from "../../domain/character/session";
import {Button,ChoiceField,ConfirmDialog,Field,Status,TextInput} from "../";
import {SheetPanel} from "./SheetPrimitives";
const critical=[{key:"hpMax",label:"Maximum HP"},{key:"ac",label:"Armor class"},{key:"initiative",label:"Initiative modifier"},{key:"speed",label:"Speed (ft)"}] as const;
type Critical=typeof critical[number]["key"];
type StatDraft=Partial<Record<Critical,string>>;
type ManualResource={name:string;max:string;current:string;reset:ResourceInput["reset"];visibility:ResourceInput["visibility"]};
const integer=(s:string)=>/^-?\d+$/.test(s)?Number(s):NaN;
const emptyResource=():ManualResource=>({name:"",max:"",current:"",reset:"none",visibility:"private"});
export function formulaDiagnostics(record:CharacterRecord){return record.diagnostics.filter(d=>/\/uses\/max$/.test(d.path)&&/formula|not evaluated|not interpreted|unsupported/i.test(d.message));}
export function reviewedSource(record:CharacterRecord,revision:string,values:StatDraft,reason:string,manual:Record<string,ManualResource>):CharacterSource{
 const source=characterViewSource(record),overrides={...source.overrides},resources=[...source.resources];
 if(!validId(revision)||revision===source.revision)throw Error("Choose a valid, different revision ID.");
 let changed=false;
 for(const {key} of critical){const raw=values[key];if(raw===undefined||raw.trim()==="")continue;const value=integer(raw.trim());if(!Number.isSafeInteger(value)||!reason.trim())throw Error("Enter whole numbers and a reason for reviewed statistics.");overrides[key]={value,reason:reason.trim()};changed=true;}
 const allowed=new Set(resourceReviewDiagnostics(record).map(d=>d.path));
 for(const [path,row] of Object.entries(manual)){
  if(!allowed.has(path))throw Error("Resource does not match an unresolved import diagnostic.");
  const max=integer(row.max),current=integer(row.current);if(!row.name.trim()||!Number.isSafeInteger(max)||!Number.isSafeInteger(current)||!reason.trim())throw Error("Supply an explicit resource name, capacity, current value and review reason.");
  const target=resourceReviewTarget(record,path);
  if(!target)throw Error("Resource source identity is unavailable.");
  if(resources.some(r=>r.id===target.id))throw Error("Resource already exists in this revision.");
  if(target.visibility==="private"&&row.visibility!=="private")throw Error("A hidden source resource must remain private.");
  resources.push({...target,name:row.name.trim(),max,current,reset:row.reset,visibility:row.visibility});changed=true;
 }
 if(!changed)throw Error("Enter at least one reviewed correction.");
 const resourceNotes=Object.entries(manual).map(([path,row])=>"Reviewed resource "+row.name.trim()+" ("+path+"): "+reason.trim());
 const notes=resourceNotes.length?[source.notes,...resourceNotes].filter(Boolean).join("\n"):source.notes;
 const next=validateCharacter({...source,revision,overrides,resources,notes});
 // The normal native import performs the same initial-session check.
 initialCharacterSession({...record,source:next},{id:next.id,revision:next.revision,sessionId:"review"});
 return next;
}
function StatRow({label,stat}:{label:string;stat:Stat}){return <div className="sc-c-review-stat"><span>{label}</span><strong>{stat.value===null?"Unavailable":String(stat.value)}</strong><span className="sc-meta">{stat.status==="override"?"Reviewed override":stat.status==="derived"?"Derived baseline":stat.status==="imported"?"Stored input":stat.status==="missing"?"Missing input":"Unsupported"} · {stat.reason}</span></div>;}
export function CharacterImportReview({record,disabled,onSave}:{record:CharacterRecord;disabled:boolean;onSave?:((source:CharacterSource)=>void)|undefined}){
 const source=useMemo(()=>characterViewSource(record),[record]);
 const derived=useMemo(()=>deriveCharacter(source),[source]);
 const unresolved=critical.filter(({key})=>derived[key].value===null),formulas=resourceReviewDiagnostics(record);
 const formulaOnly=formulas.length===formulaDiagnostics(record).length;
 const [editing,setEditing]=useState(false),[values,setValues]=useState<StatDraft>({}),[manual,setManual]=useState<Record<string,ManualResource>>({}),[revision,setRevision]=useState(""),[reason,setReason]=useState(""),[error,setError]=useState<string|null>(null),[confirmation,setConfirmation]=useState<CharacterSource|null>(null);
 const hp=source.hp;
 const revised=useMemo(()=>confirmation?deriveCharacter(confirmation):null,[confirmation]);
 const validRevision=validId(revision.trim())&&revision.trim()!==record.source.revision;
 function stage(){try{setConfirmation(reviewedSource(record,revision.trim(),values,reason,manual));setError(null);}catch(e){setError(e instanceof Error?e.message:"Correction is not valid.");}}
 function resource(path:string,patch:Partial<ManualResource>){setManual(old=>({...old,[path]:{...(old[path]??emptyResource()),...patch}}));}
 return <SheetPanel title="Import review">
  <p className="sc-meta">{record.origin==="foundry"?"Foundry source-field import. Values are not prepared Foundry totals.":"Native archive revision."} Review both resolved baselines and unresolved fields before play. Supported numeric equipment and transferred effects are included; other effects and conditions require review. Original bytes and existing sessions are immutable.</p>
  <div className="sc-c-review-grid">{critical.map(({key,label})=><StatRow key={key} label={label} stat={derived[key]}/>)}</div>
  <p className="sc-meta">Current HP: {hp.current??"Unavailable"} · Temporary HP: {hp.temp} · {source.resources.length} imported resource pools</p>
  {unresolved.length>0&&<Status>{unresolved.length} critical {unresolved.length===1?"value requires":"values require"} manual review.</Status>}
  {onSave&&!editing&&<Button disabled={disabled} onClick={()=>setEditing(true)}>Review and correct import</Button>}
  {formulas.length>0&&<div className="sc-c-stack"><h3>{formulaOnly?"Unresolved resource formulas":"Unresolved resource pools"} ({formulas.length})</h3><p className="sc-meta">No formula is evaluated. Enter only independently verified numeric values and an explicit recovery policy.</p>{formulas.map(d=><div key={d.path} className="sc-c-diagnostic"><code>{d.path}</code><span>{d.message}</span>{editing&&!manual[d.path]&&<Button disabled={disabled||source.resources.length+Object.keys(manual).length>=CHARACTER_LIMITS.entries} onClick={()=>resource(d.path,{})}>Supply manual resource</Button>}{editing&&manual[d.path]&&<div className="sc-c-stack">
   <Field label="Resource name"><TextInput value={manual[d.path]!.name} maxLength={256} disabled={disabled} onChange={e=>resource(d.path,{name:e.currentTarget.value})}/></Field>
   <div className="sc-c-import-options"><Field label="Resource maximum"><TextInput inputMode="numeric" value={manual[d.path]!.max} disabled={disabled} onChange={e=>resource(d.path,{max:e.currentTarget.value})}/></Field><Field label="Resource current"><TextInput inputMode="numeric" value={manual[d.path]!.current} disabled={disabled} onChange={e=>resource(d.path,{current:e.currentTarget.value})}/></Field></div>
   <ChoiceField label="Recovery" value={manual[d.path]!.reset} options={[{value:"none",label:"Manual / none"},{value:"short",label:"Short rest"},{value:"long",label:"Long rest"},...(source.schemaVersion===2?[{value:"short-one-long",label:"+1 short rest / full long rest"}]:[])]} disabled={disabled} onChange={v=>resource(d.path,{reset:v as ResourceInput["reset"]})}/>
   <ChoiceField label="Visibility" value={manual[d.path]!.visibility} options={[{value:"private",label:"Private"},...(resourceReviewTarget(record,d.path)?.visibility==="player"?[{value:"player",label:"Player"}]:[])]} disabled={disabled||resourceReviewTarget(record,d.path)?.visibility!=="player"} onChange={v=>resource(d.path,{visibility:v as ResourceInput["visibility"]})}/>
   <Button disabled={disabled} onClick={()=>setManual(old=>{const next={...old};delete next[d.path];return next;})}>Leave resource unresolved</Button>
  </div>}</div>)}</div>}
  {editing&&<div className="sc-c-stack"><p className="sc-meta">Blank values preserve the original normalized value. Corrections are explicit final statistics, not bonuses. Existing HP current must not exceed the reviewed maximum.</p>
   <div className="sc-c-review-grid">{critical.map(({key,label})=><Field key={key} label={"Reviewed "+label}><TextInput inputMode="numeric" value={values[key]??""} placeholder={derived[key].value===null?"Unresolved":String(derived[key].value)} disabled={disabled} onChange={e=>{const value=e.currentTarget.value;setValues(old=>({...old,[key]:value}));}}/></Field>)}</div>
   <Field label="Review reason"><TextInput maxLength={1024} value={reason} placeholder="Source of the reviewed values" disabled={disabled} onChange={e=>setReason(e.currentTarget.value)}/></Field>
   <Field label="Corrected revision ID"><TextInput maxLength={128} value={revision} placeholder="e.g. r2-reviewed" autoComplete="off" spellCheck={false} aria-invalid={!!revision&&!validRevision} disabled={disabled} onChange={e=>setRevision(e.currentTarget.value)}/></Field>
   {error&&<Status tone="error">{error}</Status>}<div className="sc-actions"><Button variant="primary" disabled={disabled||!validRevision||!reason.trim()} onClick={stage}>Review corrected revision</Button><Button disabled={disabled} onClick={()=>{setEditing(false);setValues({});setManual({});setRevision("");setReason("");setError(null);}}>Cancel review</Button></div>
  </div>}
  {confirmation&&<ConfirmDialog title="Import reviewed native revision?" confirmLabel="Import reviewed revision" pending={disabled} onCancel={()=>setConfirmation(null)} onConfirm={()=>{const next=confirmation;setConfirmation(null);onSave?.(next);}}><p>{record.source.name} · {record.source.id} · {record.source.revision} → {confirmation.revision}</p>{revised&&<div className="sc-c-review-grid">{critical.map(({key,label})=><StatRow key={key} label={label} stat={revised[key]}/>)}</div>}{confirmation.resources.length>source.resources.length&&<div className="sc-c-stack"><h3>New reviewed resources</h3>{confirmation.resources.slice(source.resources.length).map(row=><p key={row.id}>{row.name} · {row.current} / {row.max} · {row.reset} · {row.visibility}</p>)}</div>}<p>Review reason: {reason.trim()}</p><p>{formulas.length-Object.keys(manual).length} unresolved resource {formulaOnly?"formulas":"pools"} left unchanged.</p><p>Only entered statistics and manually reviewed resources are changed. This does not resolve other original import warnings or migrate existing sessions.</p></ConfirmDialog>}
 </SheetPanel>;
}
