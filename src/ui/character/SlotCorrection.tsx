import {useState} from "react";
import type {CharacterSource,DerivedCharacter} from "../../domain/character/contracts";
import {slotId,type SlotPool} from "../../domain/character/slot-profile";
import {validateSlotProfile} from "../../domain/character/slot-validation";
import {Button,Field,ChoiceField,IconButton} from "../";
import {SheetPanel} from "./SheetPrimitives";
import {validId} from "../../domain/adventure/contracts";

type Row={kind:"slot"|"pact";level:number;max:string;current:string;origin:SlotPool["origin"]};
const draft=(p:SlotPool):Row=>({kind:p.kind,level:p.level,max:String(p.max??""),current:String(p.current??""),origin:p.origin});
const numeric=(s:string)=>s===""?null:/^\d+$/.test(s)&&Number.isSafeInteger(Number(s))&&Number(s)<=1000000?Number(s):NaN;
/** Archive corrections start from source values, never silently consume a play copy. */
export function SlotCorrection({source,derived,disabled,onSave,onCancel}:{source:CharacterSource;derived:DerivedCharacter;disabled:boolean;onSave:(source:CharacterSource)=>void;onCancel:()=>void}){
 const initial=()=>source.slotProfile?.pools.map(draft)??derived.slots.map(r=>draft({kind:r.kind==="pact"?"pact":"slot",level:r.level!,max:r.max,current:source.slotCurrent[r.id]??r.current,origin:"progression"}));
 const [rows,setRows]=useState<Row[]>(initial),[revision,setRevision]=useState(""),[kind,setKind]=useState<"slot"|"pact">("slot"),[level,setLevel]=useState("1");
 const nextLevel=Number(level),newId=slotId({kind,level:nextLevel});
 const canAdd=rows.length<10&&!rows.some(r=>slotId(r)===newId||kind==="pact"&&r.kind==="pact")&&nextLevel>=1&&nextLevel<=(kind==="pact"?5:9);
 let profile:ReturnType<typeof validateSlotProfile>|null=null;
 try{profile=validateSlotProfile({version:1,pools:rows.map(r=>({kind:r.kind,level:r.level,max:numeric(r.max),current:numeric(r.current),origin:r.origin}))});}catch{/* inline validation */}
 const validRevision=validId(revision)&&revision!==source.revision;
 function update(id:string,field:"max"|"current",value:string){setRows(old=>old.map(r=>slotId(r)===id?{...r,[field]:value,origin:"review"}:r));}
 return <SheetPanel title="Spell slot correction" action={<IconButton label="Close spell slot correction" icon="close" disabled={disabled} onClick={onCancel}/>}>
  <p className="sc-meta">Creates a new native archive revision. Existing play copies and live sessions are unchanged. Blank counts mean unknown and cannot be spent until corrected.</p>
  {rows.map(r=>{const key=slotId(r),max=numeric(r.max),current=numeric(r.current),invalid=Number.isNaN(max)||Number.isNaN(current)||current!==null&&(max===null||current>max);return <div key={key} className="sc-c-slot-correction-row"><div className="sc-c-row"><strong>{r.kind==="pact"?"Pact slot ":"Spell slot "}{r.level}</strong><IconButton label={"Remove "+key} icon="close" disabled={disabled} onClick={()=>setRows(old=>old.filter(x=>slotId(x)!==key))}/></div><div className="sc-c-slot-fields"><Field label="Maximum"><input className="sc-a-input" inputMode="numeric" placeholder="Unknown" maxLength={7} value={r.max} disabled={disabled} aria-invalid={invalid} onChange={e=>update(key,"max",e.currentTarget.value)}/></Field><Field label="Starting current"><input className="sc-a-input" inputMode="numeric" placeholder="Unknown" maxLength={7} value={r.current} disabled={disabled} aria-invalid={invalid} onChange={e=>update(key,"current",e.currentTarget.value)}/></Field></div>{invalid&&<p role="alert" className="sc-meta">Enter whole counts from 0 to 1,000,000; current cannot exceed maximum.</p>}</div>})}
  <div className="sc-c-slot-fields"><ChoiceField label="Pool type" value={kind} options={[{value:"slot",label:"Spell slot"},{value:"pact",label:"Pact slot"}]} disabled={disabled} onChange={v=>{setKind(v==="pact"?"pact":"slot");setLevel("1");}}/><ChoiceField label="Spell level" value={level} options={Array.from({length:kind==="pact"?5:9},(_,i)=>({value:String(i+1),label:String(i+1)}))} disabled={disabled} onChange={setLevel}/></div>
  <Button icon="plus" disabled={disabled||!canAdd} onClick={()=>setRows(old=>[...old,{kind,level:nextLevel,max:"",current:"",origin:"review"}])}>Add pool</Button>
  <Field label="New revision ID"><input className="sc-a-input" value={revision} maxLength={128} autoComplete="off" disabled={disabled} aria-invalid={!!revision&&!validRevision} onChange={e=>setRevision(e.currentTarget.value)}/></Field>
  <div className="sc-actions"><Button icon="check" variant="primary" disabled={disabled||!profile||!validRevision||source.schemaVersion!==2} onClick={()=>{if(profile&&source.schemaVersion===2)onSave({...source,revision,slotCurrent:{},slotProfile:profile});}}>Import corrected revision</Button><Button disabled={disabled} onClick={onCancel}>Cancel</Button></div>
 </SheetPanel>;
}
