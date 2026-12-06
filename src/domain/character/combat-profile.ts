/** Closed, source-backed equipment and transferred-effect rules. No executable expressions. */
export type ArmorKind="light"|"medium"|"heavy"|"shield";
export interface CombatArmor {id:string;kind:ArmorKind;base:number|null;cap:number|null;magic:number|null;requiresAttunement:boolean;equipped:boolean;attuned:boolean}
export interface CombatModifier {gearId:string|null;target:"ac"|"save";amount:number;magical:boolean;equipped:boolean;attuned:boolean;requiresEquipped:boolean;requiresAttunement:boolean}
export interface CombatWeapon {id:string;magic:number|null;requiresAttunement:boolean;attuned:boolean}
export interface CombatProfile {version:1;weapons?:CombatWeapon[];armorSupported:boolean;antimagic:boolean;armor:CombatArmor[];modifiers:CombatModifier[];unresolved:boolean}
type Scores=Record<string,number|null>;
type Gear={id:string;equipped:boolean|null;attuned:boolean|null};
const obj=(v:unknown):Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const read=(v:unknown,...keys:string[])=>keys.reduce<unknown>((a,k)=>obj(a)[k],v);
const rows=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const id=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!["__proto__","constructor","prototype"].includes(v);
function integer(v:unknown,min:number,max:number):number|null{const n=typeof v==="string"&&/^-?(0|[1-9][0-9]{0,5})$/.test(v)?Number(v):v;return typeof n==="number"&&Number.isSafeInteger(n)&&n>=min&&n<=max?n:null;}
const literal=(v:unknown)=>v==null||v===""?0:integer(v,-100,100);
const unconditional=(v:unknown)=>v==null||v===""||v==="{}"||typeof v==="object"&&!Array.isArray(v)&&Object.keys(obj(v)).length===0;
function numericReference(v:unknown,scores:Scores):number|null{
 const n=integer(v,-100,100);if(n!==null)return n;
 const m=typeof v==="string"?/^@abilities\.(str|dex|con|int|wis|cha)\.mod$/.exec(v):null;
 const score=m?scores[m[1]!]??null:null;return score===null?null:Math.floor((score-10)/2);
}
function changes(e:unknown):unknown[]{return rows(read(e,"system","changes"));}
const usable=(e:unknown)=>read(e,"disabled")!==true&&read(e,"duration","expired")!==true;
function equipmentMagic(item:unknown,armor:boolean):number|null{
 const s=obj(read(item,"system")),key=armor?"system.armor.magicalBonus":"system.magicalBonus";let value=literal(armor?read(s,"armor","magicalBonus"):s.magicalBonus),magical=rows(s.properties).includes("mgc");
 for(const e of rows(read(item,"effects"))){if(!usable(e)||read(e,"type")!=="enchantment")continue;
  for(const raw of changes(e)){const c=obj(raw);if(!["system.properties",key,"system.attunement","system.attuned"].includes(String(c.key)))continue;
   if(!unconditional(read(e,"system","conditions"))||!unconditional(c.conditions)||c.phase!=="initial"||c.priority!=null)return null;
   if(c.key==="system.properties"){if(c.type!=="add")return null;if(c.value==="mgc")magical=true;continue;}
   if(c.key!==key)return null;
   const n=integer(c.value,-100,100);if(n===null||value===null||c.type!=="upgrade")return null;value=Math.max(value,n);
  }
 }
 return magical?value:0;
}
export function buildCombatProfile(raw:unknown,scores:Scores,knownItems:ReadonlySet<string>):CombatProfile{
 const root=obj(raw),system=obj(root.system),ac=obj(read(system,"attributes","ac"));
 const calcs=rows(ac.calcs),armorSupported=calcs.includes("armored")&&calcs.includes("unarmored")&&calcs.every(v=>v==="armored"||v==="unarmored")&&rows(ac.formulas).length===0&&(ac.calc==null||ac.calc==="");
 const profile:CombatProfile={version:1,armorSupported,antimagic:rows(root.effects).some(e=>usable(e)&&rows(read(e,"statuses")).includes("antimagic")),armor:[],weapons:[],modifiers:[],unresolved:false};
 function addEffects(list:unknown[],item:Record<string,unknown>|null){
  const s=obj(item?.system),key=item?item._id:null,physical=item&&["equipment","weapon","tool","consumable","loot","container","backpack"].includes(String(item.type));
  for(const e of list){if(!usable(e)||item&&read(e,"transfer")!==true||read(e,"type")==="enchantment")continue;
   for(const rawChange of changes(e)){const c=obj(rawChange),target=c.key==="system.attributes.ac.bonus"?"ac":c.key==="system.bonuses.abilities.save"||c.key==="system.rolls.ability.save.bonus"?"save":null;
    if(target===null){if(typeof c.key==="string"&&/^system\.(attributes\.ac|abilities\.|rolls\.ability\.save|bonuses\.abilities\.save)/.test(c.key)){profile.unresolved=true;if(c.key.startsWith("system.attributes.ac"))profile.armorSupported=false;}continue;}
    const amount=numericReference(c.value,scores);
    if(amount===null||read(e,"type")!=="base"||!unconditional(read(e,"system","conditions"))||!unconditional(c.conditions)||c.type!=="add"||c.phase!=="initial"||c.priority!=null||read(e,"flags","dnd5e","dependentOn")!=null||read(e,"duration","value")!=null||read(e,"duration","expiry")!=null||physical&&(!id(key)||!knownItems.has(key))||profile.modifiers.length>=512){profile.unresolved=true;continue;}
    if(item&&(!physical&&item.type!=="feat"&&item.type!=="class"&&item.type!=="subclass"&&item.type!=="race"&&item.type!=="background"||read(item,"flags","dnd5e","dependentOn")!=null)){profile.unresolved=true;continue;}
    profile.modifiers.push({gearId:physical&&id(key)?key:null,target,amount,magical:read(e,"system","magical")===true,equipped:s.equipped!==false,attuned:s.attuned===true,requiresEquipped:!!physical&&typeof s.equipped==="boolean",requiresAttunement:!!physical&&s.attunement==="required"});
   }
  }
 }
 addEffects(rows(root.effects),null);
 for(const value of rows(root.items)){const item=obj(value),s=obj(item.system),kind=read(s,"type","value");
  if(item.type==="equipment"&&(kind==="light"||kind==="medium"||kind==="heavy"||kind==="shield")){
   if(!id(item._id)||!knownItems.has(item._id)||profile.armor.length>=512){profile.armorSupported=false;continue;}
   const base=integer(read(s,"armor","value"),0,100),cap=kind==="medium"?integer(read(s,"armor","dex"),0,10):null;
   profile.armor.push({id:item._id,kind,base,cap,magic:equipmentMagic(item,true),requiresAttunement:s.attunement==="required",equipped:s.equipped===true,attuned:s.attuned===true});
  }
  if(item.type==="weapon"&&id(item._id)&&knownItems.has(item._id)&&profile.weapons!.length<512)profile.weapons!.push({id:item._id,magic:equipmentMagic(item,false),requiresAttunement:s.attunement==="required",attuned:s.attuned===true});
  addEffects(rows(item.effects),item);
 }
 return profile;
}
export function evaluateCombat(profile:CombatProfile,gear:readonly Gear[],inventory:Readonly<Record<string,number>>,dex:number|null){
 const state=new Map(gear.map(g=>[g.id,g]));
 const present=(key:string)=>(inventory[key]??1)>0;
 const equipped=(key:string,initial:boolean)=>state.get(key)?.equipped??initial;
 const attuned=(key:string,initial:boolean)=>state.get(key)?.attuned??initial;
 const modifiers=profile.modifiers.filter(m=>!(m.magical&&profile.antimagic)&&(m.gearId===null||present(m.gearId)&&(!m.requiresEquipped||equipped(m.gearId,m.equipped))&&(!m.requiresAttunement||attuned(m.gearId,m.attuned))));
 const acBonus=modifiers.filter(m=>m.target==="ac").reduce((n,m)=>n+m.amount,0),saveBonus=modifiers.filter(m=>m.target==="save").reduce((n,m)=>n+m.amount,0);
 const active=profile.armor.filter(a=>present(a.id)&&equipped(a.id,a.equipped)),armor=active.filter(a=>a.kind!=="shield"),shields=active.filter(a=>a.kind==="shield");
 const amount=(a:CombatArmor)=>a.base===null?null:profile.antimagic||a.requiresAttunement&&!attuned(a.id,a.attuned)?a.base:a.magic===null?null:a.base+a.magic;
 let ac:number|null=null;
 if(profile.armorSupported&&armor.length<=1&&shields.length<=1){
  const a=armor[0],shield=shields[0]?amount(shields[0]):0,base=a?amount(a):10;
  const modifier=a?.kind==="heavy"?0:dex===null?null:a?.kind==="medium"?a.cap===null?null:Math.min(dex,a.cap):dex;
  if(shield!==null&&base!==null&&modifier!==null&&base+shield+modifier+acBonus>=0)ac=base+shield+modifier+acBonus;
 }
 const attackBonuses=new Map((profile.weapons??[]).map(w=>[w.id,!present(w.id)?null:profile.antimagic||w.requiresAttunement&&!attuned(w.id,w.attuned)?0:w.magic] as const));
 return {ac,saveBonus,acBonus,attackBonuses,unresolved:profile.unresolved};
}
