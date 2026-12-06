import {useState} from "react";
import {Button,ChoiceField,ConfirmDialog,Field,TextInput} from "../";
import {activityResourceId} from "../../domain/character/foundry-details";
import {planUse,type UseAction,type UseContext} from "../../domain/character/use-action";
import type {PlaySend} from "./PlayControls";
/** Shared native/player control: user explicitly chooses costs, then confirms one action. */
export function UseControl({entryId,activityId=null,context,send,disabled}:{entryId:string;activityId?:string|null;context:UseContext;send:PlaySend;disabled:boolean}){
 const entry=context.entries.find(e=>e.id===entryId),spell=context.spells.find(e=>e.id===entryId),item=context.inventory.find(e=>e.id===entryId);
 const linked=context.pools.filter(r=>r.id==="uses-"+entryId||activityId!==null&&r.id===activityResourceId(entryId,activityId));
 const preparation=spell?context.play.spells.find(s=>s.id===entryId)?.prepared:undefined;
 const slots=spell&&spell.level>0&&preparation!==0?context.pools.filter(r=>(r.kind==="slot"||r.kind==="pact")&&r.level!==undefined&&r.level>=spell.level):[];
 const canConcentrate=!!spell&&entry?.concentration!==false;
 const consumable=entry?.kind==="consumable"&&!!item;
 const available=activityId===null||entry?.activities.some(a=>a.id===activityId);
 const base=JSON.stringify({entryId,activityId,linked,slots,quantity:item?.quantity,preparation,concentration:context.play.concentration});
 const [draft,setDraft]=useState<{base:string;slot:string;costs:Record<string,string>;consume:boolean;concentration:boolean}|null>(null),[pending,setPending]=useState(false),[error,setError]=useState("");
 const stale=draft!==null&&draft.base!==base;
 let action:UseAction|null=null,preview:string[]=[],validation="";
 if(draft&&!stale)try{
  const costs=Object.entries(draft.costs).filter(([,v])=>v!==""&&v!=="0").map(([id,v])=>({id,amount:/^\d+$/.test(v)?Number(v):NaN}));
  const proposed:UseAction={kind:"use",entryId,activityId,slotId:draft.slot||null,costs,consumeItem:draft.consume,startConcentration:draft.concentration};
  preview=planUse(context,proposed).labels;action=proposed;
 }catch(e){validation=e instanceof Error?e.message:"Invalid cost selection";}
 if(!available||!linked.length&&!slots.length&&!consumable&&!canConcentrate)return null;
 const update=(patch:Partial<NonNullable<typeof draft>>)=>setDraft(old=>old?{...old,...patch}:old);
 const open=()=>{setError("");setDraft({base,slot:"",costs:{},consume:false,concentration:false});};
 async function confirm(){if(!action||disabled||pending||stale)return;setPending(true);setError("");try{const ok=await send(action);if(ok===true)setDraft(null);else setError("Use not confirmed. Review the current sheet before retrying.");}catch(e){setError(e instanceof Error?e.message:"Use failed");}finally{setPending(false);}}
 return <><Button disabled={disabled||item?.quantity===0} onClick={open}>{spell?"Use spell":consumable?"Use item":"Use ability"}</Button>{draft&&<ConfirmDialog title={spell?"Confirm spell use":"Confirm ability or item use"} confirmLabel="Apply selected costs" pending={pending} confirmDisabled={disabled||stale||!action} onCancel={()=>setDraft(null)} onConfirm={()=>void confirm()}>
  <p>Choose only the costs adjudicated at the table. No attack, damage, save or imported formula is rolled automatically.</p>
  {slots.length>0&&<ChoiceField label="Spend spell or pact slot" value={draft.slot} disabled={disabled||pending||stale} options={[{value:"",label:"No slot selected"},...slots.map(r=>({value:r.id,label:r.name+" · "+r.current+" remaining"}))]} onChange={slot=>update({slot})}/>}
  {spell&&preparation===0&&<p className="sc-meta">Not prepared: slot use is unavailable. Explicit linked non-slot costs may still be tracked.</p>}
  {linked.map(r=><Field key={r.id} label={r.name+" · "+r.current+" remaining"}><TextInput inputMode="numeric" placeholder="0" value={draft.costs[r.id]??""} maxLength={7} disabled={disabled||pending||stale} onChange={e=>{const value=e.currentTarget.value;setDraft(old=>old?{...old,costs:{...old.costs,[r.id]:value}}:old);}}/></Field>)}
  {consumable&&<label className="sc-c-check"><input type="checkbox" checked={draft.consume} disabled={disabled||pending||stale} onChange={e=>update({consume:e.currentTarget.checked})}/> Consume one item</label>}
  {canConcentrate&&<label className="sc-c-check"><input type="checkbox" checked={draft.concentration} disabled={disabled||pending||stale} onChange={e=>update({concentration:e.currentTarget.checked})}/> {context.play.concentration===true?"Replace current concentration":"Start concentration"} (if required)</label>}
  {preview.length>0&&<ul>{preview.map((v,i)=><li key={i}>{v}</li>)}</ul>}
  {stale?<p role="status">Confirmed values changed. Cancel and reopen before use.</p>:validation&&<p className="sc-meta">{validation}</p>}
  {error&&<p role="alert">{error}</p>}
 </ConfirmDialog>}</>;
}
