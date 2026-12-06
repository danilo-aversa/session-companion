import {ABILITIES,SKILLS,type Skill,type Proficiency} from "./contracts.ts";
import type {CheckProfile,CheckTerm,SkillTerm,ToolTerm} from "./check-profile.ts";
import {arr,exact,id,invalid,choice,num,nullable,record,unique,bool} from "./validate.ts";
export function validateCheckProfile(v:unknown):CheckProfile{
 const p="character/checks",o=exact(v,["version","abilities","saves","skills","tools","attacks","spellDc","concentration","unresolved"],p);
 if(o.version!==1)invalid(p,"Unsupported check profile");
 const ability=(v:unknown)=>nullable(v,v=>choice(v,ABILITIES,p)),bonus=(v:unknown,path:string)=>nullable(v,v=>num(v,path,-10000,10000));
 const training=(v:unknown):Proficiency|null=>{if(v===null||v===0||v===0.5||v===1||v===2)return v;return invalid(p,"Unsupported proficiency");};
 const term=(v:unknown,path:string):CheckTerm=>{const x=exact(v,["ability","training","bonus"],path);return {ability:ability(x.ability),training:training(x.training),bonus:bonus(x.bonus,path)};};
 const skill=(v:unknown,path:string):SkillTerm=>{const x=exact(v,["ability","training","bonus","passiveBonus"],path),{passiveBonus,...base}=x;return {...term(base,path),passiveBonus:bonus(passiveBonus,path)};};
 const tools=unique(arr(o.tools,p+"/tools",128).map(v=>{const x=exact(v,["id","ability","training","bonus"],p),{id:key,...base}=x;return {id:id(key,p),...term(base,p)} satisfies ToolTerm;}),p);
 const c=exact(o.concentration,["ability","bonus"],p+"/concentration");
 return {version:1,abilities:record(o.abilities,ABILITIES,p,term),saves:record(o.saves,ABILITIES,p,term),skills:record(o.skills,Object.keys(SKILLS) as Skill[],p,skill),tools,attacks:record(o.attacks,ABILITIES,p,bonus),spellDc:bonus(o.spellDc,p),concentration:{ability:ability(c.ability),bonus:bonus(c.bonus,p)},unresolved:bool(o.unresolved,p)};
}
