import { useState } from "react";
import { ABILITIES, SKILLS, type CharacterRecord, type CharacterSource, type DerivedCharacter, type Skill } from "../../domain/character/contracts";
import {characterViewSource} from "../../domain/character/importer";
import { validId } from "../../domain/adventure/contracts";
import { Button, ChoiceField, Field, IconButton } from "../";
import { SheetPanel } from "./SheetPrimitives";
import {ModifierCorrection} from "./ModifierCorrection";
import {MovementCorrection} from "./MovementCorrection";
import {SlotCorrection} from "./SlotCorrection";
import { ABILITY_LABELS, SKILL_LABELS } from "./CharacterSheet";

function fields(record:CharacterRecord,derived:DerivedCharacter){
 const c=characterViewSource(record);
 return [
  {value:"ac",label:"Armor class"},{value:"initiative",label:"Initiative"},{value:"speed",label:"Speed (ft)"},{value:"hpMax",label:"Maximum HP"},{value:"proficiency",label:"Proficiency"},
  {value:"capacityLb",label:"Capacity (lb)"},{value:"weightLb",label:"Weight (lb)"},
  ...ABILITIES.flatMap(k=>[{value:"ability:"+k,label:ABILITY_LABELS[k]+" modifier"},{value:"save:"+k,label:ABILITY_LABELS[k]+" save"}]),
  ...(Object.keys(SKILLS) as Skill[]).map(k=>({value:"skill:"+k,label:SKILL_LABELS[k]})),
  ...derived.attacks.map(a=>({value:"attack:"+a.id,label:"Attack: "+a.name})),
  ...derived.spellcasting.flatMap(s=>{const label=c.classes.find(cl=>cl.id===s.classId)?.name??s.classId;return [{value:"spellAttack:"+s.classId,label:label+" spell attack"},{value:"spellDC:"+s.classId,label:label+" save DC"}];})
 ];
}
/** A correction is an explicit new native archive revision, never an update of the current source or session. */
export function OverrideEditor({record,derived,disabled,onSave,onCancel}:{record:CharacterRecord;derived:DerivedCharacter;disabled:boolean;onSave:(source:CharacterSource)=>void;onCancel:()=>void}){
 const options=fields(record,derived),c=characterViewSource(record);
 const [mode,setMode]=useState<"stats"|"slots"|"movement"|"modifiers">("stats");
 const [key,setKey]=useState(options[0]!.value);
 const [revision,setRevision]=useState("");
 const [value,setValue]=useState(c.overrides[options[0]!.value]?String(c.overrides[options[0]!.value]!.value):"");
 const [reason,setReason]=useState(c.overrides[options[0]!.value]?.reason??"");
 const [remove,setRemove]=useState(false);
 const existing=c.overrides[key];
 const number=value.trim()!==""&&/^-?\d+(?:\.\d+)?$/.test(value)?Number(value):NaN;
 const validRevision=validId(revision)&&revision!==c.revision;
 const valid=validRevision&&(remove?!!existing:Number.isFinite(number)&&reason.trim().length>0);
 function choose(next:string){setKey(next);setValue(c.overrides[next]?String(c.overrides[next]!.value):"");setReason(c.overrides[next]?.reason??"");setRemove(false);}
 if(mode==="modifiers")return <ModifierCorrection record={record} source={c} disabled={disabled} onSave={onSave} onCancel={()=>setMode("stats")}/>;
 if(mode==="movement")return <MovementCorrection source={c} disabled={disabled} onSave={onSave} onCancel={()=>setMode("stats")}/>;
 if(mode==="slots")return <SlotCorrection source={c} derived={derived} disabled={disabled} onSave={onSave} onCancel={()=>setMode("stats")}/>;
 return <SheetPanel title="Stat correction" action={<IconButton label="Close stat correction" icon="close" onClick={onCancel} disabled={disabled}/>}>
 <p className="sc-meta">Creates a new native revision. The original source and existing sessions are unchanged. Import warnings remain on the original revision.</p>
 {c.schemaVersion===2&&<div className="sc-actions"><Button disabled={disabled} onClick={()=>setMode("slots")}>Correct spell and pact slots</Button><Button disabled={disabled} onClick={()=>setMode("movement")}>Correct movement modes</Button><Button disabled={disabled} onClick={()=>setMode("modifiers")}>Review conditional modifiers</Button></div>}
 <ChoiceField label="Statistic" value={key} options={options} disabled={disabled} onChange={choose}/>
 {existing&&<div className="sc-c-diagnostic"><strong>Existing override: {existing.value}</strong><span>{existing.reason}</span><Button disabled={disabled} aria-pressed={remove} onClick={()=>setRemove(v=>!v)}>{remove?"Keep override":"Remove override in new revision"}</Button></div>}
 {!remove&&<><Field label="Override value"><input className="sc-a-input" inputMode="decimal" value={value} disabled={disabled} onChange={e=>setValue(e.currentTarget.value)}/></Field><Field label="Reason"><textarea className="sc-c-textarea" rows={3} value={reason} maxLength={1024} disabled={disabled} onChange={e=>setReason(e.currentTarget.value)}/></Field></>}
 <Field label="New revision ID"><input className="sc-a-input" value={revision} maxLength={128} autoComplete="off" disabled={disabled} onChange={e=>setRevision(e.currentTarget.value)} aria-invalid={!!revision&&!validRevision}/></Field>
 <div className="sc-actions"><Button variant="primary" icon="check" disabled={!valid||disabled} onClick={()=>{
  const overrides={...c.overrides};if(remove)delete overrides[key];else overrides[key]={value:number,reason:reason.trim()};
  onSave({...c,revision,overrides});
 }}>Import corrected revision</Button><Button disabled={disabled} onClick={onCancel}>Cancel</Button></div>
 </SheetPanel>;
}
