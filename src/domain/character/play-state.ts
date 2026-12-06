import {validateUseAction} from "./use-action.ts";
import {COINS,type PlayState,type PlayAction,type Coin,type HitDiePool,type GearState,type SpellPreparation,type Preparation} from "./play-contracts.ts";
import type {CharacterSource,CharacterRecord} from "./contracts.ts";
import {arr,exact,id,text,num,unique,nullable,record,bool,choice,invalid,object,bounded} from "./validate.ts";
import {characterDetails} from "./importer.ts";

const p="character/play";
const count=(v:unknown,path:string,max:number)=>nullable(v,x=>num(x,path,0,max));
const flag=(v:unknown,path:string)=>nullable(v,x=>bool(x,path));
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
export function validatePlayState(v:unknown,source?:Pick<CharacterSource,"classes"|"items"|"spells"|"details">):PlayState {
 const o=exact(v,["version","exhaustion","inspiration","death","concentration","currency","hitDice","gear","spells","favorites","publicNotes"],p);
 if(o.version!==1)invalid(p,"Unsupported play state version");
 const death=exact(o.death,["success","failure"],p+"/death");
 const hitDice=unique(arr(o.hitDice,p+"/hitDice",20).map((v,i):HitDiePool=>{const q=p+"/hitDice/"+i,x=exact(v,["id","name","die","max","current"],q),key=id(x.id,q+"/id"),max=num(x.max,q+"/max",1,20),die=x.die;if(die!==6&&die!==8&&die!==10&&die!==12)invalid(q,"Unsupported hit die");
  if(source&&!source.classes.some(c=>c.id===key&&c.level===max&&c.name===x.name))invalid(q,"Hit die class identity or capacity mismatch");
  return {id:key,name:text(x.name,q+"/name"),die,max,current:num(x.current,q+"/current",0,max)};}),p+"/hitDice");
 const gear=unique(arr(o.gear,p+"/gear",512).map((v,i):GearState=>{const q=p+"/gear/"+i,x=exact(v,["id","equipped","attuned"],q),key=id(x.id,q+"/id");if(source&&!source.items.some(i=>i.id===key))invalid(q,"Unknown item");return {id:key,equipped:flag(x.equipped,q+"/equipped"),attuned:flag(x.attuned,q+"/attuned")};}),p+"/gear");
 const spells=unique(arr(o.spells,p+"/spells",512).map((v,i):SpellPreparation=>{const q=p+"/spells/"+i,x=exact(v,["id","prepared"],q),key=id(x.id,q+"/id");if(source&&!source.spells.some(i=>i.id===key))invalid(q,"Unknown spell");if(x.prepared!==0&&x.prepared!==1&&x.prepared!==2)invalid(q,"Unsupported preparation");return {id:key,prepared:x.prepared as Preparation};}),p+"/spells");
 const favorites=arr(o.favorites,p+"/favorites",512).map(v=>id(v,p+"/favorite"));
 if(new Set(favorites).size!==favorites.length)invalid(p,"Duplicate favorite");
 if(source&&favorites.some(k=>!source.details?.entries.some(e=>e.id===k)&&!source.items.some(e=>e.id===k)&&!source.spells.some(e=>e.id===k)))invalid(p,"Unknown favorite");
 return {version:1,exhaustion:count(o.exhaustion,p+"/exhaustion",6),inspiration:flag(o.inspiration,p+"/inspiration"),death:{success:count(death.success,p+"/death/success",3),failure:count(death.failure,p+"/death/failure",3)},concentration:flag(o.concentration,p+"/concentration"),currency:record(o.currency,COINS,p+"/currency",(v,path)=>nullable(v,v=>bounded(v,path))),hitDice,gear,spells,favorites,publicNotes:text(o.publicNotes,p+"/publicNotes",8192,true)};
}
export function validateSessionPlay(value:unknown,initial:PlayState,source:CharacterSource):PlayState{
 const next=validatePlayState(value,source);
 const dice=(s:PlayState)=>s.hitDice.map(({id,name,die,max})=>({id,name,die,max}));
 const gear=(s:PlayState)=>s.gear.map(g=>({id:g.id,equipped:g.equipped!==null,attuned:g.attuned!==null}));
 const spells=(s:PlayState)=>s.spells.map(x=>({id:x.id,always:x.prepared===2}));
 if(!same(dice(next),dice(initial))||!same(gear(next),gear(initial))||!same(spells(next),spells(initial)))invalid(p,"Mutable state identity or immutable capacity differs from source");
 return next;
}
export function applyPlayAction(state:PlayState,action:unknown,allowedFavorites:ReadonlySet<string>):PlayState{
 const next=validatePlayState(state),a=object(action,"play/action");
 switch(a.kind){
  case "exhaustion":exact(a,["kind","value"],p);next.exhaustion=num(a.value,p,0,6);break;
  case "inspiration":exact(a,["kind","value"],p);next.inspiration=bool(a.value,p);break;
  case "concentration":exact(a,["kind","value"],p);next.concentration=bool(a.value,p);break;
  case "death":exact(a,["kind","success","failure"],p);next.death={success:num(a.success,p,0,3),failure:num(a.failure,p,0,3)};break;
  case "coin":{exact(a,["kind","coin","value"],p);const k=choice(a.coin,COINS,p);next.currency[k]=bounded(a.value,p);break;}
  case "hit-die":{exact(a,["kind","id","current"],p);const d=next.hitDice.find(x=>x.id===id(a.id,p));if(!d)invalid(p,"Unknown hit die");d.current=num(a.current,p,0,d.max);break;}
  case "gear":{exact(a,["kind","id","field","value"],p);const g=next.gear.find(x=>x.id===id(a.id,p)),k=choice(a.field,["equipped","attuned"] as const,p);if(!g||g[k]===null)invalid(p,"Unavailable item state");g[k]=bool(a.value,p);break;}
  case "preparation":{exact(a,["kind","id","value"],p);const s=next.spells.find(x=>x.id===id(a.id,p));if(!s||s.prepared===2||a.value!==0&&a.value!==1)invalid(p,"Unavailable or always-prepared spell");s.prepared=a.value;break;}
  case "favorite":{exact(a,["kind","id","value"],p);const k=id(a.id,p);if(!allowedFavorites.has(k))invalid(p,"Unknown favorite");const on=bool(a.value,p);next.favorites=on?Array.from(new Set([...next.favorites,k])):next.favorites.filter(i=>i!==k);break;}
  case "public-notes":exact(a,["kind","text"],p);next.publicNotes=text(a.text,p,8192,true);break;
  default:invalid(p,"Unknown play action");
 }
 return validatePlayState(next);
}
export function playRest(state:PlayState,rest:"short"|"long"): {state:PlayState;changes:string[]} {
 const next=validatePlayState(state),changes:string[]=[];
 if(rest==="long"){
  for(const d of next.hitDice)if(d.current!==d.max){changes.push(d.name+" hit dice "+d.current+" → "+d.max);d.current=d.max;}
  if(next.exhaustion!==null&&next.exhaustion>0){changes.push("Exhaustion "+next.exhaustion+" → "+(next.exhaustion-1));next.exhaustion--;}
 }
 return {state:next,changes};
}
export function favoriteIds(record:CharacterRecord):Set<string>{
 return new Set([...record.source.items,...record.source.spells,...(characterDetails(record)?.entries??[])].map(e=>e.id));
}

/** Validate wire/local action without executing it or granting authority. */
export function validatePlayAction(value:unknown):PlayAction{
 const a=object(value,"play/action");
 switch(a.kind){
  case "use":return validateUseAction(a);
  case "exhaustion":exact(a,["kind","value"],p);return {kind:a.kind,value:num(a.value,p,0,6)};
  case "inspiration":case "concentration":exact(a,["kind","value"],p);return {kind:a.kind,value:bool(a.value,p)};
  case "death":exact(a,["kind","success","failure"],p);return {kind:a.kind,success:num(a.success,p,0,3),failure:num(a.failure,p,0,3)};
  case "coin":exact(a,["kind","coin","value"],p);return {kind:a.kind,coin:choice(a.coin,COINS,p),value:bounded(a.value,p)};
  case "hit-die":exact(a,["kind","id","current"],p);return {kind:a.kind,id:id(a.id,p),current:num(a.current,p,0,20)};
  case "gear":exact(a,["kind","id","field","value"],p);return {kind:a.kind,id:id(a.id,p),field:choice(a.field,["equipped","attuned"] as const,p),value:bool(a.value,p)};
  case "preparation":exact(a,["kind","id","value"],p);if(a.value!==0&&a.value!==1)invalid(p,"Invalid preparation");return {kind:a.kind,id:id(a.id,p),value:a.value};
  case "favorite":exact(a,["kind","id","value"],p);return {kind:a.kind,id:id(a.id,p),value:bool(a.value,p)};
  case "public-notes":exact(a,["kind","text"],p);return {kind:a.kind,text:text(a.text,p,8192,true)};
  default:invalid(p,"Unknown play action");
 }
}
