import { useRef, useState } from "react";
import { ABILITIES, SKILLS, type Skill } from "../../domain/character/contracts";
import type { LiveAction, SharedSheet } from "../../domain/live/contracts";
import { TextInput, Button, Field, IconButton, Disclosure, ConfirmDialog } from "../../ui";
import { ABILITY_LABELS, SKILL_LABELS } from "../../ui/character/CharacterSheet";
import { IntegerControl, ResourceControl, SheetPanel, StatValue } from "../../ui/character/SheetPrimitives";
import { DetailSections, DetailsBrowser, useSheetDisclosures } from "../../ui/character/SheetDetails";
import {previewSharedRest,type SheetLiveAction} from "../../domain/character/shared-sheet-actions";
import {PlayVitals,HitDice,Currency,PublicNotes,type PlaySend} from "../../ui/character/PlayControls";
import type {LoadDetail} from "../../ui/character/LoadReference";
import {validateDetailPage,type DetailPage} from "../../domain/character/detail-read";
import { InventoryBrowser } from "../../ui/character/InventoryBrowser";
import { HealthAdjustment } from "../../ui/character/HealthAdjustment";
import { formatModifier, resourcePercent } from "../../ui/character/edit-values";

type Section="overview"|"actions"|"resources"|"inventory";
const tabs=[{id:"overview",label:"Overview",icon:"person"},{id:"actions",label:"Actions",icon:"bolt"},{id:"resources",label:"Resources",icon:"heart"},{id:"inventory",label:"Inventory",icon:"bag"}] as const;
const value=(n:number|null)=>n===null?"—":String(n);
export type SendAction=(action:LiveAction)=>Promise<boolean>;
export type SendSheetAction=(action:SheetLiveAction)=>Promise<boolean>;
/** A Player (or owner inspecting a shared slot) receives ONLY the shared sheet allowlist. */
export function SharedCharacterSheet({characterId,sheet,disabled,send,sendSheetAction,loadDetail}:{characterId:string;sheet:SharedSheet;disabled:boolean;send:SendAction;sendSheetAction?:SendSheetAction;loadDetail?:LoadDetail}){
 const [section,setSection]=useState<Section>("overview");
 const disclosures=useSheetDisclosures(),details=sheet.schemaVersion===2?sheet.details:undefined,play=sheet.schemaVersion===2?sheet.play:undefined;
 const pageCache=useRef(new Map<string,DetailPage>());
 const cachedLoad:LoadDetail|undefined=loadDetail?async request=>{if(disabled)throw Error("Connection not confirmed");const key=characterId+"/"+JSON.stringify(request),cached=pageCache.current.get(key);if(cached)return cached;const page=validateDetailPage(await loadDetail(request),request);if(pageCache.current.size>=256)pageCache.current.delete(pageCache.current.keys().next().value!);pageCache.current.set(key,page);return page;}:undefined;
 const extended=sheet.schemaVersion===2?sendSheetAction:undefined,sendPlay:PlaySend|undefined=extended&&play?action=>extended({kind:"play",characterId,action}):undefined;
 const [rest,setRest]=useState<{kind:"short"|"long";base:string;changes:string[]}|null>(null),[restError,setRestError]=useState(""),[restPending,setRestPending]=useState(false);
 const restBase=JSON.stringify({characterId,hp:sheet.hp,resources:sheet.resources,play});
 const restStale=rest!==null&&rest.base!==restBase;
 function openRest(kind:"short"|"long"){setRestError("");try{setRest({kind,base:restBase,changes:previewSharedRest(sheet,kind).changes});}catch(e){setRestError(e instanceof Error?e.message:"Rest unavailable");}}
 async function confirmRest(){if(!extended||!rest||restStale||disabled||restPending)return;setRestPending(true);setRestError("");try{if(await extended({kind:"rest",characterId,rest:rest.kind,confirmed:true}))setRest(null);else setRestError("Rest was not confirmed. Review the current sheet.");}catch(e){setRestError(e instanceof Error?e.message:"Rest failed");}finally{setRestPending(false);}}
 const navigation=useRef<HTMLDivElement>(null);
 function selectSection(next:Section){setSection(next);navigation.current?.scrollIntoView({block:"start",behavior:"instant"});}
 const [condition,setCondition]=useState("");
 const [checks,setChecks]=useState<"saves"|"skills"|null>(null);
 const hp=sheet.hp;
 const remainingSpells=()=>{const entries=details?.entries.filter(e=>e.kind==="spell")??[],matched=new Set<number>();return sheet.spells.filter(s=>{const i=entries.findIndex((e,i)=>!matched.has(i)&&(s.id?e.id===s.id:e.name===s.name&&(e.fields.find(f=>f.label==="Level")?.value===undefined||e.fields.find(f=>f.label==="Level")?.value===String(s.level))));if(i<0)return true;matched.add(i);return false;});};
 const validHp=hp.current!==null&&hp.max!==null&&hp.current>=0&&hp.current<=hp.max;
 const hpAction=(current:number,temp:number)=>void send({kind:"hp",characterId,current,temp});
 const pools=(slotsOnly=false)=>sheet.resources.filter(resource=>!slotsOnly||resource.kind==="slot"||resource.kind==="pact");
 const resources=(slotsOnly=false)=>pools(slotsOnly).length?pools(slotsOnly).map(r=><ResourceControl key={r.id} label={r.name} current={r.current} max={r.max} disabled={disabled} onChange={current=>void send({kind:"resource",characterId,resourceId:r.id,current})}/>):<p className="sc-meta">No resource pools.</p>;
 const entryResources=(itemId:string,activityId?:string)=>sheet.resources.filter(r=>r.itemId===itemId&&r.activityId===activityId).map(r=><ResourceControl key={r.id} label={r.name} current={r.current} max={r.max} disabled={disabled} onChange={current=>void send({kind:"resource",characterId,resourceId:r.id,current})}/>);
 const conditions=<SheetPanel title="Conditions">
  {sheet.conditions.length?<ul className="sc-c-row-list">{sheet.conditions.map((name,i)=><li className="sc-c-row" key={i}><span>{name}</span><IconButton icon="close" label={"Remove condition: "+name} disabled={disabled} onClick={()=>void send({kind:"condition",characterId,name,active:false})}/></li>)}</ul>:<p className="sc-meta">None</p>}
  <div className="sc-d-form"><Field label="Condition name"><TextInput maxLength={256} value={condition} disabled={disabled} onChange={e=>setCondition(e.currentTarget.value)}/></Field><IconButton label="Add condition" icon="plus" disabled={disabled||!condition.trim()||/[<>\x00-\x1f]/.test(condition)} onClick={()=>void send({kind:"condition",characterId,name:condition.trim(),active:true}).then(ok=>{if(ok)setCondition("");})}/></div>

 </SheetPanel>;
 return <div className="sc-d-player sc-c-shell">
  <div className="sc-d-heading"><div className="sc-c-identity"><h1>{sheet.name}</h1><p className="sc-meta">{sheet.level===null?"Level unavailable":"Level "+sheet.level}</p></div></div>
  <div className="sc-c-vitals">
   <section className="sc-c-hp" aria-label="Hit points">
    <div className="sc-c-resource-label"><span>Hit points</span><strong>{value(hp.current)} <span className="sc-c-hp-max">/ {value(hp.max)}</span></strong></div>
    {validHp&&<><div className="sc-c-resource-bar" aria-hidden="true"><span style={{width:resourcePercent(hp.current!,hp.max!)+"%"}}/></div><HealthAdjustment hp={{current:hp.current!,max:hp.max!,temp:hp.temp}} disabled={disabled} onApply={next=>send({kind:"hp",characterId,current:next.current,temp:next.temp})}/><IntegerControl label="HP" value={hp.current!} max={hp.max!} disabled={disabled} onChange={current=>hpAction(current,hp.temp)}/></>}
    {!validHp&&<p className="sc-meta">HP unavailable. Ask the Director.</p>}
    <div className="sc-c-temp"><span>Temp HP</span>{validHp?<IntegerControl label="temporary HP" value={hp.temp} max={1000000} disabled={disabled} onChange={temp=>hpAction(hp.current!,temp)}/>:<strong>{hp.temp}</strong>}</div>
   </section>
   <StatValue label="Armor class" value={sheet.ac} icon="shield"/><StatValue label="Initiative" value={formatModifier(sheet.initiative)} icon="bolt"/><StatValue label="Speed" value={sheet.speed===null?null:sheet.speed+" ft"}/>
  </div>
  <div ref={navigation} className="sc-c-nav-anchor"><nav className="sc-c-sheet-nav" aria-label="Player sheet sections">{tabs.map(tab=><IconButton key={tab.id} label={tab.label} icon={tab.icon} aria-current={tab.id===section?"page":undefined} onClick={()=>selectSection(tab.id)}/>)}</nav></div>
  {section==="overview"?<div className="sc-c-sheet-layout"><div className="sc-c-stack">
   <SheetPanel title="Ability scores"><div className="sc-c-stat-grid">{ABILITIES.map(k=><StatValue key={k} label={ABILITY_LABELS[k]} value={sheet.abilities[k]}/>)}</div></SheetPanel>
   <SheetPanel title="Checks"><Disclosure label="Saving throws" open={checks==="saves"} onToggle={()=>setChecks(v=>v==="saves"?null:"saves")}><ul className="sc-c-row-list">{ABILITIES.map(k=><li className="sc-c-row" key={k}><span>{ABILITY_LABELS[k]}</span><strong>{formatModifier(sheet.saves[k])??"—"}</strong></li>)}</ul></Disclosure>
   <Disclosure label="Skills" open={checks==="skills"} onToggle={()=>setChecks(v=>v==="skills"?null:"skills")}><ul className="sc-c-row-list">{(Object.keys(SKILLS) as Skill[]).map(k=><li className="sc-c-row" key={k}><span>{SKILL_LABELS[k]}</span><strong>{formatModifier(sheet.skills[k])??"—"}</strong></li>)}</ul></Disclosure></SheetPanel>
  </div><div className="sc-c-stack">{sheet.resources.length>0&&<SheetPanel title="Quick resources" action={<IconButton label="All resources" icon="next" onClick={()=>selectSection("resources")}/>}>{sheet.resources.slice(0,3).map(r=><ResourceControl key={r.id} label={r.name} current={r.current} max={r.max} disabled={disabled} onChange={current=>void send({kind:"resource",characterId,resourceId:r.id,current})}/>)}</SheetPanel>}{conditions}{play&&<PlayVitals state={play} disabled={disabled} send={sendPlay}/>} {details&&<SheetPanel title="Character details"><DetailSections sections={details.sections.filter(s=>!play||!["status","currency"].includes(s.id))} state={disclosures} loadDetail={cachedLoad} disabled={disabled}/></SheetPanel>}</div></div>
  :section==="actions"?<div className="sc-c-sheet-layout"><div className="sc-c-stack"><SheetPanel title="Attacks">{sheet.attacks.length?<ul className="sc-c-row-list">{sheet.attacks.map((a,i)=><li className="sc-c-row" key={i}><span>{a.name}</span><strong>{formatModifier(a.bonus)??"—"}</strong></li>)}</ul>:<p className="sc-meta">No attacks supplied.</p>}</SheetPanel>{details?<DetailsBrowser entries={details.entries.filter(e=>e.kind==="spell")} title="Spellbook" prefix="spells" state={disclosures} spells play={play} send={sendPlay} disabled={disabled} extra={e=>entryResources(e.id)} activityExtra={(e,a)=>entryResources(e.id,a.id)} loadDetail={cachedLoad}/>:<SheetPanel title="Spells">{sheet.spells.length?<ul className="sc-c-row-list">{[...sheet.spells].sort((a,b)=>a.level-b.level).map((s,i)=><li className="sc-c-row" key={i}><span>{s.name}</span><span className="sc-meta">{s.level===0?"Cantrip":"Level "+s.level}</span></li>)}</ul>:<p className="sc-meta">No spells supplied.</p>}</SheetPanel>}{details&&remainingSpells().length>0&&<SheetPanel title="Additional spells"><ul className="sc-c-row-list">{remainingSpells().map((s,i)=><li className="sc-c-row" key={i}><span>{s.name}</span><span className="sc-meta">{s.level===0?"Cantrip":"Level "+s.level}</span></li>)}</ul></SheetPanel>}{details&&<DetailsBrowser entries={details.entries.filter(e=>["feature","weapon","class","subclass","species","background"].includes(e.kind))} title="Actions and features" prefix="features" state={disclosures} play={play} send={sendPlay} disabled={disabled} extra={e=>entryResources(e.id)} activityExtra={(e,a)=>entryResources(e.id,a.id)} loadDetail={cachedLoad}/>}</div><SheetPanel title="Spell slots">{resources(true)}</SheetPanel></div>
  :section==="resources"?<div className="sc-c-sheet-layout"><SheetPanel title="Resources">{resources()}</SheetPanel><div className="sc-c-stack">{play&&<HitDice state={play} disabled={disabled} send={sendPlay}/>} {conditions}{extended&&<SheetPanel title="Rest"><div className="sc-actions"><Button icon="rest" disabled={disabled} onClick={()=>openRest("short")}>Short rest</Button><Button icon="rest" disabled={disabled} onClick={()=>openRest("long")}>Long rest</Button></div>{restError&&!rest&&<p role="alert">{restError}</p>}</SheetPanel>}{play&&<PublicNotes state={play} disabled={disabled} send={sendPlay}/>}</div></div>
  :<div className="sc-c-stack"><InventoryBrowser items={sheet.inventory.map((i,n)=>({id:i.id??"legacy-"+n,name:i.name,quantity:i.quantity,mutable:!!i.id,entry:i.id?details?.entries.find(e=>e.id===i.id):undefined}))} state={disclosures} play={play} send={sendPlay} disabled={disabled} onQuantity={extended?(itemId,quantity)=>{void extended({kind:"inventory",characterId,itemId,quantity});}:undefined} extra={id=>entryResources(id)} activityExtra={entryResources} loadDetail={cachedLoad}/>{details&&<DetailsBrowser entries={details.entries.filter(e=>["weapon","equipment","consumable","tool","loot","container","other"].includes(e.kind)&&!sheet.inventory.some(i=>i.id===e.id))} title="Additional item details" prefix="inventory-extra" state={disclosures} play={play} send={sendPlay} disabled={disabled} extra={e=>entryResources(e.id)} activityExtra={(e,a)=>entryResources(e.id,a.id)} loadDetail={cachedLoad}/>} {play&&<Currency state={play} disabled={disabled} send={sendPlay}/>}</div>}
 {rest&&<ConfirmDialog title={rest.kind==="short"?"Confirm short rest":"Confirm long rest"} confirmLabel="Apply rest" pending={restPending||disabled} onCancel={()=>setRest(null)} onConfirm={()=>void confirmRest()}>{rest.changes.length?<ul>{rest.changes.map((c,i)=><li key={i}>{c}</li>)}</ul>:<p>No supported changes.</p>}<p className="sc-meta">Timing and other feature interactions are adjudicated at the table.</p>{restStale&&<p role="status">Sheet changed. Cancel and review the current values before resting.</p>}{restError&&<p role="alert">{restError}</p>}</ConfirmDialog>}
 {details&&(details.omittedEntries>0||details.omittedSections>0||details.omittedDescriptions>0||(details.omittedMetadata??0)>0)&&<p className="sc-meta" role="status">Some reference details are not included in this bounded snapshot. The Director retains the complete source.</p>}
 </div>;
}
