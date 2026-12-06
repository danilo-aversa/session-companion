import type {CharacterSource} from "./contracts.ts";
import {COINS,type PlayState,type Coin,type HitDiePool,type GearState,type SpellPreparation} from "./play-contracts.ts";
import {validatePlayState} from "./play-state.ts";
import {foundrySpellPreparation} from "./foundry-casting.ts";
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const read=(v:unknown,...keys:string[])=>keys.reduce<unknown>((a,k)=>obj(a)[k],v);
const integer=(v:unknown,max:number):number|null=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0&&v<=max?v:null;
const flag=(v:unknown):boolean|null=>typeof v==="boolean"?v:null;
/** Extract stored play bookkeeping, not derived effect data. */
export function foundryPlay(value:unknown,source:CharacterSource,castingV3=false):PlayState {
 const o=obj(value),system=obj(o.system),a=obj(system.attributes);
 const rawItems=Array.isArray(o.items)?o.items.map(obj):[],index=new Map(rawItems.map(x=>[x._id,x]));
 const hitDice:HitDiePool[]=[],gear:GearState[]=[],spells:SpellPreparation[]=[];
 for(const c of source.classes){const raw=index.get(c.id),denomination=read(raw,"system","hd","denomination"),spent=integer(read(raw,"system","hd","spent"),c.level);const match=/^d(6|8|10|12)$/.exec(String(denomination));
  if(match&&spent!==null)hitDice.push({id:c.id,name:c.name,die:Number(match[1]) as 6|8|10|12,max:c.level,current:c.level-spent});}
 for(const i of source.items){const raw=index.get(i.id),equipped=flag(read(raw,"system","equipped")),attunement=read(raw,"system","attunement"),attuned=attunement==="required"||attunement==="optional"?flag(read(raw,"system","attuned")):null;if(equipped!==null||attuned!==null)gear.push({id:i.id,equipped,attuned});}
 for(const s of source.spells){const v=castingV3?foundrySpellPreparation(index.get(s.id)):read(index.get(s.id),"system","prepared");if(v===0||v===1||v===2)spells.push({id:s.id,prepared:v});}
 const favorites:string[]=[];
 const allowed=new Set([...source.items,...source.spells,...(source.details?.entries??[])].map(x=>x.id));
 if(Array.isArray(system.favorites))for(const raw of system.favorites){const f=obj(raw);if(f.type!=="item")continue;const match=/^(?:\.?Item\.)?([a-zA-Z0-9_-]{1,128})$/.exec(String(f.id));if(match&&allowed.has(match[1]!)&&!favorites.includes(match[1]!))favorites.push(match[1]!);}
 // Presence/absence of an explicitly stored concentration flag only, never guess from a feature description.
 const concentration=flag(read(a,"concentration","active"));
 return validatePlayState({version:1,exhaustion:integer(a.exhaustion,6),inspiration:flag(a.inspiration),death:{success:integer(read(a,"death","success"),3),failure:integer(read(a,"death","failure"),3)},concentration,currency:Object.fromEntries(COINS.map(k=>[k,integer(read(system,"currency",k),1000000)])) as Record<Coin,number|null>,hitDice,gear,spells,favorites,publicNotes:""},source);
}
