import type {CombatArmor,CombatModifier,CombatProfile} from "./combat-profile.ts";
import {arr,exact,id,invalid,choice,num,nullable,unique,bool} from "./validate.ts";
/** Only archive/Director data, never a public wire object. */
export function validateCombatProfile(v:unknown,knownItems:ReadonlySet<string>):CombatProfile{
 const p="character/combat",o=exact(v,["version","armorSupported","antimagic","armor","modifiers","unresolved"],p);
 if(o.version!==1)invalid(p,"Unsupported combat profile");
 const item=(v:unknown)=>{const k=id(v,p+"/item");if(!knownItems.has(k))invalid(p,"Unknown combat item");return k;};
 const armor=unique(arr(o.armor,p+"/armor",512).map((v):CombatArmor=>{
  const x=exact(v,["id","kind","base","cap","magic","requiresAttunement","equipped","attuned"],p+"/armor");
  const kind=choice(x.kind,["light","medium","heavy","shield"] as const,p),cap=nullable(x.cap,v=>num(v,p,0,10));
  if(kind!=="medium"&&cap!==null)invalid(p,"Unexpected armor cap");
  return {id:item(x.id),kind,base:nullable(x.base,v=>num(v,p,0,100)),cap,magic:nullable(x.magic,v=>num(v,p,-100,100)),requiresAttunement:bool(x.requiresAttunement,p),equipped:bool(x.equipped,p),attuned:bool(x.attuned,p)};
 }),p+"/armor");
 const modifiers=arr(o.modifiers,p+"/modifiers",512).map((v):CombatModifier=>{
  const x=exact(v,["gearId","target","amount","magical","equipped","attuned","requiresEquipped","requiresAttunement"],p+"/modifier");
  return {gearId:nullable(x.gearId,item),target:choice(x.target,["ac","save"] as const,p),amount:num(x.amount,p,-100,100),magical:bool(x.magical,p),equipped:bool(x.equipped,p),attuned:bool(x.attuned,p),requiresEquipped:bool(x.requiresEquipped,p),requiresAttunement:bool(x.requiresAttunement,p)};
 });
 return {version:1,armorSupported:bool(o.armorSupported,p),antimagic:bool(o.antimagic,p),armor,modifiers,unresolved:bool(o.unresolved,p)};
}
