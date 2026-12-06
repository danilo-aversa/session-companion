import {useEffect,useRef,useState} from "react";
import {Button,ChoiceField,ConfirmDialog,Field,TextInput} from "../";
import {planUse,linkedActivityCost,poolLinked,spellMethod,slotUseAllowed,requiresSlotReview,type UseAction,type UseContext} from "../../domain/character/use-action";
import type {PlaySend} from "./PlayControls";
/** Shared native/player control: user explicitly chooses costs, then confirms one action. */
export function UseControl({entryId,activityId=null,context,send,disabled}:{entryId:string;activityId?:string|null;context:UseContext;send:PlaySend;disabled:boolean}){
 const entry=context.entries.find(e=>e.id===entryId),spell=context.spells.find(e=>e.id===entryId),item=context.inventory.find(e=>e.id===entryId);
 const profile=linkedActivityCost(context,entryId,activityId),method=spellMethod(context,entryId);
 const linked=context.pools.filter(r=>poolLinked(context,entryId,activityId,r.id));
 const materials=context.inventory.filter(i=>profile?.costs.some(c=>c.kind==="item"&&c.id===i.id));
 const preparation=spell?context.play.spells.find(s=>s.id===entryId)?.prepared:undefined;
 const slots=spell&&spell.level>0&&preparation!==0&&slotUseAllowed(context,entryId,activityId)?context.pools.filter(r=>(r.kind==="slot"||r.kind==="pact")&&r.level!==undefined&&r.level>=spell.level):[];
 const canConcentrate=!!spell&&entry?.concentration!==false;
 const consumable=entry?.kind==="consumable"&&!!item&&!materials.some(i=>i.id===entryId)&&!context.gameplay?.depletion.some(d=>d.itemId===entryId&&linked.some(r=>r.id===d.poolId));
 const requiresSlot=requiresSlotReview(context,entryId,activityId);
 const available=activityId===null?!context.gameplay?.activities.some(a=>a.entryId===entryId):entry?.activities.some(a=>a.id===activityId);
 const base=JSON.stringify({entryId,activityId,linked,materials,profile,method,slots,quantity:item?.quantity,preparation,concentration:context.play.concentration,conditions:context.conditions,chargedItems:context.gameplay?.depletion.filter(d=>linked.some(r=>r.id===d.poolId)).map(d=>context.inventory.find(i=>i.id===d.itemId))});
 const [draft,setDraft]=useState<{base:string;slot:string;costs:Record<string,string>;items:Record<string,string>;waiveSlot:boolean;consume:boolean;concentration:boolean}|null>(null),[pending,setPending]=useState(false),[error,setError]=useState("");
 const operation=useRef<object|null>(null);
 useEffect(()=>()=>{operation.current=null},[]);
 const stale=draft!==null&&(draft.base!==base||!available);
 let action:UseAction|null=null,preview:string[]=[],validation="";
 if(draft&&!stale)try{
  const parse=(values:Record<string,string>)=>Object.entries(values).filter(([,v])=>v!==""&&v!=="0").map(([id,v])=>({id,amount:/^\d+$/.test(v)?Number(v):NaN}));
  const costs=parse(draft.costs),items=parse(draft.items);
  const proposed:UseAction={kind:"use",entryId,activityId,slotId:draft.slot||null,costs,...(items.length?{items}:{}),consumeItem:draft.consume,startConcentration:draft.concentration,...(draft.waiveSlot?{waiveSlot:true}:{})};
  preview=planUse(context,proposed).labels;action=proposed;
 }catch(e){validation=e instanceof Error?e.message:"Invalid cost selection";}
 if(!draft&&(!available||!linked.length&&!materials.length&&!slots.length&&!consumable&&!canConcentrate))return null;
 const update=(patch:Partial<NonNullable<typeof draft>>)=>setDraft(old=>old?{...old,...patch}:old);
 const open=()=>{if(operation.current||disabled||!available)return;setError("");setDraft({base,slot:"",costs:Object.fromEntries((profile?.costs??[]).filter(c=>c.kind==="pool").map(c=>[c.id,String(c.amount)])),items:Object.fromEntries((profile?.costs??[]).filter(c=>c.kind==="item").map(c=>[c.id,String(c.amount)])),waiveSlot:false,consume:false,concentration:false});};
 async function confirm(){if(!action||disabled||pending||stale||operation.current)return;const ticket={};operation.current=ticket;setPending(true);setError("");try{const ok=await send(action);if(operation.current!==ticket)return;if(ok===true)setDraft(null);else setError("Use not confirmed. Review the current sheet before retrying.");}catch(e){if(operation.current===ticket)setError(e instanceof Error?e.message:"Use failed");}finally{if(operation.current===ticket){operation.current=null;setPending(false);}}}
 return <><div className="sc-c-use-action"><Button icon={spell?"bolt":"play"} disabled={disabled||pending||!available||item?.quantity===0} onClick={open}>{spell?"Use spell":consumable?"Use item":"Use ability"}</Button></div>{draft&&<ConfirmDialog title={spell?"Confirm spell use":"Confirm ability or item use"} confirmLabel="Apply selected costs" confirmVariant="primary" pending={pending} confirmDisabled={disabled||stale||!action} onCancel={()=>{if(!operation.current)setDraft(null)}} onConfirm={()=>void confirm()}>
  {profile?.unresolved&&<p className="sc-meta">Some costs require review.</p>}
  {slots.length>0&&<ChoiceField label="Ordinary casting slot" value={draft.slot} disabled={disabled||pending||stale} options={[{value:"",label:"No slot selected"},...slots.map(r=>({value:r.id,label:r.name+" · "+r.current+" remaining"}))]} onChange={slot=>update({slot,waiveSlot:false})}/>}
  {requiresSlot&&draft.slot===""&&<label className="sc-c-check"><input type="checkbox" checked={draft.waiveSlot} disabled={disabled||pending||stale} onChange={e=>update({waiveSlot:e.currentTarget.checked})}/> Confirm no ordinary slot spent (table ruling)</label>}
  {spell&&preparation===0&&<p className="sc-meta">Not prepared: ordinary casting slots are unavailable. Explicit linked costs may still be tracked.</p>}
  {linked.map(r=><Field key={r.id} label={r.name+" · "+r.current+" remaining"}><TextInput inputMode="numeric" placeholder="0" value={draft.costs[r.id]??""} maxLength={7} disabled={disabled||pending||stale} onChange={e=>{const value=e.currentTarget.value;setDraft(old=>old?{...old,costs:{...old.costs,[r.id]:value}}:old);}}/></Field>)}
  {materials.map(i=><Field key={i.id} label={(i.name??"Material")+" · "+i.quantity+" remaining"}><TextInput inputMode="numeric" placeholder="0" value={draft.items[i.id]??""} maxLength={7} disabled={disabled||pending||stale} onChange={e=>{const value=e.currentTarget.value;setDraft(old=>old?{...old,items:{...old.items,[i.id]:value}}:old);}}/></Field>)}
  {consumable&&<label className="sc-c-check"><input type="checkbox" checked={draft.consume} disabled={disabled||pending||stale} onChange={e=>update({consume:e.currentTarget.checked})}/> Consume one item</label>}
  {canConcentrate&&<label className="sc-c-check"><input type="checkbox" checked={draft.concentration} disabled={disabled||pending||stale} onChange={e=>update({concentration:e.currentTarget.checked})}/> {context.play.concentration===true?"Replace current concentration":"Start concentration"} (if required)</label>}
  {preview.length>0&&<ul>{preview.map((v,i)=><li key={i}>{v}</li>)}</ul>}
  {stale?<p role="status">Confirmed values changed. Cancel and reopen before use.</p>:validation&&<p className="sc-meta">{validation}</p>}
  {error&&<p role="alert">{error}</p>}
 </ConfirmDialog>}</>;
}
