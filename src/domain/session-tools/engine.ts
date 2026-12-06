import type {Adventure} from "../adventure/contracts.ts";
import {TOOL_LIMITS,type ToolContext,type ToolSession,type ToolConfig,type ToolState,type ToolCommand,type ToolAction,type ToolHistory,type Value,type Predicate,type Interaction,type Disclosure,type JournalEntry} from "./contracts.ts";
import {arr,obj,id,integer,text,bool,unique,typedValue,toolConfig,contextRef,initiativeEntries,publicHandout,publicAssets,fail,choice,validateInteractionDocument} from "./validate.ts";
const empty={schemaVersion:1,variables:[],actions:[],utilities:[]} as const;
export function definition(a:Adventure){return a.interactions??{...empty,variables:[],actions:[],utilities:[]};}
export function normalizedContext(c:ToolContext):ToolContext{
 if(!/^[a-f0-9]{64}$/.test(c.sourceDigest))fail("sourceDigest","Expected package digest");id(c.sessionId,"sessionId");id(c.adventure.manifest.id,"adventureId");id(c.adventure.manifest.revision,"revision");
 const a=structuredClone(c.adventure);if(a.interactions)a.interactions=validateInteractionDocument(a.interactions,a);
 return {...c,adventure:a};
}
export function initialTool(c:ToolConfig):ToolState{
 switch(c.kind){case "initiative":return {kind:c.kind,id:c.id,entries:[],turn:0,round:1};case "clock":return {kind:c.kind,id:c.id,value:0};case "timer":return {kind:c.kind,id:c.id,remainingMs:c.durationMs,deadline:null};case "journal":return {kind:c.kind,id:c.id,entries:[]};default:return {kind:c.kind,id:c.id};}
}
export function initialToolSession(c:ToolContext):ToolSession{
 const d=definition(c.adventure);return {schemaVersion:1,scope:{id:c.adventure.manifest.id,revision:c.adventure.manifest.revision,sessionId:c.sessionId},sourceDigest:c.sourceDigest,version:0,values:Object.fromEntries(d.variables.map(v=>[v.id,v.initial])),configs:structuredClone(d.utilities),tools:d.utilities.map(initialTool),pinned:[],publishedHandouts:[],publishedClocks:[],history:[],archived:false};
}
function predicate(p:Predicate,values:Record<string,Value>):boolean{
 switch(p.op){case "all":return p.conditions.every(x=>predicate(x,values));case "any":return p.conditions.some(x=>predicate(x,values));case "not":return !predicate(p.condition,values);case "eq":return values[p.variableId]===p.value;default:{const v=values[p.variableId];if(typeof v!=="number")return false;return p.op==="lt"?v<p.value:p.op==="lte"?v<=p.value:p.op==="gt"?v>p.value:v>=p.value;}}
}
export function evaluateInteraction(a:Interaction,values:Record<string,Value>):{allowed:boolean;reasons:string[]}{
 if(!a.condition||predicate(a.condition,values))return {allowed:true,reasons:[]};
 function describe(p:Predicate):string{if(p.op==="all"||p.op==="any")return p.op.toUpperCase()+" ("+p.conditions.map(describe).join(", ")+")";if(p.op==="not")return "NOT ("+describe(p.condition)+")";if("variableId" in p)return p.variableId+" "+p.op+" "+String(p.value)+" (current "+String(values[p.variableId])+")";return "Condition";}
 return {allowed:false,reasons:[describe(a.condition)]};
}
export function timerRemaining(t:Extract<ToolState,{kind:"timer"}>,now=Date.now()):number{return t.deadline===null?t.remainingMs:Math.max(0,Math.min(t.remainingMs,t.deadline-now));}
export function disclosureView(a:Adventure,s:ToolSession):Disclosure{
 return {handouts:s.publishedHandouts.map(x=>{const e=publicHandout(a,x.id,"disclosure");return {id:e.id,title:e.title,text:e.description,assetIds:publicAssets(a,x.assetIds,"disclosure")};}),clocks:s.publishedClocks.map(key=>{const c=s.configs.find(c=>c.id===key&&c.kind==="clock"),t=s.tools.find(t=>t.id===key&&t.kind==="clock");if(c?.kind!=="clock"||t?.kind!=="clock")return fail("disclosure","Missing clock");return {id:key,label:c.label,value:t.value,segments:c.segments};})};
}
export const commandKinds=["trigger","undo","add-tool","remove-tool","pin","unpin","initiative-set","initiative-step","clock-step","clock-reset","timer-start","timer-pause","timer-reset","journal-add","journal-edit","journal-remove","handout-publish","handout-revoke","clock-publish","clock-revoke"] as const;
export function validateCommand(raw:unknown,a:Adventure):ToolCommand{
 const o=obj(raw,["schemaVersion","requestId","expectedVersion","action"],"command"),p="command/action";if(o.schemaVersion!==1)fail("command","Unsupported schema");const q=obj(o.action,["kind"],p,["id","actionId","override","config","entries","direction","delta","entryId","text","context","handoutId","assetIds","review"]);
 const kind=choice(q.kind,commandKinds,p),key=()=>id(q.id,p);let action:ToolAction;
 switch(kind){
 case "trigger":obj(q,["kind","actionId","override"],p);action={kind,actionId:id(q.actionId,p),override:bool(q.override,p)};break;
 case "undo":obj(q,["kind"],p);action={kind};break;
 case "add-tool":obj(q,["kind","config"],p);action={kind,config:toolConfig(q.config,p)};break;
 case "initiative-set":{obj(q,["kind","id","entries"],p,["review"]);const entries=initiativeEntries(q.entries,a,p);let review:Extract<ToolAction,{kind:"initiative-set"}>["review"];if(Object.hasOwn(q,"review")){const x=obj(q.review,["entryId","d20","expectedLiveVersion"],p+"/review"),entryId=id(x.entryId,p);if(!entries.some(entry=>entry.id===entryId&&entry.liveSlotId))fail(p,"Reviewed initiative requires a canonical live slot");review={entryId,d20:integer(x.d20,p,1,20),expectedLiveVersion:integer(x.expectedLiveVersion,p,1,Number.MAX_SAFE_INTEGER-1)};}action={kind,id:key(),entries,...(review?{review}:{})};break;}
 case "initiative-step":obj(q,["kind","id","direction"],p);if(q.direction!==1&&q.direction!==-1)fail(p,"Invalid direction");action={kind,id:key(),direction:q.direction};break;
 case "clock-step":obj(q,["kind","id","delta"],p);action={kind,id:key(),delta:integer(q.delta,p,-100,100)};break;
 case "journal-add":case "journal-edit":obj(q,["kind","id","entryId","text"],p,["context"]);action={kind,id:key(),entryId:id(q.entryId,p),text:text(q.text,p,4096),...(Object.hasOwn(q,"context")?{context:contextRef(q.context,a,p)}:{})};break;
 case "journal-remove":obj(q,["kind","id","entryId"],p);action={kind,id:key(),entryId:id(q.entryId,p)};break;
 case "handout-publish":obj(q,["kind","handoutId"],p,["assetIds"]);action={kind,handoutId:publicHandout(a,q.handoutId,p).id,assetIds:publicAssets(a,q.assetIds??[],p)};break;
 case "handout-revoke":obj(q,["kind","handoutId"],p);action={kind,handoutId:publicHandout(a,q.handoutId,p).id};break;
 default:obj(q,["kind","id"],p);action={kind,id:key()};
 }
 return {schemaVersion:1,requestId:id(o.requestId,"requestId"),expectedVersion:integer(o.expectedVersion,"expectedVersion",0,Number.MAX_SAFE_INTEGER-1),action};
}
export interface Undo {version:number;values:Record<string,Value>}
export type Transition={kind:"applied";state:ToolSession;undo:Undo|null}|{kind:"condition-failed";reasons:string[];state:ToolSession};
export function transition(c:ToolContext,before:ToolSession,command:ToolCommand,undo:Undo|null,now=Date.now()):Transition{
 if(before.archived||command.expectedVersion!==before.version)fail("session","Archived or stale session");
 integer(now,"time",0,Number.MAX_SAFE_INTEGER-TOOL_LIMITS.timerMs);
 const a=command.action,s=structuredClone(before),d=definition(c.adventure);let nextUndo:Undo|null=null,label:string=a.kind,override=false;const requests:string[]=[];
 const config=(key:string)=>{const x=s.configs.find(x=>x.id===key);if(!x)fail("tool","Unknown utility");return x;};
 const get=<K extends ToolState["kind"]>(key:string,kind:K)=>{const x=s.tools.find(x=>x.id===key);if(!x||x.kind!==kind)fail("tool","Wrong utility kind");return x as Extract<ToolState,{kind:K}>;};
 switch(a.kind){
 case "trigger":{const action=d.actions.find(x=>x.id===a.actionId);if(!action)fail("interaction","Unknown action");const check=evaluateInteraction(action,s.values);if(!check.allowed&&!a.override)return {kind:"condition-failed",reasons:check.reasons,state:before};label=action.label;override=a.override;
  for(const e of action.effects){if(e.op==="request-disclosure"){requests.push(e.handoutId);continue;}const v=d.variables.find(x=>x.id===e.variableId)!;s.values[v.id]=typedValue(e.op==="set"?e.value:Number(s.values[v.id])+e.delta,v,"effect/"+v.id);}
  if(!requests.length)nextUndo={version:before.version+1,values:structuredClone(before.values)};break;}
 case "undo":if(!undo||undo.version!==before.version||before.history.at(-1)?.kind!=="trigger")fail("undo","Only the latest private transition is reversible");s.values=structuredClone(undo.values);break;
 case "add-tool":if(s.configs.length>=TOOL_LIMITS.instances||s.configs.some(x=>x.id===a.config.id))fail("tool","Utility quota or duplicate ID");s.configs.push(a.config);s.tools.push(initialTool(a.config));break;
 case "remove-tool":config(a.id);s.configs=s.configs.filter(x=>x.id!==a.id);s.tools=s.tools.filter(x=>x.id!==a.id);s.pinned=s.pinned.filter(x=>x!==a.id);s.publishedClocks=s.publishedClocks.filter(x=>x!==a.id);break;
 case "pin":config(a.id);if(!s.pinned.includes(a.id))s.pinned.push(a.id);break;
 case "unpin":config(a.id);s.pinned=s.pinned.filter(x=>x!==a.id);break;
 case "initiative-set":{if(a.review)fail("initiative","Reviewed initiative must be resolved by the live authority");const t=get(a.id,"initiative"),current=t.entries[t.turn]?.id;t.entries=a.entries;const index=t.entries.findIndex(x=>x.id===current);t.turn=index<0?0:index;break;}
 case "initiative-step":{const t=get(a.id,"initiative");if(!t.entries.length)fail("initiative","No entries");if(a.direction===1){if(t.turn===t.entries.length-1){t.round=integer(t.round+1,"round",1,1000000);t.turn=0;}else t.turn++;}else if(t.turn>0)t.turn--;else if(t.round>1){t.round--;t.turn=t.entries.length-1;}break;}
 case "clock-step":{const t=get(a.id,"clock"),cfg=config(a.id);if(cfg.kind!=="clock")fail("clock","Wrong config");t.value=integer(t.value+a.delta,"clock",0,cfg.segments);break;}
 case "clock-reset":get(a.id,"clock").value=0;break;
 case "timer-start":{const t=get(a.id,"timer");if(t.deadline!==null&&timerRemaining(t,now)>0)fail("timer","Already running");const remaining=timerRemaining(t,now);if(!remaining)fail("timer","Reset expired timer");t.remainingMs=remaining;t.deadline=now+remaining;break;}
 case "timer-pause":{const t=get(a.id,"timer");t.remainingMs=timerRemaining(t,now);t.deadline=null;break;}
 case "timer-reset":{const t=get(a.id,"timer"),cfg=config(a.id);if(cfg.kind!=="timer")fail("timer","Wrong config");t.remainingMs=cfg.durationMs;t.deadline=null;break;}
 case "journal-add":case "journal-edit":{const t=get(a.id,"journal"),prior=t.entries.find(x=>x.id===a.entryId);if(a.kind==="journal-add"?(!!prior||t.entries.length>=TOOL_LIMITS.journal):!prior)fail("journal","Entry conflict or quota");const entry:JournalEntry={id:a.entryId,text:a.text,createdAt:prior?.createdAt??now,updatedAt:Math.max(now,prior?.createdAt??now),...(a.context?{context:a.context}:{})};if(prior)t.entries[t.entries.indexOf(prior)]=entry;else t.entries.push(entry);break;}
 case "journal-remove":{const t=get(a.id,"journal");if(!t.entries.some(x=>x.id===a.entryId))fail("journal","Unknown entry");t.entries=t.entries.filter(x=>x.id!==a.entryId);break;}
 case "handout-publish":if(s.publishedHandouts.length>=32&&!s.publishedHandouts.some(x=>x.id===a.handoutId))fail("handout","Disclosure quota");s.publishedHandouts=s.publishedHandouts.filter(x=>x.id!==a.handoutId);s.publishedHandouts.push({id:a.handoutId,assetIds:a.assetIds??[]});break;
 case "handout-revoke":s.publishedHandouts=s.publishedHandouts.filter(x=>x.id!==a.handoutId);break;
 case "clock-publish":get(a.id,"clock");if(!s.publishedClocks.includes(a.id))s.publishedClocks.push(a.id);break;
 case "clock-revoke":get(a.id,"clock");s.publishedClocks=s.publishedClocks.filter(x=>x!==a.id);break;
 }
 s.version=integer(before.version+1,"version",1,Number.MAX_SAFE_INTEGER-1);s.history.push({version:s.version,at:now,kind:a.kind,label,override,requests});s.history=s.history.slice(-TOOL_LIMITS.history);
 if(new TextEncoder().encode(JSON.stringify(s)).length>TOOL_LIMITS.stateBytes)fail("session","State exceeds byte limit");
 return {kind:"applied",state:s,undo:nextUndo};
}
export function validateState(raw:unknown,c:ToolContext):ToolSession{
 const p="session",o=obj(raw,["schemaVersion","scope","sourceDigest","version","values","configs","tools","pinned","publishedHandouts","publishedClocks","history","archived"],p),scope=obj(o.scope,["id","revision","sessionId"],p),expected={id:c.adventure.manifest.id,revision:c.adventure.manifest.revision,sessionId:c.sessionId};
 if(o.schemaVersion!==1||scope.id!==expected.id||scope.revision!==expected.revision||scope.sessionId!==expected.sessionId||o.sourceDigest!==c.sourceDigest)fail(p,"Session scope or source mismatch");
 const version=integer(o.version,p,0,Number.MAX_SAFE_INTEGER-1),variables=definition(c.adventure).variables,valuesRaw=obj(o.values,variables.map(v=>v.id),p),values=Object.fromEntries(variables.map(v=>[v.id,typedValue(valuesRaw[v.id],v,p)]));
 const configs=unique(arr(o.configs,p,TOOL_LIMITS.instances).map(x=>toolConfig(x,p)),x=>x.id,p);
 const tools=unique(arr(o.tools,p,TOOL_LIMITS.instances).map((v):ToolState=>{const x=obj(v,["id","kind"],p,["entries","turn","round","value","remainingMs","deadline"]),key=id(x.id,p),cfg=configs.find(c=>c.id===key);if(!cfg||cfg.kind!==x.kind)fail(p,"Mismatched config");
  switch(cfg.kind){case "initiative":{obj(v,["id","kind","entries","turn","round"],p);const entries=initiativeEntries(x.entries,c.adventure,p);return {kind:cfg.kind,id:key,entries,turn:integer(x.turn,p,0,Math.max(0,entries.length-1)),round:integer(x.round,p,1,1000000)};}
  case "clock":obj(v,["id","kind","value"],p);return {kind:cfg.kind,id:key,value:integer(x.value,p,0,cfg.segments)};
  case "timer":obj(v,["id","kind","remainingMs","deadline"],p);return {kind:cfg.kind,id:key,remainingMs:integer(x.remainingMs,p,0,cfg.durationMs),deadline:x.deadline===null?null:integer(x.deadline,p,0,Number.MAX_SAFE_INTEGER)};
  case "journal":obj(v,["id","kind","entries"],p);return {kind:cfg.kind,id:key,entries:unique(arr(x.entries,p,TOOL_LIMITS.journal).map(v=>{const z=obj(v,["id","text","createdAt","updatedAt"],p,["context"]),createdAt=integer(z.createdAt,p,0,Number.MAX_SAFE_INTEGER);return {id:id(z.id,p),text:text(z.text,p,4096),createdAt,updatedAt:integer(z.updatedAt,p,createdAt,Number.MAX_SAFE_INTEGER),...(Object.hasOwn(z,"context")?{context:contextRef(z.context,c.adventure,p)}:{})};}),v=>v.id,p)};
  default:obj(v,["id","kind"],p);return {id:key,kind:cfg.kind};}
 }),t=>t.id,p);if(tools.length!==configs.length)fail(p,"Missing utility state");
 const keys=(raw:unknown,clock=false)=>unique(arr(raw,p,TOOL_LIMITS.instances).map(x=>{const k=id(x,p);if(!configs.some(c=>c.id===k&&(!clock||c.kind==="clock")))fail(p,"Unknown pinned or published utility");return k;}),x=>x,p);
 const publishedHandouts=unique(arr(o.publishedHandouts,p,32).map(v=>{const z=obj(v,["id","assetIds"],p);return {id:publicHandout(c.adventure,z.id,p).id,assetIds:publicAssets(c.adventure,z.assetIds,p)};}),v=>v.id,p);
 const history=arr(o.history,p,TOOL_LIMITS.history).map((v):ToolHistory=>{const z=obj(v,["version","at","kind","label","override","requests"],p);return {version:integer(z.version,p,1,version),at:integer(z.at,p,0,Number.MAX_SAFE_INTEGER),kind:choice(z.kind,commandKinds,p),label:text(z.label,p),override:bool(z.override,p),requests:arr(z.requests,p,TOOL_LIMITS.effects).map(x=>publicHandout(c.adventure,x,p).id)};});if(history.some((h,i)=>i>0&&h.version<=history[i-1]!.version))fail(p,"Invalid history order");
 const state:ToolSession={schemaVersion:1,scope:expected,sourceDigest:c.sourceDigest,version,values,configs,tools,pinned:keys(o.pinned),publishedHandouts,publishedClocks:keys(o.publishedClocks,true),history,archived:bool(o.archived,p)};
 if(new TextEncoder().encode(JSON.stringify(state)).length>TOOL_LIMITS.stateBytes)fail(p,"State exceeds byte limit");return state;
}

export function canUndo(s:ToolSession):boolean{const h=s.history.at(-1);return !s.archived&&!!h&&h.version===s.version&&h.kind==="trigger"&&h.requests.length===0;}
