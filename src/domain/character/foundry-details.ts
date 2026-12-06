import {foundrySpellMethod,foundrySpellPreparation,resolveFoundryCastingClass} from "./foundry-casting.ts";
import type {DetailField,DetailActivity,DetailEntry,DetailSection,DetailVisibility,DetailKind,SheetDetails} from "./detail-contracts.ts";
import {DETAIL_LIMITS} from "./detail-contracts.ts";
import {descriptionText,inertText} from "./detail-text.ts";
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const read=(v:unknown,...keys:string[]):unknown=>keys.reduce((a,k)=>obj(a)[k],v);
const scalar=(v:unknown):string=>typeof v==="string"?inertText(v).replace(/\s+/g," ").trim().slice(0,DETAIL_LIMITS.field):typeof v==="number"&&Number.isFinite(v)?String(v):typeof v==="boolean"?v?"Yes":"No":"";
const list=(v:unknown)=>Array.isArray(v)?v.map(scalar).filter(Boolean).join(", ").slice(0,DETAIL_LIMITS.field):scalar(v);
const idOk=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!["__proto__","prototype","constructor"].includes(v);
function field(rows:DetailField[],label:string,value:unknown,visibility:DetailVisibility="player"){
 const val=Array.isArray(value)?list(value):scalar(value);if(val&&rows.length<DETAIL_LIMITS.fields)rows.push({label,value:val,visibility});
}
function join(...v:unknown[]){return v.map(scalar).filter(Boolean).join(" ").slice(0,DETAIL_LIMITS.field);}
function range(rows:DetailField[],s:Record<string,unknown>,access:DetailVisibility){
 const a=obj(s.activation),d=obj(s.duration),r=obj(s.range),t=obj(s.target),affects=obj(t.affects),template=obj(t.template);
 field(rows,"Activation",join(a.value,a.type,a.condition),access);
 field(rows,"Duration",join(d.value,d.units,d.concentration===true?"Concentration":""),access);
 field(rows,"Range",join(r.value,r.units,r.special),access);
 field(rows,"Targets",join(affects.count,affects.type,affects.special),access);
 field(rows,"Area",join(template.size,template.units,template.type),access);
}
function uses(rows:DetailField[],v:unknown,access:DetailVisibility){
 const u=obj(v);if(scalar(u.max)){field(rows,"Uses maximum (stored reference)",u.max,access);field(rows,"Uses spent at import",u.spent,access);}
 if(Array.isArray(u.recovery))for(const r of u.recovery.slice(0,8)){const x=obj(r);field(rows,"Recovery",join(x.period,x.type,x.formula),access);}
}
const kinds:Record<string,DetailKind>={spell:"spell",feat:"feature",weapon:"weapon",equipment:"equipment",consumable:"consumable",tool:"tool",loot:"loot",container:"container",backpack:"container",class:"class",subclass:"subclass",race:"species",background:"background"};
/** Executable documents are not D&D item references; retain only in the original archive. */
export function isExecutableFoundryDocument(raw:unknown):boolean{const o=obj(raw);return ["macro","script","rolltable"].includes(String(o.type).toLowerCase())||typeof o.command==="string";}
export function foundryItemVisibility(raw:unknown):DetailVisibility{
 const o=obj(raw),s=obj(o.system);return s.identified===false||o.hidden===true||o.visibility==="private"||s.visibility==="private"?"private":"player";
}
function damageRows(fields:DetailField[],a:Record<string,unknown>,access:DetailVisibility){
 const damage=obj(a.damage),healing=obj(a.healing),attack=obj(a.attack),save=obj(a.save);
 field(fields,"Attack ability",attack.ability,access);field(fields,"Attack type",join(read(attack,"type","value"),read(attack,"type","classification")),access);field(fields,"Attack bonus (reference)",attack.bonus,access);
 field(fields,"Save ability",save.ability,access);field(fields,"Save DC (reference)",join(read(save,"dc","calculation"),read(save,"dc","formula")),access);field(fields,"On save",damage.onSave,access);
 const parts=Array.isArray(damage.parts)?damage.parts:[];
 for(const p of parts.slice(0,12)){const x=obj(p);const dice=x.number!==null&&x.number!==undefined&&x.denomination?scalar(x.number)+"d"+scalar(x.denomination):"";field(fields,"Damage (reference)",join(dice,x.bonus,list(x.types),read(x,"custom","enabled")===true?read(x,"custom","formula"):""),access);const scaling=obj(x.scaling);field(fields,"Scaling (reference)",join(scaling.mode,scaling.number,scaling.formula),access);}
 if(Object.keys(healing).length)field(fields,"Healing (reference)",join(healing.number!==undefined&&healing.denomination?scalar(healing.number)+"d"+scalar(healing.denomination):"",healing.bonus,list(healing.types),read(healing,"custom","enabled")===true?read(healing,"custom","formula"):""),access);
}
export function foundryActivityVisibility(raw:unknown,access:DetailVisibility,complete=false):DetailVisibility{
 const a=obj(raw),vis=obj(a.visibility),level=obj(vis.level);
 // Foundry 6.1.2 may serialize an unrestricted interval as {min:null,max:null}.
 // Keep the historical normalization for old backups; only real bounds restrict the new view.
 const restrictedLevel=complete?Object.entries(level).some(([k,v])=>!["min","max"].includes(k)||v!==null&&v!==undefined)||typeof vis.identifier==="string"&&vis.identifier.trim()!=="":Object.keys(level).length>0;
 return access==="private"||vis.requireAttunement===true||vis.requireIdentification===true||vis.requireMagic===true||restrictedLevel||read(a,"save","visible")===false||read(a,"check","visible")===false?"private":"player";
}
export const activityResourceId=(item:string,activity:string):string|null=>{
 // Length-prefix the item identity: separators may themselves occur in native IDs.
 if(!idOk(item)||!idOk(activity))return null;
 const key="activity-"+item.length+"-"+item+"-"+activity;
 return /^[A-Za-z0-9_-]{1,128}$/.test(key)?key:null;
};
function activities(s:Record<string,unknown>,access:DetailVisibility,enhanced=false,complete=false):DetailActivity[]{
 const result:DetailActivity[]=[];
 for(const [key,raw] of Object.entries(obj(s.activities)).slice(0,DETAIL_LIMITS.activities)){
  const a=obj(raw),aid=a._id??key;if(!idOk(aid))continue;
  const vis=obj(a.visibility),restricted=vis.requireAttunement===true||vis.requireIdentification===true||vis.requireMagic===true||Object.keys(obj(vis.level)).length>0;
  const visibility=enhanced?foundryActivityVisibility(a,access,complete):access==="private"||restricted?"private":"player",fields:DetailField[]=[];
  const effective={...a};if(enhanced)for(const k of ["activation","duration","range","target"]){if(Object.keys(obj(s[k])).length&&read(a,k,"override")!==true)effective[k]=s[k];}
  range(fields,effective,visibility);damageRows(fields,a,visibility);uses(fields,a.uses,visibility);
  if(enhanced){field(fields,"Includes base weapon damage",read(a,"damage","includeBase"),visibility);field(fields,"Check ability",read(a,"check","ability"),visibility);field(fields,"Check DC (reference)",join(read(a,"check","dc","calculation"),read(a,"check","dc","formula")),visibility);field(fields,"Critical threshold",read(a,"attack","critical","threshold"),visibility);field(fields,"Scaling allowed",read(a,"consumption","scaling","allowed"),visibility);field(fields,"Scaling maximum (reference)",read(a,"consumption","scaling","max"),visibility);field(fields,"Additional effect references",Array.isArray(a.effects)?a.effects.length:undefined,visibility);}
  const targets=read(a,"consumption","targets");if(Array.isArray(targets))for(const v of targets.slice(0,8)){const t=obj(v);field(fields,"Consumption",join(t.type,t.value),visibility);}
  // Never transmit target UUIDs, effect identifiers, flags or other module data.
  field(fields,"Consumes spell slot",read(a,"consumption","spellSlot"),visibility);
  const rawDesc=read(a,"description","value");const description=descriptionText(rawDesc,false),publicDescription=visibility==="player"?descriptionText(rawDesc,true):"";
  const kind=scalar(a.type).slice(0,256)||"activity",name=scalar(a.name).slice(0,256)||kind;
  if(!result.some(r=>r.id===aid))result.push({id:aid,name,kind,visibility,fields,description,publicDescription});
 }
 return result;
}
function itemEntry(raw:unknown,all:Map<string,Record<string,unknown>>,enhanced=false,complete=false,castingV3=false):DetailEntry|null{
 const o=obj(raw),s=obj(o.system),key=o._id;if(!idOk(key))return null;
 const name=scalar(o.name).slice(0,256);if(!name)return null;
 const kind=kinds[String(o.type)]??"other",visibility=foundryItemVisibility(o),fields:DetailField[]=[];
 const add=(label:string,value:unknown,access:DetailVisibility=visibility)=>field(fields,label,value,access);
 add("Type",read(s,"type","value")??s.type);add("Subtype",read(s,"type","subtype"));add("Source rules",read(s,"source","rules"));
 add("Properties",s.properties);add("Requirements",s.requirements);add("Rarity",s.rarity);if(enhanced){add("Rarities",s.rarities);add("Weapon mastery",s.mastery);add("Armor strength requirement",s.strength);add("Capacity",join(read(s,"capacity","value"),read(s,"capacity","units"),read(s,"capacity","type")));add("Ammunition (reference)",read(s,"ammunition","type"));}
 add("Equipped at import",s.equipped);add("Attunement",s.attunement);add("Attuned at import",s.attuned);add("Identified",s.identified);
 add("Price",join(read(s,"price","value"),read(s,"price","denomination")));add("Weight per item",join(read(s,"weight","value"),read(s,"weight","units")));
 if(typeof s.container==="string"){const parent=all.get(s.container);if(parent)add("Container",parent.name,foundryItemVisibility(parent)==="private"?"private":visibility);}
 if(kind==="weapon"){for(const k of ["base","versatile"]){const d=obj(read(s,"damage",k));const dice=d.number!=null&&d.denomination?scalar(d.number)+"d"+scalar(d.denomination):"";add(k==="base"?"Weapon damage (reference)":"Versatile damage (reference)",join(dice,d.bonus,list(d.types),read(d,"custom","enabled")===true?read(d,"custom","formula"):""));}add("Weapon reach / range",join(read(s,"range","reach"),read(s,"range","value"),read(s,"range","long"),read(s,"range","units")));}
 if(kind==="spell"){if(enhanced&&Array.isArray(s.properties)){const props=s.properties;add("Components",[props.includes("vocal")?"V":"",props.includes("somatic")?"S":"",props.includes("material")?"M":""].filter(Boolean));add("Ritual",props.includes("ritual"));add("Concentration",props.includes("concentration"));}add("Level",s.level);add("School",s.school);const prepared=castingV3?foundrySpellPreparation(raw):s.prepared;add("Casting method",castingV3?foundrySpellMethod(raw):s.method);add("Preparation",prepared===2?"Always prepared":prepared===1?"Prepared":prepared===0?"Not prepared":prepared);add("Materials",read(s,"materials","value"));add("Material cost",read(s,"materials","cost"));add("Material consumed",read(s,"materials","consumed"));add("Spellcasting ability",s.ability);if(castingV3){const clsId=resolveFoundryCastingClass(raw,[...all.values()],item=>foundryItemVisibility(item)==="player"),cls=clsId?all.get(clsId):undefined;if(cls)add("Casting class",cls.name,visibility);}else if(typeof s.sourceItem==="string"&&/^class:[a-z0-9-]+$/.test(s.sourceItem)){const identifier=s.sourceItem.slice(6);const cls=Array.from(all.values()).find(x=>x.type==="class"&&read(x,"system","identifier")===identifier);if(cls)add("Casting class",cls.name,foundryItemVisibility(cls)==="private"?"private":visibility);}}
 if(kind==="class"){add("Levels",s.levels);add("Hit die",read(s,"hd","denomination"));add("Hit dice spent at import",read(s,"hd","spent"));add("Spell progression",read(s,"spellcasting","progression"));add("Spellcasting ability",read(s,"spellcasting","ability"));}
 if(kind==="subclass")add("Class",s.classIdentifier);
 range(fields,s,visibility);uses(fields,s.uses,visibility);
 if(Array.isArray(o.effects)&&o.effects.length){add("Embedded effects",o.effects.length,"private");for(const effect of o.effects.slice(0,8)){const e=obj(effect);add("Effect",join(e.name,e.disabled===true?"(disabled)":"","— retained, not executed"),"private");for(const raw of (Array.isArray(read(e,"system","changes"))?read(e,"system","changes") as unknown[]:[]).slice(0,4)){const c=obj(raw);add("Effect change (reference)",join(c.key,c.type,c.value),"private");}}}
 const desc=read(s,"description","value");
 return {id:key,name,kind,visibility,fields,description:descriptionText(desc,false),publicDescription:visibility==="player"?descriptionText(desc,true):"",activities:activities(s,visibility,enhanced,complete)};
}
export function extractFoundryDetails(value:unknown,enhanced=false,complete=false,castingV3=false,excludeExecutable=false):SheetDetails{
 const o=obj(value),system=obj(o.system),attr=obj(system.attributes),traits=obj(system.traits),details=obj(system.details);
 const rawItems=Array.isArray(o.items)?o.items.slice(0,DETAIL_LIMITS.entries).filter(x=>!excludeExecutable||!isExecutableFoundryDocument(x)):[];
 const all=new Map<string,Record<string,unknown>>();
 for(const raw of rawItems){const x=obj(raw);if(idOk(x._id))all.set(x._id,x);}
 const entries=rawItems.map(x=>itemEntry(x,all,enhanced,complete,castingV3)).filter((x):x is DetailEntry=>x!==null);
 const sections:DetailSection[]=[];
 function section(id:string,title:string,visibility:DetailVisibility,fields:DetailField[],description="",publicDescription=""){
  if(fields.length||description||publicDescription)sections.push({id,title,visibility,fields,description,publicDescription});
 }
 const identity:DetailField[]=[];
 for(const [label,key] of [["Species","race"],["Background","background"]] as const){const linked=all.get(String(details[key]));if(linked)field(identity,label,linked.name,foundryItemVisibility(linked));}
 for(const entry of entries.filter(e=>e.kind==="class"||e.kind==="subclass"))field(identity,entry.kind==="class"?"Class":"Subclass",entry.name,entry.visibility);
 field(identity,"Alignment",details.alignment);field(identity,"Size",traits.size);field(identity,"XP",read(details,"xp","value"));
 for(const k of ["age","gender","height","weight","eyes","hair","skin","faith"])field(identity,k[0]!.toUpperCase()+k.slice(1),details[k],"private");
 section("identity","Identity","player",identity);
 const movement:DetailField[]=[];
 for(const [mode,speed] of Object.entries(obj(read(attr,"movement","speeds"))))field(movement,mode+" (stored)",join(speed,read(attr,"movement","units")));
 for(const [sense,distance] of Object.entries(obj(read(attr,"senses","ranges"))))field(movement,sense,join(distance,read(attr,"senses","units")));
 const species=all.get(String(details.race));if(species)for(const [mode,speed] of Object.entries(obj(read(species,"system","movement","speeds"))))field(movement,"Species base "+mode,join(speed,read(species,"system","movement","units"),read(species,"system","movement","units")?"":"(units not stored)"),foundryItemVisibility(species));
 field(movement,"Special senses",read(attr,"senses","special"));field(movement,"Hover",read(attr,"movement","hover"));
 section("movement","Movement and senses (stored)","player",movement);
 const proficiency:DetailField[]=[];
 for(const [label,key] of [["Languages","languages"],["Weapon training","weaponProf"],["Armor training","armorProf"],["Weapon mastery","weaponProf"]] as const){
  field(proficiency,label,key==="weaponProf"&&label==="Weapon mastery"?read(traits,key,"mastery","value"):read(traits,key,"value"));
  if(label!=="Weapon mastery")field(proficiency,label+" (custom)",read(traits,key,"custom"));
 }
 for(const [key,value] of Object.entries(obj(system.tools)))field(proficiency,"Tool: "+scalar(key).slice(0,128),join(read(value,"ability"),read(value,"value")));
 section("proficiencies","Proficiencies and languages","player",proficiency);
 const defenses:DetailField[]=[];
 for(const [label,key] of [["Damage immunities","di"],["Resistances","dr"],["Vulnerabilities","dv"],["Condition immunities","ci"]] as const){field(defenses,label,read(traits,key,"value"));field(defenses,label+" (custom)",read(traits,key,"custom"));}
 section("defenses","Defenses","player",defenses);
 const currency:DetailField[]=[];for(const k of ["pp","gp","ep","sp","cp"])field(currency,k.toUpperCase(),read(system,"currency",k));
 section("currency","Currency at import","player",currency);
 if(enhanced){const ancillary:DetailField[]=[];field(ancillary,"Attunement maximum",read(attr,"attunement","max"));field(ancillary,"Telepathy",join(read(traits,"languages","communication","telepathy","value"),read(traits,"languages","communication","telepathy","units")));field(ancillary,"Piety",read(attr,"piety","value"));section("ancillary","Other stored traits","player",ancillary);}
 const status:DetailField[]=[];field(status,"Exhaustion",attr.exhaustion);field(status,"Inspiration",attr.inspiration);field(status,"Death save successes",read(attr,"death","success"));field(status,"Death save failures",read(attr,"death","failure"));field(status,"Temporary maximum HP adjustment",read(attr,"hp","tempmax"));field(status,"Concentration limit",read(attr,"concentration","limit"));
 section("status","Imported status — reference only","player",status);
 const biography=descriptionText(read(details,"biography","value"),false),publicBio=descriptionText(read(details,"biography","public"),true);
 section("biography","Biography","private",[],biography);section("public-biography","Public biography","player",[],publicBio,publicBio);
 for(const k of ["appearance","trait","ideal","bond","flaw"]){const desc=descriptionText(details[k],false);section(k,k[0]!.toUpperCase()+k.slice(1),"private",[],desc);}
 const effects:DetailField[]=[];if(Array.isArray(o.effects))for(const e of o.effects.slice(0,DETAIL_LIMITS.fields)){const x=obj(e);field(effects,"Effect",join(x.name,x.disabled===true?"(disabled)":""),"private");}
 section("effects","Imported active effects — not executed","private",effects);
 const result:SheetDetails={version:1,sections,entries};
 // Bounded metadata is an additional projection of the retained original, never a replacement.
 const size=()=>new TextEncoder().encode(JSON.stringify(result)).length;
 if(size()>DETAIL_LIMITS.bytes){for(const e of entries){e.description="";e.publicDescription="";for(const a of e.activities){a.description="";a.publicDescription="";}}}
 if(size()>DETAIL_LIMITS.bytes){for(const s of sections){s.description="";s.publicDescription="";}}
 if(size()>DETAIL_LIMITS.bytes)throw Error("Character detail metadata exceeds budget; split or review source");
 if(entries.some(e=>!e.description&&read(all.get(e.id),"system","description","value")))sections.push({id:"detail-limit",title:"Description availability",visibility:"private",fields:[],description:"Some descriptions are omitted because of the display or metadata limit. Exact original remains available.",publicDescription:""});
 return result;
}

/** Targeted source view avoids dropping a description merely because the aggregate
 * normalized archive exceeded its bounded metadata budget. */
export function extractFoundryEntry(value:unknown,entryId:string,castingV3=false):DetailEntry|undefined{
 const items=obj(value).items;if(!Array.isArray(items))return undefined;
 const all=new Map<string,Record<string,unknown>>();for(const raw of items.slice(0,DETAIL_LIMITS.entries)){const x=obj(raw);if(idOk(x._id))all.set(x._id,x);}
 const raw=all.get(entryId);if(!raw)return undefined;
 const entry=itemEntry(raw,all,true,true,castingV3);if(!entry)return undefined;
 // Enrich only the targeted read; historical archived normalizations remain exact.
 if(entry.kind==="container"){
  const system=obj(obj(raw).system),capacity=obj(system.capacity);
  const count=capacity.count,weight=obj(capacity.weight),volume=obj(capacity.volume);
  if(typeof count==="number"&&Number.isFinite(count)&&count>=0)field(entry.fields,"Capacity (items)",count,entry.visibility);
  if(typeof weight.value==="number"&&Number.isFinite(weight.value)&&weight.value>=0)field(entry.fields,"Capacity (weight)",join(weight.value,weight.units),entry.visibility);
  if(typeof volume.value==="number"&&Number.isFinite(volume.value)&&volume.value>=0)field(entry.fields,"Capacity (volume)",join(volume.value,volume.units),entry.visibility);
 }
 return entry;
}

/** Recover only known biography sections omitted by the archive metadata budget.
 * Public requests never consult private biography or appearance values. */
export function extractFoundrySectionDescription(value:unknown,sectionId:string,owner:boolean,assignedPersonal=false):string|undefined{
 const details=obj(read(value,"system","details"));
 if(sectionId==="public-biography")return descriptionText(read(details,"biography","public"),true);
 if(!owner&&!assignedPersonal)return undefined;
 // Assigned players may read their own authored character narrative, but never
 // Foundry secret/hidden markup or unrelated private archive content.
 if(sectionId==="biography")return descriptionText(read(details,"biography","value"),assignedPersonal&&!owner);
 if(["appearance","trait","ideal","bond","flaw"].includes(sectionId))return descriptionText(details[sectionId],assignedPersonal&&!owner);
 return undefined;
}
