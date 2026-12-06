import {useEffect,useState} from "react";
import {useMobileSheet,MobileIcon,conditionIcon} from "./MobileSheetPresentation";
import {COINS,type PlayAction,type PlayState} from "../../domain/character/play-contracts";
import {Button,Field} from "../primitives";
import {IntegerControl,ResourceControl,SheetPanel,TextEditor,type TextDraft} from "./SheetPrimitives";
export type PlaySend=(action:PlayAction)=>void|Promise<boolean>;
type Props={state:PlayState;disabled:boolean;send?:PlaySend|undefined};
function StatusLabel({label}:{label:string}){const mobile=useMobileSheet(),effect=["Heroic inspiration","Concentrating","Exhaustion","Death save successes","Death save failures"].includes(label);return <span className={mobile&&effect?"sc-m-status-label":undefined}>{mobile&&effect&&<MobileIcon name={conditionIcon(label)}/>}<span>{label}</span></span>;}
function Flag({label,value,disabled,onChange}:{label:string;value:boolean|null;disabled:boolean;onChange?:((value:boolean)=>void)|undefined}){
 return <div className="sc-c-row sc-c-flag-row"><StatusLabel label={label}/>{onChange?value===null?<Button disabled={disabled} aria-label={"Set "+label} onClick={()=>onChange(true)}>Set</Button>:<ToggleButton label={label} value={value} disabled={disabled} onChange={onChange}/>:<strong>{value===null?"—":value?"On":"Off"}</strong>}</div>;
}
function Count({label,value,max,disabled,onChange}:{label:string;value:number|null;max:number;disabled:boolean;onChange?:((value:number)=>void)|undefined}){
 const [draft,setDraft]=useState<string|null>(null);
 useEffect(()=>{if(value!==null)setDraft(null);},[value]);
 const n=draft!==null&&/^\d+$/.test(draft)?Number(draft):NaN;
 return <div className="sc-c-play-count"><StatusLabel label={label}/>{value!==null&&onChange?<IntegerControl label={label} value={value} max={max} disabled={disabled} onChange={onChange}/>:value===null&&onChange?<div className="sc-c-play-unknown"><Field label={label+" correction"}><input inputMode="numeric" className="sc-a-input" placeholder="Unknown" value={draft??""} disabled={disabled} onChange={e=>setDraft(e.currentTarget.value)}/></Field><Button disabled={disabled||!Number.isSafeInteger(n)||n<0||n>max} onClick={()=>onChange(n)}>Set</Button></div>:<strong>{value??"—"}</strong>}</div>;
}
export function PlayVitals({state,disabled,send}:Props){
 const [success,setSuccess]=useState(""),[failure,setFailure]=useState("");
 const complete=state.death.success!==null&&state.death.failure!==null;
 const valid=/^[0-3]$/.test(success)&&/^[0-3]$/.test(failure);
 return <SheetPanel title="Status">
  <Flag label="Heroic inspiration" value={state.inspiration} disabled={disabled} onChange={send?value=>void send({kind:"inspiration",value}):undefined}/>
  <Flag label="Concentrating" value={state.concentration} disabled={disabled} onChange={send?value=>void send({kind:"concentration",value}):undefined}/>
  <Count label="Exhaustion" value={state.exhaustion} max={6} disabled={disabled} onChange={send?value=>void send({kind:"exhaustion",value}):undefined}/>
  {complete?<><Count label="Death save successes" value={state.death.success} max={3} disabled={disabled} onChange={send?value=>void send({kind:"death",success:value,failure:state.death.failure!}):undefined}/><Count label="Death save failures" value={state.death.failure} max={3} disabled={disabled} onChange={send?value=>void send({kind:"death",success:state.death.success!,failure:value}):undefined}/>{send&&<Button disabled={disabled||state.death.success===0&&state.death.failure===0} onClick={()=>void send({kind:"death",success:0,failure:0})}>Clear death saves</Button>}</>:<><p className="sc-meta">Death saves not fully available.</p>{send&&<div className="sc-c-play-death"><Field label="Successes"><input className="sc-a-input" inputMode="numeric" value={success} placeholder={String(state.death.success??"0–3")} maxLength={1} onChange={e=>setSuccess(e.currentTarget.value)} disabled={disabled}/></Field><Field label="Failures"><input className="sc-a-input" inputMode="numeric" value={failure} placeholder={String(state.death.failure??"0–3")} maxLength={1} onChange={e=>setFailure(e.currentTarget.value)} disabled={disabled}/></Field><Button disabled={!valid||disabled} onClick={()=>void send({kind:"death",success:Number(success),failure:Number(failure)})}>Set saves</Button></div>}</>}
  {state.exhaustion!==null&&state.exhaustion>0&&<p className="sc-meta">D20 tests −{state.exhaustion*2} · Speed −{state.exhaustion*5} ft where known</p>}
 </SheetPanel>;
}
export function HitDice({state,disabled,send}:Props){
 return <SheetPanel title="Hit dice">{state.hitDice.length?state.hitDice.map(d=>send?<ResourceControl key={d.id} label={d.name+" d"+d.die} current={d.current} max={d.max} disabled={disabled} onChange={current=>void send({kind:"hit-die",id:d.id,current})}/>:<div key={d.id} className="sc-c-row"><span>{d.name} d{d.die}</span><strong>{d.current} / {d.max}</strong></div>):<p className="sc-meta">No hit dice available.</p>}</SheetPanel>;
}
const coinNames={pp:"Platinum",gp:"Gold",ep:"Electrum",sp:"Silver",cp:"Copper"};
export function Currency({state,disabled,send}:Props){
 return <SheetPanel title="Currency">{COINS.map(coin=><Count key={coin} label={coinNames[coin]+" ("+coin.toUpperCase()+")"} value={state.currency[coin]} max={1000000} disabled={disabled} onChange={send?value=>void send({kind:"coin",coin,value}):undefined}/>)}</SheetPanel>;
}
function ToggleButton({label,value,disabled,onChange}:{label:string;value:boolean;disabled:boolean;onChange:(value:boolean)=>void}){return <button className="sc-c-toggle-track" type="button" role="switch" aria-label={label} title={label} aria-checked={value} disabled={disabled} onClick={()=>onChange(!value)}><span className="sc-c-toggle-rail" aria-hidden="true"><i/></span></button>;}
function GearSwitch({label,value,disabled,onChange}:{label:string;value:boolean;disabled:boolean;onChange?:((value:boolean)=>void)|undefined}){return <div className="sc-c-entry-toggle"><span>{label}</span>{onChange?<ToggleButton label={label} value={value} disabled={disabled} onChange={onChange}/>:<strong>{value?"Yes":"No"}</strong>}</div>;}
export function EntryPlayControls({entryId,state,disabled,send,canPrepare=true,castingMethod}:Props&{entryId:string;canPrepare?:boolean;castingMethod?:string|undefined}){
 const gear=state.gear.find(g=>g.id===entryId),spell=state.spells.find(s=>s.id===entryId),favorite=state.favorites.includes(entryId);
 const selected=castingMethod==="atwill"?3:spell?.prepared,showPreparation=selected!==undefined;
 const options=["Unprepared","Prepared","Always Prepared","At Will"] as const;
 if(!showPreparation&&gear?.equipped==null&&gear?.attuned==null&&!send)return null;
 return <div className="sc-c-entry-actions sc-c-entry-footer">
  {showPreparation&&<div className="sc-c-preparation-switch" role="group" aria-label="Spell preparation">{options.map((label,i)=><button key={label} type="button" aria-pressed={selected===i} disabled={disabled||!send||!canPrepare||!spell||spell.prepared===2||castingMethod==="atwill"||i>1||selected===i} title={i>1&&selected!==i?"Defined by the spell source":undefined} onClick={()=>{if(send&&spell&&canPrepare&&!disabled&&castingMethod!=="atwill"&&spell.prepared!==2&&(i===0||i===1)&&selected!==i)void send({kind:"preparation",id:entryId,value:i})}}>{label}</button>)}</div>}
  {gear?.equipped!==null&&gear?.equipped!==undefined&&<GearSwitch label="Equipped" value={gear.equipped} disabled={disabled} onChange={send?value=>void send({kind:"gear",id:entryId,field:"equipped",value}):undefined}/>}
  {gear?.attuned!==null&&gear?.attuned!==undefined&&<GearSwitch label="Attuned" value={gear.attuned} disabled={disabled} onChange={send?value=>void send({kind:"gear",id:entryId,field:"attuned",value}):undefined}/>}
  {send&&<button type="button" className="sc-c-favorite-star" aria-label={favorite?"Remove favorite":"Favorite"} title={favorite?"Remove favorite":"Favorite"} aria-pressed={favorite} disabled={disabled} onClick={()=>void send({kind:"favorite",id:entryId,value:!favorite})}><MobileIcon name="star"/></button>}
 </div>;
}
export function PublicNotes({state,disabled,send}:Props){
 const [draft,setDraft]=useState<TextDraft|null>(null);
 return <SheetPanel title="Shared notes">{send?<TextEditor label="Shared notes" value={state.publicNotes} maxLength={8192} disabled={disabled} draft={draft} setDraft={setDraft} onSave={text=>void send({kind:"public-notes",text})}/>:<p className="sc-c-note-copy">{state.publicNotes||"No shared notes."}</p>}<span className="sc-meta sc-c-note-visibility">Shared with the Director</span></SheetPanel>;
}
