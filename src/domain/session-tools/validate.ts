import {reject,validId,ENTITY_TYPES,type Adventure,type EntityRef} from "../adventure/contracts.ts";
import {TOOL_LIMITS,UTILITY_KINDS,type ContextRef,type Variable,type Value,type Predicate,type Effect,type Interaction,type InteractionDocument,type BridgeBinding,type MapBinding,type ToolConfig,type InitiativeEntry} from "./contracts.ts";
import {isArcaneState} from "../map/arcane.ts";
import {isMechanismState} from "../map/mechanism-state.ts";
import {liftRouteFloorIds} from "../map/lift-motion.ts";
import {isOperableDoor} from "../map/door-policy.ts";
export function fail(p:string,m:string):never{return reject("F_VALIDATION",p,m);}
export function obj(v:unknown,keys:string[],p:string,optional:string[]=[]):Record<string,unknown>{if(!v||typeof v!=="object"||Array.isArray(v))fail(p,"Expected object");const o=v as Record<string,unknown>;if(keys.some(k=>!Object.hasOwn(o,k))||Object.keys(o).some(k=>!keys.includes(k)&&!optional.includes(k)))fail(p,"Missing or unknown field");return o;}
export function arr(v:unknown,p:string,max:number,min=0):unknown[]{if(!Array.isArray(v)||v.length<min||v.length>max)fail(p,"Collection outside bounds");return v;}
export function id(v:unknown,p:string):string{if(!validId(v)||v==="__proto__"||v==="constructor"||v==="prototype")fail(p,"Invalid stable ID");return v;}
export function integer(v:unknown,p:string,min:number,max:number):number{if(typeof v!=="number"||!Number.isSafeInteger(v)||v<min||v>max)fail(p,"Integer outside bounds");return v;}
export function bool(v:unknown,p:string):boolean{if(typeof v!=="boolean")fail(p,"Expected boolean");return v;}
export function text(v:unknown,p:string,max=256,nonempty=true):string{if(typeof v!=="string"||v.length>max||(nonempty&&!v.trim())||v.includes("\0"))fail(p,"Invalid plain text");return v;}
export function choice<T extends string>(v:unknown,values:readonly T[],p:string):T{if(!values.includes(v as T))fail(p,"Unknown enum");return v as T;}
export function unique<T>(xs:T[],key:(x:T)=>string,p:string):T[]{if(new Set(xs.map(key)).size!==xs.length)fail(p,"Duplicate ID");return xs;}
export function entityRef(v:unknown,a:Adventure,p:string):EntityRef{const o=obj(v,["id","type"],p),ref={id:id(o.id,p),type:choice(o.type,ENTITY_TYPES,p)};if(!a.entities.some(e=>e.id===ref.id&&e.type===ref.type))fail(p,"Unknown entity");return ref;}
export function contextRef(v:unknown,a:Adventure,p:string):ContextRef{
 const o=obj(v,["kind"],p,["position","ref","mapId","floorId","elementId"]);
 switch(o.kind){
 case "section":{obj(v,["kind","position"],p);const q=obj(o.position,["chapterId","sectionId"],p),position={chapterId:id(q.chapterId,p),sectionId:id(q.sectionId,p)};if(!a.chapters.some(c=>c.id===position.chapterId&&c.sections.some(s=>s.id===position.sectionId)))fail(p,"Unknown section");return {kind:"section",position};}
 case "entity":obj(v,["kind","ref"],p);return {kind:"entity",ref:entityRef(o.ref,a,p)};
 case "region":{obj(v,["kind","ref"],p);const q=obj(o.ref,["mapId","floorId","regionId"],p),ref={mapId:id(q.mapId,p),floorId:id(q.floorId,p),regionId:id(q.regionId,p)};if(!a.maps?.some(m=>m.id===ref.mapId&&m.floors.some(f=>f.id===ref.floorId&&f.regions.some(r=>r.id===ref.regionId))))fail(p,"Unknown region");return {kind:"region",ref};}
 case "element":{obj(v,["kind","mapId","floorId","elementId"],p);const mapId=id(o.mapId,p),floorId=id(o.floorId,p),elementId=id(o.elementId,p);if(!a.maps?.some(m=>m.id===mapId&&m.floors.some(f=>f.id===floorId&&f.elements.some(e=>e.id===elementId))))fail(p,"Unknown element");return {kind:"element",mapId,floorId,elementId};}
 default:return fail(p,"Unknown context");
 }
}
export function variable(v:unknown,p:string):Variable{
 const o=obj(v,["id","label","kind","initial"],p,["min","max","values"]),base={id:id(o.id,p),label:text(o.label,p)};
 switch(o.kind){case "boolean":obj(v,["id","label","kind","initial"],p);return {...base,kind:"boolean",initial:bool(o.initial,p)};
 case "integer":{obj(v,["id","label","kind","initial","min","max"],p);const min=integer(o.min,p,-TOOL_LIMITS.counter,TOOL_LIMITS.counter),max=integer(o.max,p,min,TOOL_LIMITS.counter);return {...base,kind:"integer",min,max,initial:integer(o.initial,p,min,max)};}
 case "enum":{obj(v,["id","label","kind","initial","values"],p);const values=unique(arr(o.values,p,32,1).map(x=>id(x,p)),x=>x,p);return {...base,kind:"enum",values,initial:choice(o.initial,values,p)};}
 default:return fail(p,"Unknown variable kind");}
}
export function typedValue(v:unknown,s:Variable,p:string):Value{return s.kind==="boolean"?bool(v,p):s.kind==="integer"?integer(v,p,s.min,s.max):choice(v,s.values,p);}
export function toolConfig(v:unknown,p:string):ToolConfig{
 const o=obj(v,["kind","id","label"],p,["segments","durationMs"]),kind=choice(o.kind,UTILITY_KINDS,p),base={id:id(o.id,p),label:text(o.label,p)};
 if(kind==="clock"){obj(v,["kind","id","label","segments"],p);return {...base,kind,segments:integer(o.segments,p,1,100)};}
 if(kind==="timer"){obj(v,["kind","id","label","durationMs"],p);return {...base,kind,durationMs:integer(o.durationMs,p,1000,TOOL_LIMITS.timerMs)};}
 obj(v,["kind","id","label"],p);return {...base,kind};
}
export function publicHandout(a:Adventure,key:unknown,p:string){const k=id(key,p),e=a.entities.find(e=>e.id===k&&e.type==="handout"&&e.visibility==="public");if(!e)fail(p,"Handout is not eligible for public disclosure");if(e.description.length>16384)fail(p,"Handout exceeds disclosure bound");return e;}
export function publicAssets(a:Adventure,raw:unknown,p:string):string[]{return unique(arr(raw,p,8).map(x=>{const k=id(x,p);if(!a.assets.some(a=>a.id===k&&a.visibility==="public"))fail(p,"Asset is not public");return k;}),x=>x,p);}
export function validateInteractionDocument(v:unknown,a:Adventure,p="interactions/session.json"):InteractionDocument{
 const o=obj(v,["schemaVersion","variables","actions","utilities"],p,["bridgeBindings","mapBindings"]);if(o.schemaVersion!==1)fail(p,"Unsupported interaction schema");
 const variables=unique(arr(o.variables,p,TOOL_LIMITS.variables).map((x,i)=>variable(x,p+"/variables/"+i)),x=>x.id,p),byId=new Map(variables.map(x=>[x.id,x]));
 const getVar=(v:unknown,q:string)=>{const s=byId.get(id(v,q));if(!s)fail(q,"Unknown variable");return s;};
 const actions=unique(arr(o.actions,p,TOOL_LIMITS.actions).map((x,i):Interaction=>{
  const q=p+"/actions/"+i,s=obj(x,["id","label","effects"],q,["context","condition"]);let nodes=0;
  function pred(raw:unknown,depth:number):Predicate{if(depth>TOOL_LIMITS.predicateDepth||++nodes>TOOL_LIMITS.predicateNodes)fail(q,"Predicate budget exceeded");const z=obj(raw,["op"],q,["variableId","value","conditions","condition"]);
   if(z.op==="all"||z.op==="any"){obj(raw,["op","conditions"],q);return {op:z.op,conditions:arr(z.conditions,q,16,1).map(c=>pred(c,depth+1))};}
   if(z.op==="not"){obj(raw,["op","condition"],q);return {op:"not",condition:pred(z.condition,depth+1)};}
   obj(raw,["op","variableId","value"],q);const t=getVar(z.variableId,q);if(z.op==="eq")return {op:"eq",variableId:t.id,value:typedValue(z.value,t,q)};
   const op=choice(z.op,["lt","lte","gt","gte"] as const,q);if(t.kind!=="integer")fail(q,"Integer comparison requires counter");return {op,variableId:t.id,value:integer(z.value,q,t.min,t.max)};
  }
  const effects=arr(s.effects,q,TOOL_LIMITS.effects,1).map((v):Effect=>{const e=obj(v,["op"],q,["variableId","value","delta","handoutId"]);
   if(e.op==="request-disclosure"){obj(v,["op","handoutId"],q);return {op:e.op,handoutId:publicHandout(a,e.handoutId,q).id};}
   const t=getVar(e.variableId,q);if(e.op==="set"){obj(v,["op","variableId","value"],q);return {op:e.op,variableId:t.id,value:typedValue(e.value,t,q)};}
   if(e.op==="increment"){obj(v,["op","variableId","delta"],q);if(t.kind!=="integer")fail(q,"Increment requires counter");return {op:e.op,variableId:t.id,delta:integer(e.delta,q,-TOOL_LIMITS.counter,TOOL_LIMITS.counter)};}
   return fail(q,"Unsupported effect");
  });
  return {id:id(s.id,q),label:text(s.label,q),effects,...(Object.hasOwn(s,"context")?{context:contextRef(s.context,a,q)}:{}),...(Object.hasOwn(s,"condition")?{condition:pred(s.condition,1)}:{})};
 }),x=>x.id,p);
 const bridgeBindings=Object.hasOwn(o,"bridgeBindings")?unique(arr(o.bridgeBindings,p+"/bridgeBindings",TOOL_LIMITS.variables).map((raw,i):BridgeBinding=>{
  const q=p+"/bridgeBindings/"+i,b=obj(raw,["mapId","floorId","elementId","variableId","stowedWhen"],q);
  const mapId=id(b.mapId,q),floorId=id(b.floorId,q),elementId=id(b.elementId,q),variable=getVar(b.variableId,q);
  const target=a.maps?.find(m=>m.id===mapId)?.floors.find(f=>f.id===floorId)?.elements.find(e=>e.id===elementId);
  if(!target||target.kind!=="bridge"||!target.bridgeMotion)fail(q,"Binding requires an authored moving bridge");
  if(variable.kind!=="boolean")fail(q,"Bridge binding requires a boolean variable");
  return {mapId,floorId,elementId,variableId:variable.id,stowedWhen:bool(b.stowedWhen,q)};
 }),b=>JSON.stringify([b.mapId,b.floorId,b.elementId]),p+"/bridgeBindings"):undefined;
 const mapBindings=Object.hasOwn(o,"mapBindings")?unique(arr(o.mapBindings,p+"/mapBindings",TOOL_LIMITS.variables).map((raw,i):MapBinding=>{
  const q=p+"/mapBindings/"+i,b=obj(raw,["mapId","floorId","elementId","variableId","property"],q),mapId=id(b.mapId,q),floorId=id(b.floorId,q),elementId=id(b.elementId,q),variable=getVar(b.variableId,q),property=choice(b.property,["door-state","hatch-open","lift-stop","lift-floor","basin-depth","mechanism-state","arcane-state"] as const,q);
  const target=a.maps?.find(m=>m.id===mapId)?.floors.find(f=>f.id===floorId)?.elements.find(e=>e.id===elementId);
  if(!target)fail(q,"Missing map binding target");
  if(property==="hatch-open"){if(!target.hatchPolicy||variable.kind!=="boolean")fail(q,"Hatch binding requires an authored hatch and boolean variable");}
  else if(property==="arcane-state"){if(!target.arcaneEffect||variable.kind!=="enum"||variable.values.some(v=>!isArcaneState(v)))fail(q,"Arcane binding requires compatible effect state enum");}
  else if(property==="mechanism-state"){if(target.kind!=="mechanism"||target.mechanismInitial===undefined||variable.kind!=="enum"||variable.values.some(v=>!isMechanismState(target.variant,v)))fail(q,"Mechanism binding requires enum states compatible with the authored family");}
  else if(property==="basin-depth"){if(!target.basin||variable.kind!=="integer"||variable.min<0||variable.max>target.height)fail(q,"Basin binding requires integer depth within the authored basin range");}
  else if(property==="lift-floor"){const map=a.maps?.find(m=>m.id===mapId);if(!map||!target.liftInitialFloorId||variable.kind!=="enum"||variable.values.some(v=>!liftRouteFloorIds(map,elementId).includes(v)))fail(q,"Lift floor binding requires declared landing IDs");}
  else {const allowed=property==="door-state"?["closed","open","locked"]:["lower","upper"];if((property==="door-state"?!isOperableDoor(target):target.kind!=="lift"||!target.liftInitial)||variable.kind!=="enum"||variable.values.some(v=>!allowed.includes(v)))fail(q,"Incompatible map property or enum values");}
  return {mapId,floorId,elementId,variableId:variable.id,property};
 }),b=>JSON.stringify([b.mapId,b.floorId,b.elementId]),p+"/mapBindings"):undefined;
 return {schemaVersion:1,variables,actions,utilities:unique(arr(o.utilities,p,TOOL_LIMITS.instances).map(x=>toolConfig(x,p+"/utilities")),x=>x.id,p),...(bridgeBindings?{bridgeBindings}:{}),...(mapBindings?{mapBindings}:{})};
}
export function initiativeEntries(raw:unknown,a:Adventure,p:string):InitiativeEntry[]{
 const entries=unique(arr(raw,p,TOOL_LIMITS.entries).map(x=>{const o=obj(x,["id","label","initiative","notes"],p,["character","entity","liveSlotId"]);let character:InitiativeEntry["character"],liveSlotId:string|undefined;if(Object.hasOwn(o,"character")){const c=obj(o.character,["id","revision"],p);character={id:id(c.id,p),revision:id(c.revision,p)};}if(Object.hasOwn(o,"liveSlotId")){if(typeof o.liveSlotId!=="string"||! /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(o.liveSlotId)||character||Object.hasOwn(o,"entity"))fail(p,"Invalid live character slot link");liveSlotId=o.liveSlotId as string;}return {id:id(o.id,p),label:text(o.label,p),initiative:integer(o.initiative,p,-1000000,1000000),notes:text(o.notes,p,2048,false),...(character?{character}:{}),...(Object.hasOwn(o,"entity")?{entity:entityRef(o.entity,a,p)}:{}),...(liveSlotId?{liveSlotId}:{})};}),x=>x.id,p);
 const slots=entries.flatMap(e=>e.liveSlotId?[e.liveSlotId]:[]);if(new Set(slots).size!==slots.length)fail(p,"Duplicate live character slot");return entries;
}
