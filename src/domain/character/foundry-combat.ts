/** Source-backed equipment baselines, not a Foundry active-effect interpreter. */
import type {CharacterSource,CharacterDiagnostic,ArmorInput,Ability} from "./contracts.ts";
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const read=(v:unknown,...keys:string[])=>keys.reduce<unknown>((a,k)=>obj(a)[k],v);
const array=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
function integer(v:unknown,min:number,max:number):number|null{
 const n=typeof v==="string"&&/^-?(0|[1-9][0-9]{0,6})$/.test(v)?Number(v):v;
 return typeof n==="number"&&Number.isSafeInteger(n)&&n>=min&&n<=max?n:null;
}
const numericBonus=(v:unknown)=>v==null||v===""?0:integer(v,-100,100);
const unconditional=(v:unknown)=>v==null||v===""||v==="{}"||typeof v==="object"&&!Array.isArray(v)&&Object.keys(obj(v)).length===0;
const effects=(item:unknown)=>array(read(item,"effects")).map(obj).filter(e=>e.disabled!==true);
/** Only unconditional literal initial upgrades on embedded enchantments. */
function magic(item:unknown,armor:boolean,antimagic:boolean):number|null{
 const s=obj(read(item,"system")),key=armor?"system.armor.magicalBonus":"system.magicalBonus";
 let value=numericBonus(armor?read(s,"armor","magicalBonus"):s.magicalBonus);
 let magical=array(s.properties).includes("mgc");
 for(const e of effects(item)){
  if(e.type!=="enchantment")continue;
  const es=obj(e.system);
  for(const raw of array(es.changes)){
   const c=obj(raw);
   if(c.key!==key&&c.key!=="system.properties"&&c.key!=="system.attunement"&&c.key!=="system.attuned")continue;
   if(!unconditional(es.conditions)||!unconditional(c.conditions)||c.phase!=="initial"||c.priority!=null)return null;
   if(c.key==="system.properties"){if(c.type==="add"&&c.value==="mgc")magical=true;else if(c.type!=="add")return null;continue;}
   if(c.key!==key)return null;
   const n=integer(c.value,-100,100);
   if(n===null||c.type!=="upgrade"||value===null)return null;
   value=Math.max(value,n);
  }
 }
 if(antimagic||s.attunement==="required"&&s.attuned!==true||!magical)return 0;
 return value;
}
function hasAntimagic(root:Record<string,unknown>):boolean{
 return effects(root).some(e=>array(e.statuses).includes("antimagic"));
}
/** Never infer arbitrary effects, cover, external auras, custom AC formulas or attack activity formulas. */
export function extendEquipmentBaselines(value:unknown,source:CharacterSource,diagnostics:CharacterDiagnostic[]):CharacterSource{
 const root=obj(value),system=obj(root.system),attr=obj(system.attributes),items=array(root.items),antimagic=hasAntimagic(root);
 const warn=(path:string,message:string)=>{if(diagnostics.length<512)diagnostics.push({severity:"warning",code:"FOUNDRY_REVIEW_BASELINE",path,message});};
 const remove=(paths:string[])=>{for(let i=diagnostics.length-1;i>=0;i--)if(paths.includes(diagnostics[i]!.path))diagnostics.splice(i,1);};
 const byId=new Map(items.map(item=>[read(item,"_id"),item]));
 const training=read(system,"traits","weaponProf","value");
 const attacks=source.attacks.map(a=>{
  const item=byId.get(a.itemId??a.id);if(!item)return a;
  const s=obj(read(item,"system")),type=read(s,"type","value"),base=read(s,"type","baseItem"),properties=array(s.properties);
  let proficient=a.proficient;
  if(proficient===null&&Array.isArray(training)){
   const group=type==="simpleM"||type==="simpleR"?"sim":type==="martialM"||type==="martialR"?"mar":null;
   if(group&&(training.includes(group)||typeof base==="string"&&base!==""&&training.includes(base)))proficient=true;
  }
  let ability=a.ability;
  if(ability===null&&properties.includes("fin")&&(type==="simpleM"||type==="martialM"||type==="simpleR"||type==="martialR")){
   const str=source.abilities.str,dex=source.abilities.dex;if(str!==null&&dex!==null)ability=(type==="simpleR"||type==="martialR"||dex>str?"dex":"str") as Ability;
  }
  const bonus=magic(item,false,antimagic);
  return {...a,ability,proficient,bonus:bonus===null?a.bonus:bonus};
 });
 let armor=source.armor;
 const ac=obj(attr.ac),calcs=array(ac.calcs);
 if(!source.overrides.ac&&calcs.length>0&&calcs.every(v=>v==="armored"||v==="unarmored")&&array(ac.formulas).length===0&&(ac.calc==null||ac.calc===""||ac.calc==="armored"||ac.calc==="unarmored")){
  const equipment=items.filter(i=>read(i,"type")==="equipment"&&read(i,"system","equipped")===true);
  const armors=equipment.filter(i=>["light","medium","heavy"].includes(String(read(i,"system","type","value"))));
  const shields=equipment.filter(i=>read(i,"system","type","value")==="shield");
  if(armors.length<=1&&shields.length<=1&&calcs.includes(armors.length?"armored":"unarmored")){
   const amount=(item:unknown,limit:number)=>{const base=integer(read(item,"system","armor","value"),0,limit),bonus=magic(item,true,antimagic);return base===null||bonus===null||base+bonus<0||base+bonus>limit?null:base+bonus;};
   const shield=shields.length?amount(shields[0],20):0;
   let candidate:ArmorInput|null=null;
   if(!armors.length)candidate={kind:"unarmored",base:10,abilities:["dex"],dexCap:null,shield,bonus:0};
   else {
    const kind=read(armors[0],"system","type","value"),base=amount(armors[0],100),cap=kind==="medium"?integer(read(armors[0],"system","armor","dex"),0,10):null;
    if((kind==="light"||kind==="medium"||kind==="heavy")&&base!==null&&(kind!=="medium"||cap!==null))candidate={kind,base,abilities:kind==="heavy"?[]:["dex"],dexCap:cap,shield,bonus:0};
   }
   if(candidate&&shield!==null){
    armor=candidate;
    remove(["foundry/system/attributes/ac"]);
    warn("foundry/system/attributes/ac","Numeric equipped armor/shield baseline includes supported embedded enchantment upgrades. Actor effects, conditions, cover and other modifiers are not applied; verify final AC.");
   }
  }
 }
 if(attacks.some((a,i)=>a.ability!==source.attacks[i]?.ability||a.proficient!==source.attacks[i]?.proficient||a.bonus!==source.attacks[i]?.bonus))warn("foundry/items","Weapon attack baselines use explicit stored training, ability choice and supported literal enchantment upgrades. Activity-specific, actor, and situational bonuses require review.");
 return {...source,armor,attacks};
}
