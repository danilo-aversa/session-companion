/** Supported source-backed movement. No arbitrary formulas, map-dependent speed or dice. */
export const MOVEMENT_MODES=["walk","fly","swim","climb","burrow"] as const;
export type MovementMode=typeof MOVEMENT_MODES[number];
export const STOP_CONDITIONS=["grappled","paralyzed","petrified","restrained","unconscious"] as const;
export type MovementCondition=typeof STOP_CONDITIONS[number]|"prone"|"exhaustion";
export interface MovementModifier {mode:MovementMode|null;amount:number;gearId:string|null;requiresEquipped:boolean;requiresAttunement:boolean;equipped:boolean;attuned:boolean;magical:boolean}
export interface MovementProfile {version:1;unit:"ft"|"m"|null;speeds:Record<MovementMode,number|null>;hover:boolean|null;armor:{id:string;strength:number;equipped:boolean}[];ignoreArmorPenalty:boolean;immunities:MovementCondition[];modifiers:MovementModifier[];bonus:number|null;multiplier:number|null;antimagic:boolean;unresolved:boolean}
export interface MovementSummary {unit:"ft"|"m"|null;speeds:Record<MovementMode,number|null>;baseline:Record<MovementMode,number|null>;hover:boolean|null;unresolved:boolean}
type Gear={id:string;equipped:boolean|null;attuned:boolean|null};
type Condition={id:string;name:string};
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const read=(v:unknown,...keys:string[])=>keys.reduce<unknown>((a,k)=>obj(a)[k],v);
const array=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const stable=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!["__proto__","constructor","prototype"].includes(v);
const num=(v:unknown,min:number,max:number):number|null=>{const n=typeof v==="string"&&/^-?(?:0|[1-9]\d{0,6})(?:\.\d{1,3})?$/.test(v.trim())?Number(v):v;return typeof n==="number"&&Number.isFinite(n)&&n>=min&&n<=max?n:null;};
const empty=(v:unknown)=>v==null||v===""||v==="{}"||typeof v==="object"&&!Array.isArray(v)&&Object.keys(obj(v)).length===0;
const literal=(v:unknown,def:number)=>v===undefined||v===null||v===""?def:num(v,-1000000,1000000);
const active=(e:unknown)=>read(e,"disabled")!==true&&read(e,"isSuppressed")!==true&&read(e,"duration","expired")!==true;
const conditionKeys=[...STOP_CONDITIONS,"prone","exhaustion"] as const;
export function buildMovementProfile(raw:unknown,knownItems:ReadonlySet<string>):MovementProfile{
 const root=obj(raw),s=obj(root.system),attr=obj(read(s,"attributes","movement")),items=array(root.items).map(obj),species=items.find(i=>i.type==="race"&&i._id===read(s,"details","race")),race=obj(read(species,"system","movement")),flags=obj(read(root,"flags","dnd5e"));
 const unit=attr.units??race.units,units=unit==="ft"||unit==="m"?unit:null;
 const speeds=Object.fromEntries(MOVEMENT_MODES.map(k=>{const own=read(attr,"speeds",k)??attr[k],base=read(race,"speeds",k);return [k,num(own===undefined||own===null||own===""||own===0&&base?base:own,0,1000000)];})) as MovementProfile["speeds"];
 const bonus=literal(attr.bonus,0),multiplier=literal(attr.multiplier,1);
 const profile:MovementProfile={version:1,unit:units,speeds,hover:typeof attr.hover==="boolean"?attr.hover||race.hover===true:typeof race.hover==="boolean"?race.hover:null,armor:[],ignoreArmorPenalty:flags.ignoreArmorSpeedReduction===true,immunities:array(read(s,"traits","ci","value")).filter((v):v is MovementCondition=>conditionKeys.includes(v as MovementCondition)),modifiers:[],bonus,multiplier:multiplier!==null&&multiplier>=0&&multiplier<=100?multiplier:null,antimagic:array(root.effects).some(e=>active(e)&&array(read(e,"statuses")).includes("antimagic")),unresolved:bonus===null||multiplier===null||multiplier<0||multiplier>100};
 if(attr.units&&race.units&&attr.units!==race.units)profile.unresolved=true;
 function effects(list:unknown[],item:Record<string,unknown>|null){
  const sys=obj(item?.system),physical=item&&["weapon","equipment","consumable","tool","loot","container","backpack"].includes(String(item.type));
  for(const e of list){if(!active(e)||item&&read(e,"transfer")!==true||read(e,"type")==="enchantment")continue;
   for(const raw of array(read(e,"system","changes"))){const c=obj(raw);if(typeof c.key!=="string")continue;
    if(/^system\.traits\.ci|^flags\.dnd5e\.ignoreArmorSpeedReduction|^system\.abilities\.str/.test(c.key)){profile.unresolved=true;continue;}
    if(!/^system\.attributes\.movement(?:\.|$)/.test(c.key))continue;
    const match=/^system\.attributes\.movement\.(?:speeds\.)?(walk|fly|swim|climb|burrow)$/.exec(c.key),mode=match?match[1] as MovementMode:c.key==="system.attributes.movement.bonus"?null:undefined;
    const amount=num(c.value,-1000000,1000000);
    if(mode===undefined||amount===null||read(e,"type")!=="base"||c.type!=="add"||c.phase!=="initial"||c.priority!=null||!empty(c.conditions)||!empty(read(e,"system","conditions"))||read(e,"duration","value")!=null||read(e,"duration","expiry")!=null||read(e,"flags","dnd5e","dependentOn")!=null||item&&read(item,"flags","dnd5e","dependentOn")!=null||physical&&(!stable(item?._id)||!knownItems.has(item!._id as string))||profile.modifiers.length>=512){profile.unresolved=true;continue;}
    if(item&&!physical&&!["feat","class","subclass","race","background"].includes(String(item.type))){profile.unresolved=true;continue;}
    profile.modifiers.push({mode,amount,gearId:physical&&stable(item?._id)?item._id:null,requiresEquipped:!!physical&&typeof sys.equipped==="boolean",requiresAttunement:!!physical&&sys.attunement==="required",equipped:sys.equipped!==false,attuned:sys.attuned===true,magical:read(e,"system","magical")===true});
   }
  }
 }
 effects(array(root.effects),null);
 for(const item of items){const kind=read(item,"system","type","value");if(item.type==="equipment"&&["light","medium","heavy"].includes(String(kind))&&stable(item._id)&&knownItems.has(item._id)){
   const rawStrength=read(item,"system","strength"),strength=rawStrength==null||rawStrength===""?0:num(rawStrength,0,30);
   if(strength===null)profile.unresolved=true;else if(strength>0)profile.armor.push({id:item._id,strength,equipped:read(item,"system","equipped")===true});
  }effects(array(item.effects),item);}
 return profile;
}
/** Recalculate all supported modes using confirmed session gear and known statuses. */
export function evaluateMovement(profile:MovementProfile,gear:readonly Gear[],inventory:Readonly<Record<string,number>>,conditions:readonly Condition[],exhaustion:number|null,strength:number|null):MovementSummary{
 const state=new Map(gear.map(g=>[g.id,g])),present=(id:string)=>(inventory[id]??0)>0;
 const equipped=(id:string,initial:boolean)=>state.get(id)?.equipped??initial,attuned=(id:string,initial:boolean)=>state.get(id)?.attuned??initial;
 const active=profile.modifiers.filter(m=>!(m.magical&&profile.antimagic)&&(m.gearId===null||present(m.gearId)&&(!m.requiresEquipped||equipped(m.gearId,m.equipped))&&(!m.requiresAttunement||attuned(m.gearId,m.attuned))));
 const conditionsSet=new Set(conditions.map(c=>c.id.startsWith("status-")?c.id.slice(7):c.name.trim().toLowerCase()));
 const has=(c:MovementCondition)=>conditionsSet.has(c)&&!profile.immunities.includes(c);
 const stop=STOP_CONDITIONS.some(has),crawl=has("prone");
 const armor=profile.armor.filter(a=>present(a.id)&&equipped(a.id,a.equipped)),armorUnknown=!profile.ignoreArmorPenalty&&armor.length>0&&strength===null;
 const penaltyFt=(exhaustion!==null&&!profile.immunities.includes("exhaustion")?5*exhaustion:0)+(!profile.ignoreArmorPenalty&&strength!==null&&armor.some(a=>a.strength>strength)?10:0);
 const reduction=profile.unit==="m"?penaltyFt*0.3:penaltyFt;
 const bonus=profile.bonus===null?null:profile.bonus+active.filter(m=>m.mode===null).reduce((n,m)=>n+m.amount,0);
 const baseline=Object.fromEntries(MOVEMENT_MODES.map(k=>{const stored=profile.speeds[k],sum=active.filter(m=>m.mode===k).reduce((n,m)=>n+m.amount,0);const value=stored===null?null:Math.max(0,stored+sum);return [k,value!==null&&Number.isFinite(value)&&value<=1000000?value:null];})) as MovementSummary["baseline"];
 const speeds=Object.fromEntries(MOVEMENT_MODES.map(k=>{const base=baseline[k];if(stop||crawl&&k!=="walk")return [k,0];if(base===null||profile.unit===null||armorUnknown||bonus===null||profile.multiplier===null)return [k,null];const remaining=Math.max(0,base-reduction);const v=remaining>0?Math.max(0,remaining+bonus)*profile.multiplier:0;return [k,Number.isFinite(v)&&v<=1000000?Math.round(v*1000)/1000:null];})) as MovementSummary["speeds"];
 return {unit:profile.unit,speeds,baseline,hover:profile.hover,unresolved:profile.unresolved||profile.unit===null||armorUnknown||exhaustion===null};
}
