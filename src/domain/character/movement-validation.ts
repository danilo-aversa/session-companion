import {MOVEMENT_MODES,STOP_CONDITIONS,type MovementProfile,type MovementSummary,type MovementModifier} from "./movement-profile.ts";
import {arr,exact,id,invalid,choice,num,nullable,record,unique,bool} from "./validate.ts";
const p="character/movement";
const unit=(v:unknown)=>nullable(v,v=>choice(v,["ft","m"] as const,p)),speed=(v:unknown,path:string)=>nullable(v,v=>num(v,path,0,1000000,false)),signed=(v:unknown,path:string)=>nullable(v,v=>num(v,path,-1000000,1000000,false));
export function validateMovementProfile(v:unknown,known:ReadonlySet<string>):MovementProfile{
 const o=exact(v,["version","unit","speeds","hover","armor","ignoreArmorPenalty","immunities","modifiers","bonus","multiplier","antimagic","unresolved"],p);
 if(o.version!==1)invalid(p,"Unsupported movement profile");
 const gear=(v:unknown)=>{const k=id(v,p);if(!known.has(k))invalid(p,"Unknown movement gear");return k;};
 const armor=unique(arr(o.armor,p,512).map(v=>{const r=exact(v,["id","strength","equipped"],p);return {id:gear(r.id),strength:num(r.strength,p,1,30,false),equipped:bool(r.equipped,p)};}),p);
 const modifiers:MovementModifier[]=arr(o.modifiers,p,512).map(v=>{const r=exact(v,["mode","amount","gearId","requiresEquipped","requiresAttunement","equipped","attuned","magical"],p);return {mode:nullable(r.mode,v=>choice(v,MOVEMENT_MODES,p)),amount:num(r.amount,p,-1000000,1000000,false),gearId:nullable(r.gearId,gear),requiresEquipped:bool(r.requiresEquipped,p),requiresAttunement:bool(r.requiresAttunement,p),equipped:bool(r.equipped,p),attuned:bool(r.attuned,p),magical:bool(r.magical,p)};});
 const immunities=arr(o.immunities,p,7).map(v=>choice(v,[...STOP_CONDITIONS,"prone","exhaustion"] as const,p));if(new Set(immunities).size!==immunities.length)invalid(p,"Duplicate movement immunity");
 return {version:1,unit:unit(o.unit),speeds:record(o.speeds,MOVEMENT_MODES,p,speed),hover:nullable(o.hover,v=>bool(v,p)),armor,ignoreArmorPenalty:bool(o.ignoreArmorPenalty,p),immunities,modifiers,bonus:signed(o.bonus,p),multiplier:nullable(o.multiplier,v=>num(v,p,0,100,false)),antimagic:bool(o.antimagic,p),unresolved:bool(o.unresolved,p)};
}
export function validateMovementSummary(v:unknown):MovementSummary{
 const x=exact(v,["unit","speeds","baseline","hover","unresolved"],"sheet/movement");
 return {unit:unit(x.unit),speeds:record(x.speeds,MOVEMENT_MODES,p,speed),baseline:record(x.baseline,MOVEMENT_MODES,p,speed),hover:nullable(x.hover,v=>bool(v,p)),unresolved:bool(x.unresolved,p)};
}
