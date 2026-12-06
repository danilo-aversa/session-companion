import { memo, useMemo, useState, type ReactNode } from "react";
import { ABILITIES, SKILLS, CHARACTER_LIMITS, type CharacterAction, type CharacterRecord, type CharacterSession, type DerivedCharacter, type Stat, type Skill, type SessionResource } from "../../domain/character/contracts";
import { Button, IconButton, Field, ChoiceField, Disclosure } from "..";
import { IntegerControl, ResourceControl, SheetNavigation, SheetPanel, StatValue, TextEditor, type TextDraft, type SheetSection } from "./SheetPrimitives";
import {ConditionPicker} from "./ConditionPicker";
import {recoveryLabel,emptyDepletionPool} from "../../domain/character/gameplay-state";
import type {ResourceRecovery} from "../../domain/character/gameplay-profile";
import {ActivityStatLine} from "./ActivityStatLine";
import {activityStatValues} from "../../domain/character/activity-stats";
import {UseControl} from "./UseControl";
import {localUseContext} from "../../domain/character/use-action";
import {MovementPanel} from "./MovementPanel";
import {slotId} from "../../domain/character/slot-profile";
import { activityResourceId } from "../../domain/character/foundry-details";
import {readPrivateDetailPage} from "../../domain/character/detail-read";
import type {LoadDetail} from "./LoadReference";
import { characterDetails,characterViewSource } from "../../domain/character/importer";
import { DetailSections, DetailsBrowser, EntryDetails, useSheetDisclosures } from "./SheetDetails";
import {PlayVitals,HitDice,Currency,PublicNotes,type PlaySend} from "./PlayControls";
import { InventoryBrowser } from "./InventoryBrowser";
import { HealthAdjustment } from "./HealthAdjustment";
import { CharacterDiagnostics } from "./CharacterLibraryPrimitives";
import { formatModifier as signed, parseHpDraft, resourcePercent } from "./edit-values";

export const ABILITY_LABELS={str:"Strength",dex:"Dexterity",con:"Constitution",int:"Intelligence",wis:"Wisdom",cha:"Charisma"} as const;
export const SKILL_LABELS:Record<Skill,string>={acr:"Acrobatics",ani:"Animal Handling",arc:"Arcana",ath:"Athletics",dec:"Deception",his:"History",ins:"Insight",itm:"Intimidation",inv:"Investigation",med:"Medicine",nat:"Nature",prc:"Perception",prf:"Performance",per:"Persuasion",rel:"Religion",slt:"Sleight of Hand",ste:"Stealth",sur:"Survival"};
const statusLabel=(stat:Stat)=>stat.status==="derived"?undefined:stat.status==="missing"?"Missing input":stat.status==="unsupported"?"Unsupported":stat.status==="override"?"Override":"Imported";
const display=(value:number|null,unit="")=>value===null?"—":String(value)+unit;
function Breakdown({stat}:{stat:Stat}){
 return <><p>{stat.reason}</p>{!!stat.terms.length&&<dl className="sc-c-terms">{stat.terms.map((term,i)=><div key={i}><dt>{term.label}</dt><dd>{term.value}</dd></div>)}</dl>}</>;
}
const RuleStat=memo(function RuleStat({label,stat,modifier=false,detail,unit="",icon}:{label:string;stat:Stat;modifier?:boolean;detail?:string;unit?:string;icon?:"shield"|"bolt"|"heart"}){
 return <StatValue label={label} value={modifier?signed(stat.value):stat.value===null?null:display(stat.value,unit)} {...(statusLabel(stat)?{status:statusLabel(stat)!}:{})} {...(detail?{detail}:{})} {...(icon?{icon}:{})}><Breakdown stat={stat}/></StatValue>;
},(a,b)=>a.label===b.label&&a.modifier===b.modifier&&a.detail===b.detail&&a.unit===b.unit&&a.icon===b.icon&&(a.stat===b.stat||JSON.stringify(a.stat)===JSON.stringify(b.stat)));
function StatRow({label,stat,modifier=true,detail}:{label:string;stat:Stat;modifier?:boolean;detail?:string}){
 const [open,setOpen]=useState(false);
 return <li className="sc-c-stat-row">
  <div className="sc-c-row"><div className="sc-c-row-copy"><strong>{label}</strong>{detail&&<span className="sc-meta">{detail}</span>}{statusLabel(stat)&&<span className="sc-c-stat-status">{statusLabel(stat)}</span>}</div><div className="sc-c-stat-row-end"><span className="sc-c-row-value">{modifier?signed(stat.value)??"—":display(stat.value)}</span><IconButton icon="info" label={"Calculation: "+label} aria-expanded={open} onClick={()=>setOpen(v=>!v)}/></div></div>
  {open&&<div className="sc-c-breakdown"><Breakdown stat={stat}/></div>}
 </li>;
}
function More({label,children}:{label:string;children:ReactNode}){const [open,setOpen]=useState(false),[visited,setVisited]=useState(false);return <Disclosure label={label} open={open} onToggle={()=>{setVisited(true);setOpen(v=>!v);}}>{visited?children:null}</Disclosure>;}
export interface CharacterSheetProps {
 record:CharacterRecord;derived:DerivedCharacter;session:CharacterSession|null;
 disabled:boolean;section:SheetSection;onSection:(s:SheetSection)=>void;onAction:(a:CharacterAction)=>void|Promise<boolean>;
 onRest:(rest:"short"|"long")=>void;onOverride:()=>void;
}
function Health({record,derived,session,disabled,onAction}:Pick<CharacterSheetProps,"record"|"derived"|"session"|"disabled"|"onAction">){
 const hp=session?.hp??{...characterViewSource(record).hp,max:derived.hpMax.value};
 const editable=!!session&&!disabled;
 const complete=hp.current!==null&&hp.max!==null&&hp.current<=hp.max;
 const [fix,setFix]=useState(false),[hpPreimage,setHpPreimage]=useState("");
 const staleFix=fix&&hpPreimage!==JSON.stringify(hp);
 const [max,setMax]=useState(String(hp.max??""));
 const [current,setCurrent]=useState(String(hp.current??""));
 const [temp,setTemp]=useState(String(hp.temp));
 const values=parseHpDraft(current,max,temp,CHARACTER_LIMITS.number);
 const valid=values!==null;
 return <section className="sc-c-hp" aria-label="Hit points">
  <div className="sc-c-resource-label"><span>Hit points</span><strong>{display(hp.current)} <span className="sc-c-hp-max">/ {display(hp.max)}</span></strong></div>
  {complete&&<div className="sc-c-resource-bar" aria-hidden="true"><span style={{width:resourcePercent(hp.current!,hp.max!)+"%"}}/></div>}
  {session&&complete?<><HealthAdjustment hp={{current:hp.current!,max:hp.max!,temp:hp.temp}} disabled={!editable} onApply={next=>onAction({kind:"hp",...next})}/><IntegerControl label="HP" value={hp.current!} max={hp.max!} disabled={!editable} onChange={value=>onAction({kind:"hp",current:value,max:hp.max!,temp:hp.temp})}/></>:null}
  <div className="sc-c-temp"><span>Temp HP</span>{session&&complete?<IntegerControl label="temporary HP" value={hp.temp} max={CHARACTER_LIMITS.number} disabled={!editable} onChange={value=>onAction({kind:"hp",current:hp.current!,max:hp.max!,temp:value})}/>:<strong>{hp.temp}</strong>}</div>
  {!complete&&<p className="sc-meta">HP input incomplete. {session?"Set explicit values to enable adjustments.":derived.hpMax.reason}</p>}
  {session&&<Button disabled={disabled} icon="edit" onClick={()=>{setMax(String(hp.max??""));setCurrent(String(hp.current??""));setTemp(String(hp.temp));setHpPreimage(JSON.stringify(hp));setFix(v=>!v);}} aria-expanded={fix}>Set HP and maximum</Button>}
  {session&&fix&&<div className="sc-c-hp-form">{([{label:"Current HP",value:current,set:setCurrent},{label:"Maximum HP",value:max,set:setMax},{label:"Temporary HP",value:temp,set:setTemp}]).map(f=><Field key={f.label} label={f.label}><input className="sc-a-input" inputMode="numeric" value={f.value} disabled={disabled} onChange={e=>f.set(e.currentTarget.value)}/></Field>)}
  {staleFix&&<p role="status" className="sc-meta">Confirmed HP changed. Cancel and reopen the editor before saving.</p>}<div className="sc-actions"><Button variant="primary" disabled={disabled||staleFix||!valid} onClick={()=>{void Promise.resolve(onAction({kind:"hp",...values!})).then(ok=>{if(ok)setFix(false);});}}>Save HP</Button><Button onClick={()=>setFix(false)}>Cancel</Button></div></div>}
 </section>;
}
function Pool({resource:r,session,disabled,onAction,quick=false,recovery,depleted=false}:{resource:SessionResource;session:boolean;disabled:boolean;onAction:(a:CharacterAction)=>void|Promise<boolean>;quick?:boolean;recovery?:ResourceRecovery|undefined;depleted?:boolean}){
 const mutableMax=r.kind!=="slot"&&r.kind!=="pact";
 return <div className="sc-c-pool">
 {session?<ResourceControl label={r.name} current={r.current} max={r.max} editMax={depleted?0:r.max} disabled={disabled} onChange={current=>onAction({kind:"resource",id:r.id,current})} detail={(depleted?"Item depleted":recoveryLabel(r.reset,recovery))+(r.visibility==="private"?" · Private":"")}/>:<div className="sc-c-row"><span>{r.name}{r.visibility==="private"&&<span className="sc-meta"> · Private</span>}</span><strong>{r.current} / {r.max}</strong></div>}
 {session&&mutableMax&&!quick&&<More label={"Maximum: "+r.name}><IntegerControl label={r.name+" maximum"} value={r.max} min={r.current} max={CHARACTER_LIMITS.number} disabled={disabled} onChange={max=>onAction({kind:"resource",id:r.id,current:r.current,max})}/></More>}
 </div>;
}
function Conditions({record,session,disabled,onAction}:Pick<CharacterSheetProps,"record"|"session"|"disabled"|"onAction">){
 const [name,setName]=useState("");const [visibility,setVisibility]=useState<"player"|"private">("player");
 const entries=session?.conditions??record.source.conditions;
 const valid=name.trim().length>0&&name.length<=256&&!/[<>\r\n\t]/.test(name);
 return <SheetPanel title="Conditions">
 {!entries.length?<p className="sc-meta">None</p>:<ul className="sc-c-row-list">{entries.map(condition=><li className="sc-c-row" key={condition.id}><span>{condition.name}{condition.visibility==="private"&&<span className="sc-meta"> · Private</span>}</span>{session&&<IconButton label={"Remove condition: "+condition.name} icon="close" disabled={disabled} onClick={()=>onAction({kind:"condition",condition,active:false})}/>}</li>)}</ul>}
 {session&&<div className="sc-c-condition-add"><ConditionPicker name={name} onChange={setName} disabled={disabled}/><Field label="Condition name"><input className="sc-a-input" value={name} maxLength={256} disabled={disabled} onChange={e=>setName(e.currentTarget.value)}/></Field><ChoiceField label="Visibility" value={visibility} disabled={disabled} options={[{value:"player",label:"Player"},{value:"private",label:"Private"}]} onChange={v=>setVisibility(v==="private"?"private":"player")}/><Button icon="plus" disabled={disabled||!valid} onClick={()=>{void Promise.resolve(onAction({kind:"condition",condition:{id:crypto.randomUUID(),name:name.trim(),visibility},active:true})).then(ok=>{if(ok)setName("");});}}>Add condition</Button></div>}
 <p className="sc-meta">Manual status; effects are not automatically adjudicated.</p>
 </SheetPanel>;
}
export function CharacterSheet({record,derived,session,disabled,section,onSection,onAction,onRest,onOverride}:CharacterSheetProps){
 const c=characterViewSource(record);const pools=session?.resources??[...c.resources,...derived.slots];
 const incompleteSlots=c.slotProfile?.pools.filter(p=>p.max===null||p.current===null)??[];
 const slotReview=incompleteSlots.length>0?<div className="sc-c-stack">{incompleteSlots.map(p=><div className="sc-c-row" key={slotId(p)}><span>{p.kind==="pact"?"Pact slot ":"Spell slot "}{p.level}</span><strong>{p.current??"—"} / {p.max??"—"}</strong></div>)}<p className="sc-meta">Incomplete source pools are not spendable. Correct them in a new revision.</p><Button icon="edit" disabled={disabled} onClick={onOverride}>Review slot values</Button></div>:null;
 const details=useMemo(()=>characterDetails(record),[record]),disclosures=useSheetDisclosures();
 const loadReference:LoadDetail=async request=>readPrivateDetailPage(record,request);
 const play=session?.play??c.play,sendPlay:PlaySend|undefined=session?.play?action=>onAction({kind:"play",action}):undefined;
 const useContext=session?.play?localUseContext(record,session):undefined;
 const useControl=(entryId:string,activityId:string|null=null)=>useContext&&sendPlay?<UseControl entryId={entryId} activityId={activityId} context={useContext} send={sendPlay} disabled={disabled}/>:null;
 const entryPool=(entryId:string)=>{const r=pools.find(r=>r.id==="uses-"+entryId);return <>{useControl(entryId)}{r&&<Pool resource={r} recovery={c.gameplay?.recovery?.find(x=>x.poolId===r.id)} depleted={emptyDepletionPool(r.id,c.gameplay?.depletion??[],id=>session?.inventory[id])} session={!!session} disabled={disabled} onAction={onAction} quick/>}</>;};
 const activityStats=useMemo(()=>activityStatValues(c,session??undefined,derived),[c,session,derived]);
 const activityPool=(itemId:string,activityId:string)=>{const id=activityResourceId(itemId,activityId),r=pools.find(r=>r.id===id);return <><ActivityStatLine stat={activityStats.find(s=>s.entryId===itemId&&s.activityId===activityId)}/>{useControl(itemId,activityId)}{r&&<Pool resource={r} recovery={c.gameplay?.recovery?.find(x=>x.poolId===r.id)} depleted={emptyDepletionPool(r.id,c.gameplay?.depletion??[],id=>session?.inventory[id])} session={!!session} disabled={disabled} onAction={onAction} quick/>}</>;};
 const entryIndex=useMemo(()=>new Map(details?.entries.map(e=>[e.id,e])??[]),[details]);
 const [notesDraft,setNotesDraft]=useState<TextDraft|null>(null);
 const abilities=ABILITIES.map(key=><RuleStat key={key} label={ABILITY_LABELS[key]} stat={derived.abilities[key]} modifier detail={"Score: "+display(c.abilities[key])}/>);
 const training=(value:number|null)=>value===2?"Expertise":value===1?"Proficient":value===0.5?"Half proficiency":undefined;
 const skills=(Object.keys(SKILLS) as Skill[]).map(key=>{const t=c.checks?.skills[key],detail=[training(t?t.training:c.skills[key]),t?.ability&&t.ability!==SKILLS[key]?ABILITY_LABELS[t.ability]:undefined].filter(Boolean).join(" · ");return <StatRow key={key} label={SKILL_LABELS[key]} stat={derived.skills[key]} {...(detail?{detail}:{})}/>;});
 return <div className="sc-c-shell">
 <div className="sc-c-vitals"><Health record={record} derived={derived} session={session} disabled={disabled} onAction={onAction}/>
 <RuleStat label="Armor class" stat={derived.ac} icon="shield"/><RuleStat label="Initiative" stat={derived.initiative} modifier icon="bolt" {...(c.initiativeProfile?{detail:[c.initiativeProfile.ability?ABILITY_LABELS[c.initiativeProfile.ability]:"Ability unavailable",c.initiativeProfile.training===1?"Proficient":undefined,c.initiativeProfile.mode===1?"Advantage":c.initiativeProfile.mode===-1?"Disadvantage":c.initiativeProfile.mode===null?"Roll mode unavailable":undefined,c.initiativeProfile.unresolved&&!c.overrides.initiative?"Review required":undefined].filter(Boolean).join(" · ")}:{})}/>{derived.movement?.unit==="m"&&!c.overrides.speed?<StatValue label="Speed" value={derived.movement.speeds.walk===null?null:derived.movement.speeds.walk+" m"}/>:<RuleStat label="Speed" stat={derived.speed} unit=" ft"/>}</div>
 <div className="sc-c-nav-anchor"><SheetNavigation section={section} onChange={onSection}/></div>
 {section==="overview"?<div className="sc-c-sheet-layout"><div className="sc-c-stack">
  <SheetPanel title="Abilities"><div className="sc-c-stat-grid">{abilities}</div></SheetPanel>
  <SheetPanel title="Checks">{derived.checks&&<More label="Ability checks"><ul className="sc-c-row-list">{ABILITIES.map(k=><StatRow key={k} label={ABILITY_LABELS[k]} stat={derived.checks!.abilities[k]}/>)}</ul></More>}<More label="Skills"><ul className="sc-c-row-list">{skills}</ul></More><More label="Saving throws"><ul className="sc-c-row-list">{ABILITIES.map(key=><StatRow key={key} label={ABILITY_LABELS[key]+" save"} stat={derived.saves[key]} {...(training(c.checks?c.checks.saves[key].training:c.saves[key])?{detail:training(c.checks?c.checks.saves[key].training:c.saves[key])!}:{})}/>)}</ul></More>{derived.checks&&derived.checks.tools.length>0&&<More label="Tool checks"><ul className="sc-c-row-list">{derived.checks.tools.map(t=><StatRow key={t.id} label={"Tool · "+t.id} stat={t.stat} detail={[t.ability?ABILITY_LABELS[t.ability]:"Ability unavailable",training(t.training)].filter(Boolean).join(" · ")}/>)}</ul></More>}{derived.checks&&<RuleStat label="Concentration save" stat={derived.checks.concentration} modifier/>}</SheetPanel>
 </div><div className="sc-c-stack">
 {!!pools.length&&<SheetPanel title="Quick resources" action={<Button onClick={()=>onSection("resources")}>All resources</Button>}>{pools.slice(0,3).map(r=><Pool key={r.id} resource={r} recovery={c.gameplay?.recovery?.find(x=>x.poolId===r.id)} depleted={emptyDepletionPool(r.id,c.gameplay?.depletion??[],id=>session?.inventory[id])} session={!!session} disabled={disabled} onAction={onAction} quick/>)}</SheetPanel>}
 <Conditions record={record} session={session} disabled={disabled} onAction={onAction}/>
 {play&&<PlayVitals state={play} disabled={disabled} send={sendPlay}/>}
 {derived.movement&&<MovementPanel movement={derived.movement} disabled={disabled} onReview={onOverride} walkingOverride={c.overrides.speed?.value??null}/>}
 {details&&<SheetPanel title="Character details"><DetailSections sections={details.sections.filter(s=>!["biography","appearance","trait","ideal","bond","flaw","public-biography",...(play?["status","currency"]:[])].includes(s.id))} state={disclosures} loadDetail={loadReference} disabled={disabled}/></SheetPanel>}
 <SheetPanel title="Passive scores (neutral)"><div className="sc-c-stat-grid">{(["prc","ins","inv"] as const).map(k=><StatValue key={k} label={SKILL_LABELS[k]} value={derived.checks?derived.checks.passive[k].value:derived.skills[k].value===null?null:10+derived.skills[k].value}/>)}</div><p className="sc-meta">Before situational advantage or disadvantage.</p></SheetPanel>
 {play&&details&&play.favorites.length>0&&<SheetPanel title="Favorites">{details.entries.filter(e=>play.favorites.includes(e.id)).map(e=><EntryDetails key={e.id} entry={e} state={disclosures} loadDetail={loadReference} prefix="favorite" play={play} send={sendPlay} disabled={disabled} extra={entryPool(e.id)} activityExtra={a=>activityPool(e.id,a.id)}/>)}</SheetPanel>}
 <SheetPanel title="Progression"><div className="sc-c-stat-grid"><RuleStat label="Level" stat={derived.level}/><RuleStat label="Proficiency" stat={derived.proficiency} modifier/><RuleStat label="Next XP" stat={derived.nextXp} detail={"XP: "+display(c.xp)}/></div></SheetPanel>
 <SheetPanel title="Rules and corrections"><Button icon="edit" onClick={onOverride} disabled={disabled}>Stat overrides</Button>{derived.diagnostics.length>0&&<CharacterDiagnostics diagnostics={derived.diagnostics}/>}<More label="Import diagnostics"><CharacterDiagnostics diagnostics={record.diagnostics}/></More></SheetPanel>
 </div></div>:section==="actions"?<div className="sc-c-sheet-layout"><div className="sc-c-stack">
 <SheetPanel title="Attacks">{derived.attacks.length?<ul className="sc-c-row-list">{derived.attacks.map(a=><StatRow key={a.id} label={a.name} stat={a.bonus}/>)}</ul>:<p className="sc-meta">No attacks supplied.</p>}</SheetPanel>
 {details?<DetailsBrowser entries={details.entries.filter(e=>e.kind==="spell")} title="Spellbook" prefix="spells" state={disclosures} loadDetail={loadReference} spells play={play} send={sendPlay} disabled={disabled} activityExtra={(e,a)=>activityPool(e.id,a.id)} extra={e=>entryPool(e.id)}/>:<SheetPanel title="Spells">{c.spells.length?<ul className="sc-c-row-list">{[...c.spells].sort((a,b)=>a.level-b.level||a.name.localeCompare(b.name)).map(spell=><li className="sc-c-row" key={spell.id}><div className="sc-c-row-copy"><strong>{spell.name}</strong><span className="sc-meta">{spell.classId?c.classes.find(cl=>cl.id===spell.classId)?.name??"Unknown class":"No class"}{spell.visibility==="private"?" · Private":""}</span></div><span className="sc-c-row-value">{spell.level===0?"Cantrip":"Level "+spell.level}</span></li>)}</ul>:<p className="sc-meta">No spells supplied.</p>}</SheetPanel>}
 {details&&<DetailsBrowser entries={details.entries.filter(e=>["feature","weapon","class","subclass","species","background"].includes(e.kind))} title="Actions and features" prefix="features" state={disclosures} loadDetail={loadReference} play={play} send={sendPlay} disabled={disabled} activityExtra={(e,a)=>activityPool(e.id,a.id)} extra={e=>entryPool(e.id)}/>}
 </div><div className="sc-c-stack"><SheetPanel title="Spellcasting">{derived.spellcasting.length?derived.spellcasting.map(s=><div key={s.classId} className="sc-c-stack"><h3>{c.classes.find(cl=>cl.id===s.classId)?.name??s.classId}</h3><div className="sc-c-stat-grid"><RuleStat label="Spell attack" stat={s.attack} modifier/><RuleStat label="Save DC" stat={s.dc}/></div></div>):<p className="sc-meta">No supported casting class.</p>}</SheetPanel>
 <SheetPanel title="Spell slots">{pools.filter(r=>r.kind==="slot"||r.kind==="pact").map(r=><Pool key={r.id} resource={r} recovery={c.gameplay?.recovery?.find(x=>x.poolId===r.id)} depleted={emptyDepletionPool(r.id,c.gameplay?.depletion??[],id=>session?.inventory[id])} session={!!session} disabled={disabled} onAction={onAction}/>)}{!pools.some(r=>r.kind==="slot"||r.kind==="pact")&&!slotReview&&<p className="sc-meta">No supported slot pools.</p>}{slotReview}</SheetPanel></div></div>
 :section==="resources"?<div className="sc-c-sheet-layout"><div className="sc-c-stack">
 <SheetPanel title="Resources">{pools.length?pools.map(r=><Pool key={r.id} resource={r} recovery={c.gameplay?.recovery?.find(x=>x.poolId===r.id)} depleted={emptyDepletionPool(r.id,c.gameplay?.depletion??[],id=>session?.inventory[id])} session={!!session} disabled={disabled} onAction={onAction}/>):!slotReview&&<p className="sc-meta">No resource pools.</p>}{slotReview}</SheetPanel>{play&&<HitDice state={play} disabled={disabled} send={sendPlay}/>}
 </div><div className="sc-c-stack"><SheetPanel title="Rest">{session?<div className="sc-actions"><Button icon="rest" disabled={disabled} onClick={()=>onRest("short")}>Short rest</Button><Button icon="rest" disabled={disabled} onClick={()=>onRest("long")}>Long rest</Button></div>:<p className="sc-meta">Open a session copy to manage resources and rests.</p>}</SheetPanel><Conditions record={record} session={session} disabled={disabled} onAction={onAction}/></div></div>
 :section==="inventory"?<div className="sc-c-sheet-layout"><InventoryBrowser items={c.items.map(i=>({id:i.id,name:i.name,quantity:session?.inventory[i.id]??i.quantity,entry:entryIndex.get(i.id),weightLb:i.weightLb,private:i.visibility==="private"}))} state={disclosures} loadDetail={loadReference} play={play} send={sendPlay} disabled={disabled} onQuantity={session?(id,quantity)=>{void onAction({kind:"inventory",id,quantity});}:undefined} extra={entryPool} activityExtra={activityPool}/><div className="sc-c-stack">{play&&<Currency state={play} disabled={disabled} send={sendPlay}/>}<SheetPanel title="Carrying">{c.gameplay&&play&&<p className="sc-meta">Attuned items: {play.gear.filter(g=>g.attuned===true&&(session?.inventory[g.id]??c.items.find(i=>i.id===g.id)?.quantity??0)>0).length} / {c.gameplay.attunementMax??"—"}</p>}<div className="sc-c-stat-grid"><RuleStat label="Weight" stat={derived.weightLb} unit=" lb"/><RuleStat label="Capacity" stat={derived.capacityLb} unit=" lb"/></div></SheetPanel></div></div>
 :<div className="sc-c-stack">{play&&<PublicNotes state={play} disabled={disabled} send={sendPlay}/>} {details&&<SheetPanel title="Biography"><DetailSections sections={details.sections.filter(s=>["biography","appearance","trait","ideal","bond","flaw","public-biography"].includes(s.id))} state={disclosures} loadDetail={loadReference} disabled={disabled}/></SheetPanel>}<SheetPanel title="Private notes">{session?<TextEditor label="Notes" value={session.notes} maxLength={CHARACTER_LIMITS.text} disabled={disabled} draft={notesDraft} setDraft={setNotesDraft} onSave={text=>onAction({kind:"notes",text})}/>:<p className="sc-c-note-copy">{c.notes||"No notes."}</p>}</SheetPanel></div>}
 </div>;
}
