import { useState } from "react";
import { adjustHp, type CompleteHp } from "../../domain/character/hp";
import { Button, IconButton, Field } from "../primitives";
import { parseIntegerDraft } from "./edit-values";

/** Shared by archive session and remote player; parent commits through its existing CAS authority. */
export function HealthAdjustment({hp,disabled,onApply}:{hp:CompleteHp;disabled:boolean;onApply:(next:CompleteHp)=>void|Promise<boolean>}) {
 const [draft,setDraft]=useState<{base:string;amount:string}|null>(null);
 const [pending,setPending]=useState(false);
 const [failed,setFailed]=useState(false);
 const base=JSON.stringify(hp),stale=draft!==null&&draft.base!==base;
 const amount=draft===null?null:parseIntegerDraft(draft.amount,0,1000000);
 const canApply=!disabled&&!pending&&!stale&&amount!==null&&amount>0;
 const setAmount=(value:string)=>setDraft(old=>old?{...old,amount:value}:null);
 async function apply(kind:"damage"|"heal"){
  if(!canApply||amount===null)return;
  setPending(true);setFailed(false);
  try{const accepted=await onApply(adjustHp(hp,amount,kind));if(accepted!==false)setDraft(null);else setFailed(true);}
  catch{setFailed(true);}finally{setPending(false);}
 }
 return <div className="sc-c-health-adjustment">
  <Button icon="heart" aria-expanded={draft!==null} disabled={disabled||pending} onClick={()=>{setFailed(false);setDraft(old=>old?null:{base,amount:"0"});}}>Damage / healing</Button>
  {draft&&<div className="sc-c-hp-adjust-form">
   <div className="sc-c-hp-adjust-input">
    <IconButton label="Decrease amount" icon="minus" disabled={disabled||pending||stale||amount===null||amount===0} onClick={()=>setAmount(String(amount!-1))}/>
    <Field label="Amount"><input className="sc-a-input" inputMode="numeric" pattern="[0-9]*" value={draft.amount} disabled={disabled||pending||stale} aria-invalid={amount===null} onChange={e=>setAmount(e.currentTarget.value)}/></Field>
    <IconButton label="Increase amount" icon="plus" disabled={disabled||pending||stale||amount===null||amount===1000000} onClick={()=>setAmount(String(amount!+1))}/>
   </div>
   <div className="sc-actions"><Button disabled={!canApply} onClick={()=>void apply("damage")}>Damage</Button><Button disabled={!canApply} variant="primary" onClick={()=>void apply("heal")}>Heal</Button><Button disabled={pending} onClick={()=>setDraft(null)}>Cancel</Button></div>
   {stale&&<p role="status" className="sc-meta">HP changed. Cancel and reopen to review the confirmed values.</p>}
   {failed&&<p role="alert" className="sc-meta">Adjustment not confirmed. Review the current values before retrying.</p>}
  </div>}
 </div>;
}
