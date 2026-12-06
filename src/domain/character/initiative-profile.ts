import type {Ability,CharacterSource} from "./contracts.ts";
import {ABILITIES} from "./contracts.ts";
import {numericFormula} from "./numeric-formula.ts";
import {sourceNumericReferences} from "./formula-pools.ts";
import {exact,choice,nullable,num,bool,invalid} from "./validate.ts";
export interface InitiativeProfile{version:1;ability:Ability|null;training:0|1|null;bonus:number|null;mode:-1|0|1|null;unresolved:boolean}
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const read=(v:unknown,...keys:string[])=>keys.reduce<unknown>((a,k)=>obj(a)[k],v);
const rows=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
export function buildInitiativeProfile(raw:unknown,source:CharacterSource):InitiativeProfile{
 const root=obj(raw),s=obj(root.system),init=obj(read(s,"attributes","init")),flags=obj(read(root,"flags","dnd5e")),refs=sourceNumericReferences(source);
 const a=init.ability==null||init.ability===""?"dex":init.ability,ability=ABILITIES.includes(a as Ability)?a as Ability:null;
 const n=(v:unknown)=>v==null||v===""?0:numericFormula(v,refs);
 const modern=read(s,"rolls","ability","check","bonus"),legacy=read(s,"bonuses","abilities","check"),present=(v:unknown)=>v!=null&&v!=="";
 const global=present(modern)&&present(legacy)?null:n(present(modern)?modern:legacy);
 const terms=[n(read(init,"roll","bonus")),global,ability===null?null:n(read(s,"abilities",ability,"check","roll","bonus")),n(read(s,"attributes","quality","value"))];
 const bonus=terms.some(v=>v===null)?null:(terms as number[]).reduce((a,b)=>a+b,0);
 const configured=read(init,"roll","mode");
 const mode=configured==null?0:configured===-1||configured===0||configured===1?configured:null;
 let unresolved=ability===null||bonus===null||Math.abs(bonus??0)>10000||mode===null||flags.originalActor!=null||flags.remarkableAthlete===true&&mode===-1;
 const effects=[...rows(root.effects),...rows(root.items).flatMap(i=>rows(read(i,"effects")).filter(e=>read(e,"transfer")===true&&read(e,"type")!=="enchantment"))];
 for(const e of effects){if(read(e,"disabled")===true||read(e,"duration","expired")===true)continue;for(const c of rows(read(e,"system","changes"))){const key=read(c,"key");if(typeof key!=="string"||/^system\.(attributes\.init|attributes\.quality|rolls\.ability\.check|bonuses\.abilities\.check)|^flags\.dnd5e/.test(key)||ability!==null&&key.startsWith("system.abilities."+ability+"."))unresolved=true;}}
 const training=flags.originalActor!=null?null:flags.initiativeAlert===true?1:0;
 return {version:1,ability,training,bonus:bonus!==null&&Math.abs(bonus)<=10000?bonus:null,mode:flags.remarkableAthlete===true&&mode===0?1:mode,unresolved};
}
export function validateInitiativeProfile(v:unknown):InitiativeProfile{
 const p="character/initiativeProfile",x=exact(v,["version","ability","training","bonus","mode","unresolved"],p);
 if(x.version!==1)invalid(p,"Unsupported initiative profile");
 const training=x.training;if(training!==null&&training!==0&&training!==1)invalid(p,"Unsupported initiative proficiency");
 const mode=x.mode;if(mode!==null&&mode!==-1&&mode!==0&&mode!==1)invalid(p,"Unsupported initiative mode");
 return {version:1,ability:nullable(x.ability,v=>choice(v,ABILITIES,p)),training,bonus:nullable(x.bonus,v=>num(v,p,-10000,10000)),mode,unresolved:bool(x.unresolved,p)};
}
