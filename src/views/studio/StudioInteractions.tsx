import {useState,useRef} from "react";
import type {Adventure} from "../../domain/adventure/contracts";
import type {DraftEdit} from "../../domain/studio/contracts";
import {TOOL_LIMITS,UTILITY_KINDS,type ContextRef,type Effect,type Interaction,type InteractionDocument,type Predicate,type ToolAction,type ToolConfig,type ToolContext,type Value,type Variable} from "../../domain/session-tools/contracts";
import {initialToolSession,transition,validateCommand,type Undo} from "../../domain/session-tools/engine";
import {Button,ChoiceField,ConfirmDialog,Status} from "../../ui";
import {SourceArea,StudioInteger,StudioPanel,StudioText,StudioToggle} from "../../ui/studio/StudioPrimitives";
import {jsonSource,replaceJson} from "./source-tools";
import {editableManifest} from "./StudioStructure";
import {InteractionPanel} from "../session-tools/SessionTools";
import {utilityLabels} from "../session-tools/ToolPanels";
const path="interactions/session.json";
const opts=(values:readonly string[])=>values.map(value=>({value,label:value}));
function variableSeed(kind:Variable["kind"],id:string,label:string):Variable{
 return kind==="boolean"?{kind,id,label,initial:false}:kind==="integer"?{kind,id,label,min:0,max:6,initial:0}:{kind,id,label,values:["closed","open"],initial:"closed"};
}
function toolSeed(kind:ToolConfig["kind"],id:string,label:string):ToolConfig{
 return kind==="clock"?{kind,id,label,segments:6}:kind==="timer"?{kind,id,label,durationMs:60000}:{kind,id,label};
}
function ValueField({variable,value,disabled,onChange}:{variable:Variable;value:Value;disabled:boolean;onChange:(value:Value)=>void}){
 if(variable.kind==="boolean")return <StudioToggle label="Value" value={value===true} disabled={disabled} onChange={onChange}/>;
 if(variable.kind==="integer")return <StudioInteger label="Value" value={typeof value==="number"?value:variable.initial} disabled={disabled} onChange={onChange}/>;
 return <ChoiceField label="Value" value={String(value)} options={opts(variable.values)} disabled={disabled} onChange={onChange}/>;
}
function contextChoices(a:Adventure|null){
 if(!a)return [];
 return [...a.chapters.flatMap(c=>c.sections.map(s=>({ref:{kind:"section",position:{chapterId:c.id,sectionId:s.id}} as ContextRef,label:c.title+" / "+s.title}))),...a.entities.map(e=>({ref:{kind:"entity",ref:{type:e.type,id:e.id}} as ContextRef,label:e.type+" · "+e.title})),...(a.maps??[]).flatMap(m=>m.floors.flatMap(f=>[...f.regions.map(r=>({ref:{kind:"region",ref:{mapId:m.id,floorId:f.id,regionId:r.id}} as ContextRef,label:m.title+" / "+f.label+" / "+r.label})),...f.elements.map(e=>({ref:{kind:"element",mapId:m.id,floorId:f.id,elementId:e.id} as ContextRef,label:m.title+" / "+f.label+" / "+e.label}))]))];
}
function structured(files:ReadonlyMap<string,Uint8Array>){
 const doc=jsonSource<InteractionDocument>(files.get(path));
 if(!doc||doc.schemaVersion!==1||!Array.isArray(doc.variables)||!Array.isArray(doc.actions)||!Array.isArray(doc.utilities))return null;
 const obj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
 if(!doc.variables.every(v=>obj(v)&&typeof v.id==="string"&&typeof v.label==="string"&&(v.kind==="boolean"&&typeof v.initial==="boolean"||v.kind==="integer"&&typeof v.min==="number"&&typeof v.max==="number"&&typeof v.initial==="number"||v.kind==="enum"&&Array.isArray(v.values)&&v.values.every(x=>typeof x==="string")&&typeof v.initial==="string")))return null;
 if(!doc.actions.every(a=>obj(a)&&typeof a.id==="string"&&typeof a.label==="string"&&Array.isArray(a.effects)&&a.effects.every(e=>obj(e)&&typeof e.op==="string"&&["set","increment","request-disclosure"].includes(e.op))))return null;
 if(!doc.utilities.every(c=>obj(c)&&typeof c.id==="string"&&typeof c.label==="string"&&UTILITY_KINDS.includes(c.kind as ToolConfig["kind"])&&(c.kind!=="clock"||typeof c.segments==="number")&&(c.kind!=="timer"||typeof c.durationMs==="number")))return null;
 return doc;
}
function PredicateField({value,variables,disabled,onChange}:{value:Predicate;variables:Variable[];disabled:boolean;onChange:(value:Predicate)=>void}){
 const variable=value&&typeof value==="object"&&"variableId" in value?variables.find(v=>v.id===value.variableId):undefined;
 if(!value||typeof value!=="object"||value.op==="all"||value.op==="any"||value.op==="not"||!variable||!("value" in value))return <div className="sc-e-stack"><p className="sc-meta">Compound predicates use the canonical source editor. The engine validates all/any/not and depth.</p><pre className="sc-e-guide">{JSON.stringify(value,null,2)}</pre></div>;
 return <div className="sc-e-stack"><ChoiceField label="Condition variable" value={variable.id} options={variables.map(v=>({value:v.id,label:v.label}))} disabled={disabled} onChange={id=>{const v=variables.find(v=>v.id===id);if(v)onChange({op:"eq",variableId:v.id,value:v.initial});}}/><ChoiceField label="Predicate operator" value={value.op} options={opts(variable.kind==="integer"?["eq","lt","lte","gt","gte"]:["eq"])} disabled={disabled} onChange={op=>{if(op==="eq")onChange({op,variableId:variable.id,value:value.value});else if(variable.kind==="integer")onChange({op:op as "lt"|"lte"|"gt"|"gte",variableId:variable.id,value:typeof value.value==="number"?value.value:variable.initial});}}/><ValueField variable={variable} value={value.value} disabled={disabled} onChange={v=>{if(value.op==="eq")onChange({...value,value:v});else if(typeof v==="number")onChange({...value,value:v});}}/><Button disabled={disabled} onClick={()=>onChange({op:"not",condition:value})}>Wrap with NOT</Button><Button disabled={disabled} onClick={()=>onChange({op:"all",conditions:[value,{op:"eq",variableId:variable.id,value:variable.initial}]})}>Add AND condition</Button><Button disabled={disabled} onClick={()=>onChange({op:"any",conditions:[value,{op:"eq",variableId:variable.id,value:variable.initial}]})}>Add OR condition</Button></div>;
}
function IsolatedPreview({adventure,digest}:{adventure:Adventure;digest:string}){
 const context:ToolContext={adventure,sourceDigest:digest,sessionId:"studio-preview"};
 const [run,setRun]=useState(()=>({state:initialToolSession(context),undo:null as Undo|null})),[error,setError]=useState<string|null>(null);
 async function send(action:ToolAction){
  setError(null);
  try{const command=validateCommand({schemaVersion:1,requestId:crypto.randomUUID(),expectedVersion:run.state.version,action},adventure);const result=transition(context,run.state,command,run.undo,Date.now());if(result.kind==="condition-failed"){setError(result.reasons.join("; "));return false;}setRun({state:result.state,undo:result.undo});return true;}catch(e){setError(e instanceof Error?e.message:"Transition rejected");return false;}
 }
 return <div className="sc-e-stack"><Status>Isolated engine preview. No saved session, map reveal, publication or Library write.</Status>{error&&<Status tone="error">{error}</Status>}<Button onClick={()=>{setRun({state:initialToolSession(context),undo:null});setError(null);}}>Reset preview state</Button><InteractionPanel adventure={adventure} state={run.state} disabled={false} send={send}/></div>;
}
export function StudioInteractions({files,validated,digest,stage,onOpen,disabled}:{files:ReadonlyMap<string,Uint8Array>;validated:Adventure|null;digest:string|null;stage:(edits:readonly DraftEdit[])=>void;onOpen:()=>void;disabled:boolean}){
 const doc=structured(files),manifest=editableManifest(files);
 const [variableId,setVariable]=useState(""),[actionId,setAction]=useState(""),[toolId,setTool]=useState(""),[remove,setRemove]=useState<{kind:"variables"|"actions"|"utilities";id:string}|null>(null);
 const lastValidated=useRef<Adventure|null>(validated);if(validated)lastValidated.current=validated;
 const contextSource=validated??lastValidated.current,choices=contextChoices(contextSource);
 if(!manifest||manifest.schemaVersion!==3)return <StudioPanel title="Native interactions"><Status>This draft is not v3. Create an interactive template or import a native v3 source.</Status></StudioPanel>;
 if(!doc)return <StudioPanel title="Native interactions"><Status tone="error">Interaction properties unavailable. Correct the canonical source with the source editor.</Status><Button onClick={onOpen}>Open interaction source</Button></StudioPanel>;
 const d=doc,commit=(next:InteractionDocument)=>stage([replaceJson(path,next)]);
 const variable=d.variables.find(v=>v.id===variableId)??d.variables[0],action=d.actions.find(a=>a.id===actionId)??d.actions[0],utility=d.utilities.find(c=>c.id===toolId)??d.utilities[0];
 const changeVar=(next:Variable)=>commit({...d,variables:d.variables.map(v=>v.id===variable?.id?next:v)});
 const changeAction=(next:Interaction)=>commit({...d,actions:d.actions.map(a=>a.id===action?.id?next:a)});
 const changeUtility=(next:ToolConfig)=>commit({...d,utilities:d.utilities.map(c=>c.id===utility?.id?next:c)});
 const handouts=contextSource?.entities.filter(e=>e.type==="handout"&&e.visibility==="public")??[];
 function effectSeed(op:Effect["op"]):Effect|null{
  const v=op==="increment"?d.variables.find(v=>v.kind==="integer"):d.variables[0];
  return op==="request-disclosure"?handouts[0]?{op,handoutId:handouts[0].id}:null:v?op==="increment"?{op,variableId:v.id,delta:1}:{op,variableId:v.id,value:v.initial}:null;
 }
 return <div className="sc-e-stack"><StudioPanel title="Interaction source" action={<Button onClick={onOpen}>Open interaction source</Button>}><p>Typed variables, explicit DM actions and initial utility configurations. The source remains declarative; actual package validation determines acceptance.</p></StudioPanel>
 <StudioPanel title="Variables" action={<Button disabled={disabled||d.variables.length>=TOOL_LIMITS.variables} onClick={()=>{const v=variableSeed("boolean",crypto.randomUUID(),"New variable");commit({...d,variables:[...d.variables,v]});setVariable(v.id);}}>Add variable</Button>}>
 {variable&&<><ChoiceField label="Variable" value={variable.id} options={d.variables.map(v=>({value:v.id,label:v.label}))} disabled={disabled} onChange={setVariable}/><p className="sc-meta">Stable ID: {variable.id}</p><StudioText label="Variable label" value={variable.label} disabled={disabled} onChange={label=>changeVar({...variable,label})}/><ChoiceField label="Variable type" value={variable.kind} options={opts(["boolean","integer","enum"])} disabled={disabled} onChange={kind=>changeVar(variableSeed(kind as Variable["kind"],variable.id,variable.label))}/>
 {variable.kind==="integer"&&<div className="sc-e-fields"><StudioInteger label="Minimum" value={variable.min} disabled={disabled} onChange={min=>changeVar({...variable,min})}/><StudioInteger label="Maximum" value={variable.max} disabled={disabled} onChange={max=>changeVar({...variable,max})}/></div>}
 {variable.kind==="enum"&&<SourceArea label="Enum values (one stable ID per line)" rows={4} value={variable.values.join("\n")} disabled={disabled} onChange={e=>changeVar({...variable,values:e.currentTarget.value.split("\n")})}/>}
 <p className="sc-meta">Initial value</p><ValueField variable={variable} value={variable.initial} disabled={disabled} onChange={initial=>{if(variable.kind==="boolean"&&typeof initial==="boolean")changeVar({...variable,initial});else if(variable.kind==="integer"&&typeof initial==="number")changeVar({...variable,initial});else if(variable.kind==="enum"&&typeof initial==="string")changeVar({...variable,initial});}}/><Button disabled={disabled} onClick={()=>setRemove({kind:"variables",id:variable.id})}>Remove variable</Button></>}
 </StudioPanel>
 <StudioPanel title="Actions and effects" action={<Button disabled={disabled||d.actions.length>=TOOL_LIMITS.actions||!d.variables.length} onClick={()=>{const v=d.variables[0]!;const a:Interaction={id:crypto.randomUUID(),label:"New action",effects:[{op:"set",variableId:v.id,value:v.initial}]};commit({...d,actions:[...d.actions,a]});setAction(a.id);}}>Add action</Button>}>
 {action&&<><ChoiceField label="Action" value={action.id} options={d.actions.map(a=>({value:a.id,label:a.label}))} disabled={disabled} onChange={setAction}/><StudioText label="Action label" value={action.label} disabled={disabled} onChange={label=>changeAction({...action,label})}/><p className="sc-meta">Stable ID: {action.id}</p>
 <ChoiceField label="Action context" value={action.context?JSON.stringify(action.context):""} options={[{value:"",label:"Any context"},...(action.context&&!choices.some(c=>JSON.stringify(c.ref)===JSON.stringify(action.context))?[{value:JSON.stringify(action.context),label:"Existing context (validate reference)"}]:[]),...choices.map(c=>({value:JSON.stringify(c.ref),label:c.label}))]} disabled={disabled} onChange={v=>{const next={...action};delete next.context;const found=choices.find(c=>JSON.stringify(c.ref)===v);if(found)next.context=found.ref;changeAction(next);}}/>
 {!validated&&<p className="sc-meta">Reference choices use the last validated draft, if available. Validate after edits.</p>}
 {action.condition?<><PredicateField key={action.id+":"+action.condition.op} value={action.condition} variables={d.variables} disabled={disabled} onChange={condition=>changeAction({...action,condition})}/><Button disabled={disabled} onClick={()=>{const next={...action};delete next.condition;changeAction(next);}}>Remove condition</Button></>:<Button disabled={disabled||!d.variables.length} onClick={()=>{const v=d.variables[0]!;changeAction({...action,condition:{op:"eq",variableId:v.id,value:v.initial}});}}>Add condition</Button>}
 <h3>Ordered effects</h3>{action.effects.map((effect,index)=>{const change=(next:Effect)=>changeAction({...action,effects:action.effects.map((e,i)=>i===index?next:e)});const v="variableId" in effect?d.variables.find(v=>v.id===effect.variableId):undefined;return <div className="sc-e-stack" key={index}><ChoiceField label={"Effect "+(index+1)} value={effect.op} options={opts(["set","increment","request-disclosure"].filter(op=>!!effectSeed(op as Effect["op"])||op===effect.op))} disabled={disabled} onChange={op=>{const next=effectSeed(op as Effect["op"]);if(next)change(next);}}/>{effect.op==="request-disclosure"?<ChoiceField label="Handout request" value={effect.handoutId} options={[...(!handouts.some(h=>h.id===effect.handoutId)?[{value:effect.handoutId,label:"Existing handout"}]:[]),...handouts.map(h=>({value:h.id,label:h.title}))]} disabled={disabled} onChange={handoutId=>change({...effect,handoutId})}/>:<><ChoiceField label="Effect variable" value={effect.variableId} options={d.variables.filter(v=>effect.op!=="increment"||v.kind==="integer").map(v=>({value:v.id,label:v.label}))} disabled={disabled} onChange={id=>{const v=d.variables.find(v=>v.id===id);if(v)change(effect.op==="set"?{op:"set",variableId:id,value:v.initial}:{op:"increment",variableId:id,delta:1});}}/>{effect.op==="set"&&v?<ValueField variable={v} value={effect.value} disabled={disabled} onChange={value=>change({...effect,value})}/>:effect.op==="increment"?<StudioInteger label="Increment" value={effect.delta} disabled={disabled} onChange={delta=>change({...effect,delta})}/>:<Status tone="error">Select an existing variable.</Status>}</>}<div className="sc-e-inline">{([-1,1] as const).map(direction=><Button key={direction} disabled={disabled||index+direction<0||index+direction>=action.effects.length} onClick={()=>{const effects=[...action.effects];[effects[index],effects[index+direction]]=[effects[index+direction]!,effects[index]!];changeAction({...action,effects});}}>{direction===-1?"Move effect up":"Move effect down"}</Button>)}<Button disabled={disabled} onClick={()=>changeAction({...action,effects:action.effects.filter((_,i)=>i!==index)})}>Remove effect</Button></div></div>;})}
 <Button disabled={disabled||action.effects.length>=TOOL_LIMITS.effects||!effectSeed("set")} onClick={()=>{const effect=effectSeed("set");if(effect)changeAction({...action,effects:[...action.effects,effect]});}}>Add effect</Button><Button disabled={disabled} onClick={()=>setRemove({kind:"actions",id:action.id})}>Remove action</Button></>}
 </StudioPanel>
 <StudioPanel title="Initial utility catalog" action={<Button disabled={disabled||d.utilities.length>=TOOL_LIMITS.instances} onClick={()=>{const c=toolSeed("initiative",crypto.randomUUID(),"New utility");commit({...d,utilities:[...d.utilities,c]});setTool(c.id);}}>Add utility configuration</Button>}>
 {utility&&<><ChoiceField label="Utility configuration" value={utility.id} options={d.utilities.map(c=>({value:c.id,label:c.label}))} disabled={disabled} onChange={setTool}/><StudioText label="Utility label" value={utility.label} disabled={disabled} onChange={label=>changeUtility({...utility,label})}/><ChoiceField label="Utility kind" value={utility.kind} options={UTILITY_KINDS.map(value=>({value,label:utilityLabels[value]}))} disabled={disabled} onChange={kind=>changeUtility(toolSeed(kind as ToolConfig["kind"],utility.id,utility.label))}/>{utility.kind==="clock"&&<StudioInteger label="Clock segments" value={utility.segments} disabled={disabled} onChange={segments=>changeUtility({...utility,segments})}/>}
 {utility.kind==="timer"&&<StudioInteger label="Timer duration (milliseconds)" value={utility.durationMs} disabled={disabled} onChange={durationMs=>changeUtility({...utility,durationMs})}/>}<Button disabled={disabled} onClick={()=>setRemove({kind:"utilities",id:utility.id})}>Remove configuration</Button></>}
 </StudioPanel>
 <StudioPanel title="Validated interaction preview">{validated?.interactions&&digest?<IsolatedPreview key={digest} adventure={validated} digest={digest}/>:<Status>Save and validate the current draft to run its actual interaction engine preview.</Status>}</StudioPanel>
 {remove&&<ConfirmDialog title="Remove authored item?" confirmLabel="Remove item" onCancel={()=>setRemove(null)} onConfirm={()=>{if(remove.kind==="variables")commit({...d,variables:d.variables.filter(v=>v.id!==remove.id)});else if(remove.kind==="actions")commit({...d,actions:d.actions.filter(a=>a.id!==remove.id)});else commit({...d,utilities:d.utilities.filter(c=>c.id!==remove.id)});setRemove(null);}}><p>Existing references are not rewritten. Repair any diagnostic before approval.</p></ConfirmDialog>}
 </div>;
}
