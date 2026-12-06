import {useState} from "react";
import {MOVEMENT_MODES,type MovementProfile} from "../../domain/character/movement-profile";
import type {CharacterSource} from "../../domain/character/contracts";
import {validId} from "../../domain/adventure/contracts";
import {Button,Field,ChoiceField,IconButton} from "../";
import {SheetPanel} from "./SheetPrimitives";
import {MOVEMENT_LABELS} from "./MovementPanel";
import {validateMovementProfile} from "../../domain/character/movement-validation";
export function MovementCorrection({source,disabled,onSave,onCancel}:{source:CharacterSource;disabled:boolean;onSave:(source:CharacterSource)=>void;onCancel:()=>void}){
 const prior:MovementProfile=source.movementProfile??{version:1,unit:source.speedFt!==null?"ft":null,speeds:{walk:source.speedFt,fly:null,swim:null,climb:null,burrow:null},hover:null,armor:[],ignoreArmorPenalty:false,immunities:[],modifiers:[],bonus:0,multiplier:1,antimagic:false,unresolved:false};
 const [unit,setUnit]=useState(prior.unit??""),[revision,setRevision]=useState(""),[values,setValues]=useState(()=>Object.fromEntries(MOVEMENT_MODES.map(k=>[k,String(prior.speeds[k]??"")])) as Record<typeof MOVEMENT_MODES[number],string>),[hover,setHover]=useState(prior.hover===null?"":prior.hover?"yes":"no"),[strip,setStrip]=useState(false);
 const parse=(v:string)=>v.trim()===""?null:/^\d+(?:\.\d{1,3})?$/.test(v)&&Number(v)<=1000000?Number(v):NaN;
 let profile:MovementProfile|null=null;
 try{profile=validateMovementProfile({...prior,unit:unit||null,speeds:Object.fromEntries(MOVEMENT_MODES.map(k=>[k,parse(values[k])])),hover:hover===""?null:hover==="yes",...(strip?{modifiers:[],bonus:0,multiplier:1,unresolved:false}: {})},new Set(source.items.map(i=>i.id)));}catch{/* inline validation */}
 const validRevision=validId(revision)&&revision!==source.revision;
 return <SheetPanel title="Movement correction" action={<IconButton label="Close movement correction" icon="close" disabled={disabled} onClick={onCancel}/>}>
  <p className="sc-meta">Review numeric base speeds and the unit used in Foundry. Creates a new archive revision; existing play copies are unchanged. Blank means unknown.</p>
  <ChoiceField label="Movement unit" value={unit} options={[{value:"",label:"Unknown"},{value:"ft",label:"Feet"},{value:"m",label:"Metres"}]} disabled={disabled} onChange={v=>setUnit(v==="ft"||v==="m"?v:"")}/>
  <div className="sc-c-slot-fields">{MOVEMENT_MODES.map(k=><Field label={MOVEMENT_LABELS[k]+" baseline"} key={k}><input className="sc-a-input" inputMode="decimal" value={values[k]} disabled={disabled} placeholder="Unknown" maxLength={12} aria-invalid={Number.isNaN(parse(values[k]))} onChange={e=>{const value=e.currentTarget.value;setValues(old=>({...old,[k]:value}));}}/></Field>)}</div>
  <ChoiceField label="Hover" value={hover} options={[{value:"",label:"Unknown"},{value:"yes",label:"Yes"},{value:"no",label:"No"}]} disabled={disabled} onChange={setHover}/>
  {prior.modifiers.length>0&&<label className="sc-c-check"><input type="checkbox" checked={strip} disabled={disabled} onChange={e=>setStrip(e.currentTarget.checked)}/> Use reviewed base values without imported movement modifiers</label>}
  {source.overrides.speed&&<p className="sc-meta">Existing final walking speed override will be retained. Remove it in Stat correction if you want the new movement profile to control walking speed.</p>}
  <Field label="New revision ID"><input className="sc-a-input" value={revision} maxLength={128} autoComplete="off" disabled={disabled} onChange={e=>setRevision(e.currentTarget.value)} aria-invalid={!!revision&&!validRevision}/></Field>
  <div className="sc-actions"><Button icon="check" variant="primary" disabled={disabled||!profile||!validRevision||source.schemaVersion!==2} onClick={()=>{if(profile&&source.schemaVersion===2)onSave({...source,revision,movementProfile:profile,speedFt:profile.unit==="ft"&&profile.speeds.walk!==null?Math.round(profile.speeds.walk):null});}}>Import corrected revision</Button><Button disabled={disabled} onClick={onCancel}>Cancel</Button></div>
 </SheetPanel>;
}
