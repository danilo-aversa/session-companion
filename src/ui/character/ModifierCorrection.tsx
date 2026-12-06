import {useState} from "react";
import type {CharacterRecord,CharacterSource} from "../../domain/character/contracts";
import {ABILITIES,SKILLS} from "../../domain/character/contracts";
import {modifierTargets,validateReviewedModifiers,type ReviewedModifier,type ModifierPredicate} from "../../domain/character/reviewed-modifiers";
import {numericFormula} from "../../domain/character/numeric-formula";
import {sourceNumericReferences} from "../../domain/character/formula-pools";
import {effectReview} from "../../domain/character/effect-review";
import {validId} from "../../domain/adventure/contracts";
import {Button,Field,ChoiceField,IconButton,TextInput} from "../";
import {SheetPanel} from "./SheetPrimitives";
import {ABILITY_LABELS,SKILL_LABELS} from "./CharacterSheet";
const labelFor=(c:CharacterSource,key:string)=>{
 const [kind,id]=key.split(":");const ability=ABILITIES.find(a=>a===id);
 if(ability)return ABILITY_LABELS[ability]+" "+(kind==="ability"?"modifier":kind==="save"?"save":"check");
 if(kind==="skill"||kind==="passive"){const k=Object.keys(SKILLS).find(k=>k===id) as keyof typeof SKILLS|undefined;return (kind==="passive"?"Passive ":"")+(k?SKILL_LABELS[k]:id);}
 if(kind==="attack")return "Attack · "+(c.attacks.find(a=>a.id===id)?.name??id);
 if(kind==="spellAttack"||kind==="spellDC")return (kind==="spellAttack"?"Spell attack · ":"Spell DC · ")+(c.classes.find(a=>a.id===id)?.name??id);
 if(kind==="tool")return "Tool · "+id;if(kind==="movement")return "Movement · "+id;
 return ({ac:"Armor class",initiative:"Initiative",proficiency:"Proficiency",capacityLb:"Carrying capacity (lb)",speed:"Speed (ft)",concentration:"Concentration save"} as Record<string,string>)[key]??key;
};
export function ModifierCorrection({record,source,disabled,onSave,onCancel}:{record:CharacterRecord;source:CharacterSource;disabled:boolean;onSave:(source:CharacterSource)=>void;onCancel:()=>void}){
 const targets=modifierTargets(source).map(value=>({value,label:labelFor(source,value)})),refs=sourceNumericReferences(source);
 const gear=source.play?.gear??[],gearOptions=gear.flatMap(g=>{const name=source.items.find(i=>i.id===g.id)?.name??g.id;return (["equipped","attuned"] as const).flatMap(field=>g[field]!==null?[{value:g.id+":"+field,label:name+" · "+field}]:[]);});
 const [rules,setRules]=useState<ReviewedModifier[]>(()=>structuredClone(source.reviewedModifiers?.rules??[])),[revision,setRevision]=useState(""),[error,setError]=useState("");
 const [showEffects,setShowEffects]=useState(false);
 const effects=showEffects?effectReview(record,source):[];
 const validRevision=validId(revision)&&revision!==source.revision;
 const patch=(key:string,update:Partial<ReviewedModifier>)=>setRules(old=>old.map(r=>r.id===key?{...r,...update}:r));
 const changePredicate=(rule:string,index:number,predicate:ModifierPredicate)=>setRules(old=>old.map(r=>r.id===rule?{...r,when:r.when.map((p,i)=>i===index?predicate:p)}:r));
 const removePredicate=(rule:string,index:number)=>setRules(old=>old.map(r=>r.id===rule?{...r,when:r.when.filter((_,i)=>i!==index)}:r));
 function initialPredicate(kind:string):ModifierPredicate{
  if(kind==="concentration")return {kind,active:true};
  if(kind==="exhaustion")return {kind,minimum:1};
  if(kind==="gear"){const [id,field]=gearOptions[0]!.value.split(":");return {kind,id:id!,field:field==="attuned"?"attuned":"equipped",active:true};}
  return {kind:"condition",name:"",active:true};
 }
 function save(){try{const reviewedModifiers=validateReviewedModifiers({version:1,rules},source);setError("");onSave({...source,revision,reviewedModifiers});}catch(e){setError(e instanceof Error?e.message:"Invalid reviewed modifier");}}
 return <SheetPanel title="Reviewed modifiers" action={<IconButton label="Close modifier correction" icon="close" disabled={disabled} onClick={onCancel}/>}>
  <p className="sc-meta">Define additive effects after checking their source. All predicates in a rule must be true. Unknown play state stays unresolved. Existing final stat overrides take precedence. These rules are saved as a new immutable archive revision, not applied to an existing play copy.</p>
  <p className="sc-meta">Supported formulas: whole numbers, + − × ÷, parentheses, min/max/floor/ceil/round, @prof, @details.level, @abilities.str.mod or .value (all six abilities). References use stored base scores and level; no dice or arbitrary formulas are executed.</p>
  {record.origin==="foundry"&&<><Button disabled={disabled} onClick={()=>setShowEffects(v=>!v)}>{showEffects?"Hide original effects":"Inspect original effects"}</Button>{showEffects&&<div className="sc-c-stack"><p className="sc-meta">Private source references. Some effects are already represented by the baseline; never enable a draft before checking for duplicate bonuses, activation conditions and suppression. Unsupported changes remain reference-only.</p>{effects.length===0&&<p>No effect changes available.</p>}{effects.map(e=><div className="sc-c-diagnostic" key={e.id}><strong>{e.label}</strong><p>{e.key} · {e.mode} · {e.formula}</p><p className="sc-meta">{e.disabled?"Disabled in source. ":""}{e.context}. {e.amount===null?"Unresolved numeric value.":"Numeric reference: "+e.amount}</p>{e.target&&<Button disabled={disabled||rules.length>=128} onClick={()=>setRules(old=>[...old,{id:crypto.randomUUID(),label:e.label,target:e.target!,formula:e.formula,enabled:false,when:[]}])}>Copy as disabled draft</Button>}</div>)}</div>}</>}
  {rules.map(r=>{const amount=numericFormula(r.formula,refs);return <div className="sc-c-diagnostic" key={r.id}>
   <div className="sc-c-row"><strong>{r.label||"New modifier"}</strong><IconButton icon="close" label={"Remove "+(r.label||"modifier")} disabled={disabled} onClick={()=>setRules(old=>old.filter(x=>x.id!==r.id))}/></div>
   <Field label="Effect name"><TextInput value={r.label} placeholder="Reviewed effect" maxLength={256} disabled={disabled} onChange={e=>patch(r.id,{label:e.currentTarget.value})}/></Field>
   <ChoiceField label="Statistic" value={r.target} options={targets} disabled={disabled} onChange={target=>patch(r.id,{target})}/>
   <Field label="Additive formula"><TextInput value={r.formula} placeholder="e.g. @abilities.cha.mod + 1" maxLength={256} disabled={disabled} onChange={e=>patch(r.id,{formula:e.currentTarget.value})}/></Field>
   <p className="sc-meta">{amount===null?"Unresolved or unsupported formula":"Reviewed amount: "+(amount>=0?"+":"")+amount}</p>
   <label className="sc-c-check"><input type="checkbox" checked={r.enabled} disabled={disabled} onChange={e=>patch(r.id,{enabled:e.currentTarget.checked})}/> Enable rule</label>
   {source.overrides[r.target]&&<p className="sc-meta">A final override currently masks this rule.</p>}
   {r.when.map((predicate,index)=><div className="sc-c-stack" key={index}><div className="sc-c-row"><strong>Requirement {index+1}</strong><IconButton icon="close" label={"Remove requirement "+(index+1)} disabled={disabled} onClick={()=>removePredicate(r.id,index)}/></div>
    <ChoiceField label="Requirement type" value={predicate.kind} options={[{value:"condition",label:"Condition" },...(gearOptions.length?[{value:"gear",label:"Equipment / attunement"}]:[]),...(source.play?[{value:"concentration",label:"Concentration"},{value:"exhaustion",label:"Exhaustion"}]:[])]} disabled={disabled} onChange={kind=>changePredicate(r.id,index,initialPredicate(kind))}/>
    {predicate.kind==="condition"&&<Field label="Exact condition name"><TextInput value={predicate.name} placeholder="e.g. Blessed" maxLength={256} disabled={disabled} onChange={e=>changePredicate(r.id,index,{...predicate,name:e.currentTarget.value})}/></Field>}
    {predicate.kind==="gear"&&<ChoiceField label="Equipment state" value={predicate.id+":"+predicate.field} options={gearOptions} disabled={disabled} onChange={value=>{const [id,field]=value.split(":");changePredicate(r.id,index,{...predicate,id:id!,field:field==="attuned"?"attuned":"equipped"});}}/>}
    {predicate.kind==="exhaustion"?<ChoiceField label="Minimum exhaustion level" value={String(predicate.minimum)} options={Array.from({length:6},(_,i)=>({value:String(i+1),label:String(i+1)}))} disabled={disabled} onChange={value=>changePredicate(r.id,index,{...predicate,minimum:Number(value)})}/>:<ChoiceField label="Required state" value={predicate.active?"active":"inactive"} options={[{value:"active",label:"Active"},{value:"inactive",label:"Inactive"}]} disabled={disabled} onChange={value=>changePredicate(r.id,index,{...predicate,active:value==="active"})}/>}
   </div>)}
   <Button disabled={disabled||r.when.length>=4} onClick={()=>patch(r.id,{when:[...r.when,initialPredicate("condition")]})}>Add requirement</Button>
  </div>;})}
  <Button icon="plus" disabled={disabled||rules.length>=128} onClick={()=>setRules(old=>[...old,{id:crypto.randomUUID(),label:"",target:targets[0]!.value,formula:"",enabled:true,when:[]}])}>Add modifier</Button>
  <Field label="New revision ID"><TextInput value={revision} placeholder="e.g. r2-effects" maxLength={128} disabled={disabled} onChange={e=>setRevision(e.currentTarget.value)} aria-invalid={!!revision&&!validRevision}/></Field>
  {error&&<p role="alert">{error}</p>}
  <div className="sc-actions"><Button icon="check" variant="primary" disabled={disabled||!validRevision||source.schemaVersion!==2} onClick={save}>Import reviewed revision</Button><Button disabled={disabled} onClick={onCancel}>Cancel</Button></div>
 </SheetPanel>;
}
