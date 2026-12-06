import {foundryHealth} from "./foundry-health.ts";
import {buildGameplayProfile} from "./gameplay-profile.ts";
import {buildInitiativeProfile} from "./initiative-profile.ts";
import {sourceNumericReferences,extendNumericFormulaPools} from "./formula-pools.ts";
import {buildMovementProfile} from "./movement-profile.ts";
import {buildFoundrySlots,effectiveFoundryClasses} from "./slot-profile.ts";
import {buildCheckProfile} from "./check-profile.ts";
import {foundryInitiativeBonus,foundryWalkingBaseline} from "./stat-baselines.ts";
import {minimalNativeDetails,emptyNativePlay} from "./native-view.ts";
import {DETAIL_LIMITS,type SheetDetails} from "./detail-contracts.ts";
import {withFoundryContainers} from "./containment.ts";
import {buildCombatProfile} from "./combat-profile.ts";
import {foundryPlay} from "./foundry-play.ts";
import {extendEquipmentBaselines} from "./foundry-combat.ts";
import {extendRecordedBaselines,addActivityPools} from "./foundry-baselines.ts";
import {extractFoundryDetails,foundryItemVisibility,foundryActivityVisibility,activityResourceId,isExecutableFoundryDocument} from "./foundry-details.ts";
import {parseStrictJson} from "../adventure/json.ts";
import {digestBytes} from "../adventure/zip.ts";
import {ABILITIES,SKILLS,CHARACTER_LIMITS,type CharacterRecord,type CharacterSource,type CharacterDiagnostic,type FoundryOptions,type Ability,type Proficiency,type Skill,type Progression,type Size,type ResourceInput,type ItemInput,type AttackInput,type SpellInput,type ClassInput,type Override,type ConditionInput} from "./contracts.ts";
import {object,exact,id,text,num,arr,invalid,validateCharacter} from "./validate.ts";
import {deriveCharacter} from "./rules.ts";
const encoder=new TextEncoder();
export function parseCharacterJson(bytes:Uint8Array,max:number=CHARACTER_LIMITS.file):unknown{
 if(bytes.byteLength===0||bytes.byteLength>max||bytes[0]===239&&bytes[1]===187&&bytes[2]===191)invalid("character","Invalid UTF-8 JSON size or BOM");
 const parsed=parseStrictJson(bytes,"character");const stack=[parsed];let nodes=0;
 while(stack.length){const v=stack.pop();if(++nodes>CHARACTER_LIMITS.nodes*(max>CHARACTER_LIMITS.file?32:1))invalid("character","JSON node budget exceeded");
 if(typeof v==="number"&&!Number.isFinite(v))invalid("character","Nonfinite number");
 if(v&&typeof v==="object"){if(Array.isArray(v)&&v.length>CHARACTER_LIMITS.array)invalid("character","JSON array budget exceeded");for(const [k,x] of Object.entries(v)){if(["__proto__","prototype","constructor"].includes(k))invalid("character","Unsafe object key");stack.push(x);}}
 }
 return parsed;
}
const obj=(v:unknown)=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const read=(v:unknown,...keys:string[]):unknown=>keys.reduce((a,k)=>obj(a)[k],v);
const abilities=(v:unknown):Ability|null=>ABILITIES.includes(v as Ability)?v as Ability:null;
const sizes:Record<string,Size>={tiny:"tiny",sm:"small",med:"medium",lg:"large",huge:"huge",grg:"gargantuan"};
const physical=new Set(["weapon","equipment","consumable","tool","loot","container","backpack"]);
function foundry(value:unknown,options:FoundryOptions,legacy=false,gameplay=false):{source:CharacterSource;diagnostics:CharacterDiagnostic[]}{
 const o=object(value,"foundry"),opt=exact(options,["id","revision","rules"],"foundry/options");if(opt.rules!=="2024")invalid("foundry/options/rules","Explicit D&D 2024 normalization required");
 const stats=object(o._stats,"foundry/_stats");if(o.type!=="character"||stats.coreVersion!=="14.371"||stats.systemId!=="dnd5e"||stats.systemVersion!=="6.1.2")invalid("foundry/_stats","Supported target is character actor, core 14.371 / dnd5e 6.1.2 only");
 const system=object(o.system,"foundry/system");const diagnostics:CharacterDiagnostic[]=[];
 const warn=(path:string,message:string)=>{if(diagnostics.length>=CHARACTER_LIMITS.entries)invalid("foundry","Diagnostic budget exceeded");diagnostics.push({severity:"warning",code:"FOUNDRY_PARTIAL",path,message});};
 const numeric=(v:unknown,p:string,min=0,max=1000000,integer=true):number|null=>{if(v===undefined||v===null){warn(p,"Missing stored value; provide native correction if required.");return null;}return num(v,p,min,max,integer);};
 const proficiency=(v:unknown,p:string):Proficiency|null=>{if(v===0||v===0.5||v===1||v===2)return v;if(v===undefined||v===null){warn(p,"Proficiency not stored");return null;}invalid(p,"Invalid proficiency");};
 // Only closed numeric literals, never expressions, roll data, or formulas.
 const literal=(v:unknown,min:number,max:number):number|null=>{
  if(typeof v==="number"&&Number.isSafeInteger(v)&&v>=min&&v<=max)return v;
  if(typeof v==="string"&&/^-?(0|[1-9][0-9]{0,6})$/.test(v)){const n=Number(v);if(n>=min&&n<=max)return n;}
  return null;
 };
 const emptyBonus=(v:unknown)=>v===undefined||v===null||v===""||v===0||v==="0";
 const plain=(v:unknown,p:string)=>text(v,p);
 const classes:ClassInput[]=[],items:ItemInput[]=[],attacks:AttackInput[]=[],spells:SpellInput[]=[],resources:ResourceInput[]=[],overrides:Record<string,Override>={};
 const armorRows:{kind:"light"|"medium"|"heavy";base:number;cap:number|null;bonus:number}[]=[],shields:(number|null)[]=[];
 const sourceItems=arr(o.items,"foundry/items");const ids=new Set<string>();
 for(const [index,raw] of sourceItems.entries()){
  const p="foundry/items/"+index,x=object(raw,p),sid=id(x._id,p+"/_id"),name=plain(x.name,p+"/name"),s=object(x.system,p+"/system");if(ids.has(sid))invalid(p,"Duplicate embedded item ID");ids.add(sid);
  if(x.type==="class"){const level=num(s.levels,p+"/system/levels",1,20),progress=read(s,"spellcasting","progression");let progression:Progression="unknown";if(progress==="none"||progress==="full"||progress==="third"||progress==="pact")progression=progress;else if(progress==="half-up"||progress==="half"){progression="half";if(progress==="half")warn(p+"/system/spellcasting/progression","Half progression normalized using explicitly selected 2024 rounding; review legacy progression.");}else warn(p+"/system/spellcasting/progression","Unknown progression retained in original.");const ability=abilities(read(s,"spellcasting","ability"));classes.push({id:sid,name,level,progression,ability});}
  else if(x.type==="spell"){spells.push({id:sid,name,level:num(s.level,p+"/system/level",0,9),classId:null,visibility:"player"});warn(p+"/system/sourceItem","Spell class association, preparation and activities require review.");}
  else if(physical.has(String(x.type))){
   const q=numeric(s.quantity,p+"/system/quantity");if(q===null){warn(p,"Physical item missing quantity; retained only in original.");continue;}
   const units=read(s,"weight","units"),weight=numeric(read(s,"weight","value"),p+"/system/weight/value",0,100000,false);
   const weightLb=weight!==null&&units==="lb"?weight:weight!==null&&units==="kg"?weight/0.45359237:null;if(weightLb===null)warn(p+"/system/weight","Unknown weight unit; encumbrance incomplete.");
   items.push({id:sid,name,quantity:q,weightLb,visibility:"player"});
   if(s.container)warn(p+"/system/container","Container-specific weight reductions not interpreted.");
   if(x.type==="weapon"){
    const wp=read(s,"type","value"),props=Array.isArray(s.properties)?s.properties:[],ability=props.includes("fin")?null:wp==="simpleM"||wp==="martialM"?"str":wp==="simpleR"||wp==="martialR"?"dex":null;
    const proficient=s.proficient===1?true:s.proficient===0?false:null;
    const magic=s.magicalBonus;const bonus=magic===""?0:typeof magic==="number"&&Number.isSafeInteger(magic)?magic:null;
    if(ability===null||proficient===null||bonus===null)warn(p,"Attack modifier requires explicit ability/proficiency/bonus; no activity formula evaluated.");
    attacks.push({id:sid,name,ability,proficient,bonus,itemId:sid,visibility:"player"});
   }
   if(x.type==="equipment"&&s.equipped===true){
    const type=read(s,"type","value"),base=read(s,"armor","value"),magical=read(s,"armor","magicalBonus");
    if(type==="shield"){
     if(legacy)shields.push(s.proficient===1&&magical===""?numeric(base,p+"/armor/value",0,20):s.proficient===0?0:null);
     else {
      const amount=literal(base,0,20);
      // The exact equipped item supplies the numeric equipment component, not a proof of armor training.
      if(amount===null||!emptyBonus(magical)){shields.push(null);warn(p+"/system/armor","Shield value or conditional magical bonus requires review; no expression evaluated.");}
      else if(s.proficient===0){shields.push(0);warn(p+"/system/proficient","Explicit lack of shield training: native contribution set to zero; review Foundry displayed AC.");}
      else if(s.proficient===1){shields.push(amount);}
      else{shields.push(null);warn(p+"/system/proficient","Equipped shield has stored base value "+amount+", but training is not stored. Enter reviewed Armor class correction; no shield contribution inferred.");}
     }
    }
    else if(type==="light"||type==="medium"||type==="heavy"){if((legacy?typeof base==="number"&&magical==="":literal(base,0,100)!==null&&emptyBonus(magical))){const cap=type==="medium"?numeric(read(s,"armor","dex"),p+"/armor/dex",0,10):null;if(type!=="medium"||cap!==null)armorRows.push({kind:type,base:legacy?num(base,p+"/armor/value",0,100):literal(base,0,100)!,cap,bonus:0});else warn(p,"Missing medium armor dex cap.");}else warn(p,"Armor formula or missing base not interpreted.");}
   }
  }else warn(p+"/type","Unsupported embedded item type; original retained.");
  if((physical.has(String(x.type))||x.type==="feat"||x.type==="spell")&&s.uses!==undefined){const uses=obj(s.uses),rawMax=uses.max;
   if(rawMax!==undefined&&rawMax!==null&&rawMax!==""){
    const max=legacy?(typeof rawMax==="string"&&/^(0|[1-9][0-9]{0,6})$/.test(rawMax)?num(Number(rawMax),p+"/uses/max",0,1000000):typeof rawMax==="number"?num(rawMax,p+"/uses/max",0,1000000):null):literal(rawMax,0,1000000);
    if(max===null)warn(p+"/uses/max","Formula-based maximum not evaluated.");
    else {const spent=legacy||uses.spent==null?numeric(uses.spent,p+"/uses/spent",0,max):literal(uses.spent,0,max);if(!legacy&&spent===null&&uses.spent!=null)warn(p+"/uses/spent","Unsupported spent counter; supply independently reviewed numeric maximum and current value.");if(spent!==null){const rec=Array.isArray(uses.recovery)?uses.recovery:[],reset=rec.length===1&&read(rec[0],"type")==="recoverAll"&&read(rec[0],"period")==="sr"?"short":rec.length===1&&read(rec[0],"type")==="recoverAll"&&read(rec[0],"period")==="lr"?"long":"none";if(rec.length&&reset==="none")warn(p+"/uses/recovery","Unsupported recovery; manage manually.");resources.push({id:"uses-"+sid,name,kind:"charge",max,current:max-spent,reset,visibility:"player"});}}
   }
  }
  if(Object.keys(obj(s.activities)).length||Array.isArray(x.effects)&&x.effects.length)warn(p+"/system/activities","Activities and effects are not executed; review derived statistics.");
 }
 for(const k of ["primary","secondary","tertiary"]){const v=read(system,"resources",k);if(v===undefined)continue;const x=obj(v);if(x.max===undefined||x.max===null||x.max===0)continue;const max=legacy?num(x.max,"foundry/resources/"+k+"/max",0,1000000):literal(x.max,0,1000000);if(max===null){warn("foundry/resources/"+k+"/max","Unsupported resource capacity; supply independently reviewed numeric values.");continue;}const current=legacy||x.value==null?numeric(x.value,"foundry/resources/"+k+"/value",0,max):literal(x.value,0,max);if(!legacy&&current===null&&x.value!=null)warn("foundry/resources/"+k+"/value","Unsupported current counter; supply independently reviewed numeric values.");if(current!==null)resources.push({id:"resource-"+k,name:typeof x.label==="string"&&x.label.trim()?plain(x.label,"foundry/resources/"+k+"/label"):k,kind:"custom",max,current,reset:x.sr===true?"short":x.lr===true?"long":"none",visibility:"player"});}
 const attr=object(system.attributes,"foundry/system/attributes"),hp=object(attr.hp,"foundry/system/attributes/hp");
 const scores=Object.fromEntries(ABILITIES.map(k=>[k,numeric(read(system,"abilities",k,"value"),"foundry/system/abilities/"+k+"/value",1,30)])) as Record<Ability,number|null>;
 const saves=Object.fromEntries(ABILITIES.map(k=>[k,proficiency(read(system,"abilities",k,"proficient"),"foundry/system/abilities/"+k+"/proficient")])) as Record<Ability,Proficiency|null>;
 const skills=Object.fromEntries((Object.keys(SKILLS) as Skill[]).map(k=>{const p="foundry/system/skills/"+k,selected=read(system,"skills",k,"ability"),v=proficiency(read(system,"skills",k,"value"),p+"/value");if(selected!==undefined&&selected!==null&&selected!==SKILLS[k]){warn(p+"/ability","Nonstandard skill ability is not normalized; supply a native skill override.");return [k,null];}const bonuses=read(system,"skills",k,"bonuses","check");if(bonuses!==undefined&&bonuses!==null&&bonuses!==""){warn(p+"/bonuses/check","Skill bonus expression not evaluated; supply a native skill override.");return [k,null];}return [k,v];})) as Record<Skill,Proficiency|null>;
 const acOverride=read(attr,"ac","override");if(acOverride!==undefined&&acOverride!==null)overrides.ac={value:num(acOverride,"foundry/system/attributes/ac/override",0,100),reason:"Explicit stored Foundry AC override"};
 let armor:CharacterSource["armor"]={kind:"unknown",base:null,abilities:[],dexCap:null,shield:null,bonus:0};
 const calcs=read(attr,"ac","calcs");
 const equippedShields=sourceItems.filter(v=>read(v,"type")==="equipment"&&read(v,"system","equipped")===true&&read(v,"system","type","value")==="shield").length;
 const shield=!legacy&&equippedShields!==shields.length?null:shields.length===0?0:shields.length===1?shields[0]!:null;
 const equippedArmor=sourceItems.filter(v=>read(v,"type")==="equipment"&&read(v,"system","equipped")===true&&["light","medium","heavy"].includes(String(read(v,"system","type","value"))));
 const equippedUnknown=legacy?equippedArmor.length>0&&armorRows.length!==1:equippedArmor.length>1||equippedArmor.length!==armorRows.length;
 if(Array.isArray(calcs)&&(legacy||calcs.includes(equippedArmor.length?"armored":"unarmored"))&&calcs.every(v=>v==="unarmored"||v==="armored")&&(legacy||read(attr,"ac","formulas")==null||Array.isArray(read(attr,"ac","formulas"))&&(read(attr,"ac","formulas") as unknown[]).length===0)&&!equippedUnknown&&armorRows.length<=1){const a=armorRows[0];armor=a?{kind:a.kind,base:a.base,abilities:a.kind==="heavy"?[]:["dex"],dexCap:a.cap,shield,bonus:a.bonus}:{kind:"unarmored",base:10,abilities:["dex"],dexCap:null,shield,bonus:0};}
 else warn("foundry/system/attributes/ac","AC alternatives/equipment not fully normalized; explicit native override may be needed.");
 const speed=legacy?read(attr,"movement","walk"):read(attr,"movement","speeds","walk")??read(attr,"movement","walk"),speedUnits=read(attr,"movement","units");
 const speedFt=legacy?(speedUnits==="ft"?numeric(speed,"foundry/system/attributes/movement/walk"):null):(speedUnits==="ft"?literal(speed,0,1000000):null);
 if(speedFt===null)warn("foundry/system/attributes/movement",legacy?"Movement missing or unsupported units; final speed requires review.":"No stored numeric walk speed in feet. Enter reviewed final Speed (ft) in Stat correction; species, effects and formulas are not evaluated.");
 if(!legacy){
  if(speedFt!==null)warn("foundry/system/attributes/movement","Stored walking speed is a baseline; verify prepared speed after effects.");
  if(acOverride===undefined||acOverride===null){if(armor.kind!=="unknown"&&armor.shield!==null)warn("foundry/system/attributes/ac","Armor is a stored equipment baseline, not final prepared AC. Verify training, conditional effects, magic and other modifiers; use Armor class correction if different.");else warn("foundry/system/attributes/ac","Final AC unresolved. Review equipped items and enter Armor class correction.");}
  if(hp.max===undefined||hp.max===null)warn("foundry/system/attributes/hp/max","Maximum HP is absent from stored actor data. Current HP is preserved; enter reviewed Maximum HP in a new native revision before playing.");
  if(typeof hp.tempmax==="number"&&hp.tempmax!==0)warn("foundry/system/attributes/hp/tempmax","Temporary maximum adjustment is not evaluated. Review effective maximum HP.");
  warn("foundry/system/attributes/init","Final initiative depends on roll configuration, proficiency, flags and effects. Enter reviewed Initiative correction; no default zero is assumed.");
 }
 if(Array.isArray(o.effects)&&o.effects.length)warn("foundry/effects","Active effects retained privately; not interpreted. Base derived values may differ from Foundry.");
 warn("foundry","Partial source-field import only: no active effects, formulas, applied rules, conditional bonuses, advancement, images, HTML, external links, or runtime-prepared values. Review all derived values; unknown original data remains private.");
 const reviewedHp=gameplay?foundryHealth(value):null;
 if(gameplay&&reviewedHp?.effective===null)warn("foundry/system/attributes/hp","Effective maximum HP unavailable or current exceeds known baseline; review maximum before play.");
 const native:CharacterSource={format:"session-companion-character",schemaVersion:1,system:"dnd-2024",id:id(opt.id,"foundry/options/id"),revision:id(opt.revision,"foundry/options/revision"),name:plain(o.name,"foundry/name"),classes,abilities:scores,saves,skills,armor,initiativeBonus:null,speedFt,size:sizes[String(read(system,"traits","size"))]??null,xp:numeric(read(system,"details","xp","value"),"foundry/system/details/xp/value"),hp:{max:reviewedHp?reviewedHp.effective:numeric(hp.max,"foundry/system/attributes/hp/max"),current:numeric(hp.value,"foundry/system/attributes/hp/value"),temp:numeric(hp.temp,"foundry/system/attributes/hp/temp")??0},items,attacks,spells,resources,conditions:[],slotCurrent:{},overrides,notes:""};
 const base=validateCharacter(native),derived=deriveCharacter(base);const recognizedPools=new Set<string>();for(const pool of derived.slots){const path=pool.kind==="pact"?"pact":"spell"+pool.level;recognizedPools.add(path);const v=read(system,"spells",path,"value"),override=read(system,"spells",path,"override");if(override!==null&&override!==undefined&&override!==pool.max)warn("foundry/system/spells/"+path+"/override","Custom slot maximum differs from supported rule; original retained.");if(v===undefined||v===null)warn("foundry/system/spells/"+path,"Current slot count absent; native initial capacity used, review before play.");else if(typeof v==="number"&&Number.isSafeInteger(v)&&v>=0&&v<=pool.max)native.slotCurrent[pool.id]=v;else warn("foundry/system/spells/"+path,"Slot count outside derived capacity; original retained, review before play.");}
 for(const [key,value] of Object.entries(obj(system.spells)))if(!recognizedPools.has(key)&&(read(value,"value")!==undefined&&read(value,"value")!==null&&read(value,"value")!==0||read(value,"override")!==undefined&&read(value,"override")!==null))warn("foundry/system/spells/"+key,"Stored pool not supported by derived progression; original retained.");
 return {source:validateCharacter(native),diagnostics};
}
const statusLabels:Readonly<Record<string,string>>={blinded:"Blinded",charmed:"Charmed",deafened:"Deafened",frightened:"Frightened",grappled:"Grappled",incapacitated:"Incapacitated",invisible:"Invisible",paralyzed:"Paralyzed",petrified:"Petrified",poisoned:"Poisoned",prone:"Prone",restrained:"Restrained",stunned:"Stunned",unconscious:"Unconscious"};
/** Only explicit, known actor status identities; no inferred condition or arbitrary effect names. */
function storedConditions(value:unknown,gameplay=false):ConditionInput[]{
 const out=new Map<string,ConditionInput>();const effects=obj(value).effects;if(!Array.isArray(effects))return [];
 for(const raw of effects){const e=obj(raw);if(e.disabled===true||e.isSuppressed===true||read(e,"duration","expired")===true||!Array.isArray(e.statuses))continue;
  const visibility=e.hidden===true||e.visibility==="private"||read(e,"flags","dnd5e","visibility")==="private"?"private":"player";
  for(const k of e.statuses){if(typeof k!=="string"||!Object.hasOwn(statusLabels,k)&&!(gameplay&&k==="antimagic"))continue;const key="status-"+k,old=out.get(key);if(!old||old.visibility==="private"&&visibility==="player")out.set(key,{id:key,name:k==="antimagic"?"Antimagic":statusLabels[k]!,visibility});}
 }
 return [...out.values()];
}
function completeFoundryDetails(raw:unknown,base:SheetDetails):SheetDetails{
 const fits=(v:SheetDetails)=>encoder.encode(JSON.stringify(v)).length<=DETAIL_LIMITS.bytes;
 const linked=withFoundryContainers(raw,base),details=fits(linked)?linked:base,walking=foundryWalkingBaseline(raw);
 if(walking&&details.sections.length<DETAIL_LIMITS.sections&&!details.sections.some(s=>s.id==="walking-baseline")){
  const result:SheetDetails={...details,sections:[...details.sections,{id:"walking-baseline",title:"Walking speed baseline",visibility:"player",fields:[{label:"Numeric source baseline",value:String(walking.value)+(walking.units?" "+walking.units:" (unit not stored)"),visibility:"player"}],description:"This baseline includes supported fixed movement bonuses, not situational effects or armor/condition reductions. Review the final walking speed.",publicDescription:"This baseline is not the final effective walking speed."}]};
  if(fits(result))return result;
 }return details;
}
function completeFoundryStats(raw:unknown,source:CharacterSource):CharacterSource{
 const walking=foundryWalkingBaseline(raw),initiative=foundryInitiativeBonus(raw,source.classes.reduce((n,c)=>n+c.level,0));
 return {...source,initiativeBonus:source.initiativeBonus??initiative,speedFt:walking?.units==="ft"?walking.value:source.speedFt};
}

export async function importCharacterBytes(bytes:Uint8Array,options?:FoundryOptions,normalization:"complete-gameplay-v4"|"complete-gameplay-v3"|"complete-gameplay-v2"|"complete-gameplay"|"complete-effects"|"complete-movement"|"complete-slots"|"complete-checks"|"complete"|"play"|"extended"|"current"|"legacy"="complete-gameplay-v4"):Promise<CharacterRecord>{
 const hardened=normalization==="complete-gameplay-v4",castingV3=hardened||normalization==="complete-gameplay-v3",currentGameplay=castingV3||normalization==="complete-gameplay-v2";if(currentGameplay)normalization="complete-gameplay";
 const parsed=parseCharacterJson(bytes),original=new TextDecoder("utf-8",{fatal:true}).decode(bytes),sourceObject=object(parsed,"character");const digest=await digestBytes(bytes);
 // Retain original byte identity and item indices for diagnostics, while
 // preventing executable embedded documents from reaching gameplay extraction.
 const value=hardened&&sourceObject.format!=="session-companion-character"&&Array.isArray(sourceObject.items)?{...sourceObject,items:sourceObject.items.map(item=>isExecutableFoundryDocument(item)?{_id:read(item,"_id"),name:"Unsupported embedded document",type:"macro",system:{}}:item)}:parsed,o=object(value,"character");
 if(o.format==="session-companion-character"){const source=validateCharacter(value);deriveCharacter(source);return {source,digest,original,origin:"native",diagnostics:[]};}
 if(!options)invalid("foundry/options","Foundry import requires explicit archive identity, revision and rules version");
 const {source:base,diagnostics}=foundry(value,options,normalization==="legacy",normalization==="complete-gameplay");
 let source=base;
 const complete=normalization==="complete"||normalization==="complete-checks"||normalization==="complete-slots"||normalization==="complete-movement"||(normalization==="complete-effects"||normalization==="complete-gameplay");
 if(normalization==="extended"||normalization==="play"||complete){
  const enhanced=normalization!=="extended",details=extractFoundryDetails(value,enhanced,complete,castingV3,hardened),baseline=extendRecordedBaselines(value,base,diagnostics,currentGameplay,castingV3),extended=enhanced?extendEquipmentBaselines(value,addActivityPools(value,baseline,diagnostics,complete),diagnostics):baseline;
  const hidden=new Set(arr(o.items,"foundry/items").filter(x=>foundryItemVisibility(x)==="private").map(x=>read(x,"_id")));
  source=validateCharacter({...extended,schemaVersion:2,details,items:extended.items.map(i=>hidden.has(i.id)?{...i,visibility:"private"}:i),spells:extended.spells.map(i=>hidden.has(i.id)?{...i,visibility:"private"}:i),attacks:extended.attacks.map(i=>hidden.has(i.id)||hidden.has(i.itemId)?{...i,visibility:"private"}:i),resources:extended.resources.map(i=>i.id.startsWith("uses-")&&hidden.has(i.id.slice(5))?{...i,visibility:"private"}:i)});
  if(enhanced)source=validateCharacter({...source,play:foundryPlay(value,source,castingV3)});
  if(complete){
   const stats=completeFoundryStats(value,source);
   source=validateCharacter({...stats,details:completeFoundryDetails(value,details),conditions:storedConditions(value,normalization==="complete-gameplay"),combat:buildCombatProfile(value,source.abilities,new Set(source.items.map(i=>i.id))),...((normalization==="complete-checks"||normalization==="complete-slots"||normalization==="complete-movement"||(normalization==="complete-effects"||normalization==="complete-gameplay"))?{checks:buildCheckProfile(value)}:{})});
   const general=diagnostics.find(d=>d.path==="foundry");if(general)general.message="Supported source-backed equipment, transferred numeric modifiers, statuses, initiative, resources and sheet metadata retained. Unknown units, conditional effects and arbitrary expressions require review.";
   if(stats.initiativeBonus!==null)for(let i=diagnostics.length-1;i>=0;i--)if(diagnostics[i]!.path==="foundry/system/attributes/init")diagnostics.splice(i,1);
   if(normalization==="complete-slots"||normalization==="complete-movement"||(normalization==="complete-effects"||normalization==="complete-gameplay")){
    const classes=effectiveFoundryClasses(value,source.classes);
    // Previous slot diagnostics referred to a different derived progression.
    for(let i=diagnostics.length-1;i>=0;i--)if(diagnostics[i]!.path.startsWith("foundry/system/spells/"))diagnostics.splice(i,1);
    const slotProfile=buildFoundrySlots(value,classes,diagnostics);
    source=validateCharacter({...source,classes,slotCurrent:{},slotProfile,...((normalization==="complete-movement"||(normalization==="complete-effects"||normalization==="complete-gameplay"))?{movementProfile:buildMovementProfile(value,new Set(source.items.map(i=>i.id)))}:{})});
   }
   if((normalization==="complete-effects"||normalization==="complete-gameplay")){
    const initiativeProfile=buildInitiativeProfile(value,source),checks=buildCheckProfile(value,sourceNumericReferences(source));
    source=validateCharacter({...extendNumericFormulaPools(value,source,diagnostics),initiativeProfile,checks,reviewedModifiers:{version:1,rules:[]}});
    if(initiativeProfile.ability!==null&&initiativeProfile.training!==null&&initiativeProfile.bonus!==null&&!initiativeProfile.unresolved)for(let i=diagnostics.length-1;i>=0;i--)if(diagnostics[i]!.path==="foundry/system/attributes/init")diagnostics.splice(i,1);
   }
   if(normalization==="complete-gameplay"){
    const effects=obj(value).effects,play=source.play;
    // Foundry records concentration on actor ActiveEffects, not in the derived attribute.
    const concentration=Array.isArray(effects)?effects.some(e=>read(e,"disabled")!==true&&read(e,"isSuppressed")!==true&&read(e,"duration","expired")!==true&&Array.isArray(read(e,"statuses"))&&(read(e,"statuses") as unknown[]).includes("concentrating")):null;
    source=validateCharacter({...source,...(play&&play.concentration===null&&concentration!==null?{play:{...play,concentration}}:{}),gameplay:buildGameplayProfile(value,source,currentGameplay,castingV3)});
    if(currentGameplay&&source.gameplay?.recovery?.length){
     const restored=new Set(source.gameplay.recovery.map(r=>r.poolId));
     const items=arr(obj(value).items,"foundry/items");
     for(let i=diagnostics.length-1;i>=0;i--){const match=/^foundry\/items\/(\d+)\/uses\/recovery$/.exec(diagnostics[i]!.path);if(match&&restored.has("uses-"+String(read(items[Number(match[1])],"_id"))))diagnostics.splice(i,1);}
    }
    if(currentGameplay&&source.hp.max!==null){
     for(let i=diagnostics.length-1;i>=0;i--)if(["foundry/system/attributes/hp/max","foundry/system/attributes/hp/tempmax"].includes(diagnostics[i]!.path))diagnostics.splice(i,1);
     const hp=obj(read(value,"system","attributes","hp"));
     if((hp.max==null||hp.tempmax!=null&&hp.tempmax!==0)&&diagnostics.length<CHARACTER_LIMITS.entries)diagnostics.push({severity:"warning",code:"FOUNDRY_REVIEW_BASELINE",path:"foundry/system/attributes/hp",message:"Effective maximum HP normalized from stored base or recorded advancement and signed maximum adjustment. Verify runtime/module effects."});
    }
   }
   if(source.checks){for(let i=diagnostics.length-1;i>=0;i--){const m=/^foundry\/system\/skills\/([a-z]+)\/(ability|bonuses\/check)$/.exec(diagnostics[i]!.path);const term=m?source.checks.skills[m[1] as Skill]:undefined;if(term&&term.ability!==null&&term.training!==null&&term.bonus!==null)diagnostics.splice(i,1);}}
  }
 }
 deriveCharacter(source);return {source,digest,original,origin:"foundry",diagnostics};
}
/** Present actionable categories while retaining exact per-field warnings and original bytes. */
export function groupCharacterDiagnostics(diagnostics:readonly CharacterDiagnostic[]):{id:string;label:string;action:string;warnings:CharacterDiagnostic[]}[]{
 const groups=[
  {id:"vitals",label:"Core statistics",action:"Review Maximum HP, Armor class, Initiative and Speed in Stat correction; preserve current HP.",match:/\/attributes\/|\/hp\b/},
  {id:"checks",label:"Abilities and checks",action:"Review nonstandard abilities, proficiency and explicit numeric modifiers.",match:/\/abilities\/|\/skills\//},
  {id:"resources",label:"Resources and spell slots",action:"Review uses maximum and spent, reset and slots; enter native numeric values where needed.",match:/\/uses\/|\/resources\/|\/spells\//},
  {id:"equipment",label:"Equipment, attacks and spells",action:"Review equipment baseline, item weight, attacks and class associations.",match:/\/items\//},
  {id:"other",label:"Unsupported source or effects",action:"Review original privately; effects, activities, formulas and macros are never executed.",match:/.*/}
 ];
 return groups.map(({id,label,action})=>({id,label,action,warnings:diagnostics.filter(w=>groups.find(g=>g.match.test(w.path))?.id===id)})).filter(g=>g.warnings.length);
}
/** Only omitted pools, not recovery warnings for pools already imported. One prompt per source pool. */
/** Resolve missing pools by their real source identity, never by a user-entered name.
 * A reviewed resource retains the same stable ID used by normal import and sheet controls.
 */
function resourceTarget(record:CharacterRecord,items:unknown[],path:string):Pick<ResourceInput,"id"|"kind"|"visibility">|undefined{
 const source=characterViewSource(record);
 const actor=/^foundry\/resources\/(primary|secondary|tertiary)\/(max|value)$/.exec(path);
 if(actor)return {id:"resource-"+actor[1],kind:"custom",visibility:"player"};
 const item=/^foundry\/items\/(\d+)\/uses\/(max|spent)$/.exec(path);
 const activity=/^foundry\/items\/(\d+)\/activities\/([A-Za-z0-9_-]+)\/uses$/.exec(path);
 const index=item?.[1]??activity?.[1];if(index===undefined)return undefined;
 const raw=obj(items[Number(index)]),key=raw._id;if(typeof key!=="string"||!validReviewId(key))return undefined;
 const entry=source.details?.entries.find(e=>e.id===key);
 const hidden=foundryItemVisibility(raw)==="private"||entry?.visibility==="private"||source.items.some(i=>i.id===key&&i.visibility==="private")||source.spells.some(i=>i.id===key&&i.visibility==="private")||source.attacks.some(i=>i.id===key&&i.visibility==="private")||source.resources.some(r=>r.id==="uses-"+key&&r.visibility==="private");
 const visibility=hidden?"private":"player";
 if(item){const id="uses-"+key;return validReviewId(id)?{id,kind:"charge",visibility}:undefined;}
 const aid=activity![2]!,rows=Object.entries(obj(read(raw,"system","activities"))).filter(([k,a])=>(obj(a)._id??k)===aid);
 if(rows.length!==1)return undefined;
 const id=activityResourceId(key,aid);if(!id)return undefined;
 const detail=entry?.activities.find(a=>a.id===aid);
 return {id,kind:"charge",visibility:detail?.visibility==="private"?"private":foundryActivityVisibility(rows[0]![1],visibility,true)};
}
const validReviewId=(v:string)=>/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!["__proto__","prototype","constructor"].includes(v);
const reviewItemCache=new WeakMap<CharacterRecord,unknown[]>();
function reviewItems(record:CharacterRecord):unknown[]{if(record.origin!=="foundry")return [];const cached=reviewItemCache.get(record);if(cached)return cached;let items:unknown[]=[];try{items=arr(obj(parseCharacterJson(encoder.encode(record.original))).items,"foundry/items");}catch{/* unresolved source is not repairable */}reviewItemCache.set(record,items);return items;}
export function resourceReviewTarget(record:CharacterRecord,path:string):Pick<ResourceInput,"id"|"kind"|"visibility">|undefined{
 if(record.origin!=="foundry"||!record.diagnostics.some(d=>d.path===path))return undefined;
 return resourceTarget(record,reviewItems(record),path);
}
export function resourceReviewDiagnostics(record:CharacterRecord):CharacterDiagnostic[]{
 const result:CharacterDiagnostic[]=[],seen=new Set(characterViewSource(record).resources.map(r=>r.id)),items=reviewItems(record);
 if(record.origin!=="foundry")return result;
 for(const d of record.diagnostics){const pool=resourceTarget(record,items,d.path);if(pool&&!seen.has(pool.id)){seen.add(pool.id);result.push(d);}}
 return result;
}
export const nativeBytes=(source:CharacterSource)=>encoder.encode(JSON.stringify(validateCharacter(source),null,2)+"\n");
export const originalBytes=(record:CharacterRecord)=>encoder.encode(record.original);

/** Same original on an older immutable revision is a reimport, not an implicit migration. */
export function sameCharacterImport(old:CharacterRecord,next:CharacterRecord):boolean{
 if(old.digest!==next.digest||old.origin!==next.origin)return false;
 if(JSON.stringify(old.source)===JSON.stringify(next.source))return true;
 return old.origin==="foundry"&&(old.source.schemaVersion===1||old.source.schemaVersion===2&&(!old.source.play||!old.source.combat&&!!next.source.combat||!old.source.checks&&!!next.source.checks||!old.source.slotProfile&&!!next.source.slotProfile||!old.source.movementProfile&&!!next.source.movementProfile||!old.source.reviewedModifiers&&!!next.source.reviewedModifiers||!old.source.gameplay&&!!next.source.gameplay||old.source.gameplay!==undefined&&next.source.gameplay!==undefined&&old.source.gameplay.version<next.source.gameplay.version))&&next.source.schemaVersion===2&&old.source.id===next.source.id&&old.source.revision===next.source.revision&&old.original===next.original;
}

/** Non-destructive read adapter for legacy Foundry archives. Native v1 has no extra metadata. */
const detailCache=new WeakMap<CharacterRecord,import("./detail-contracts.ts").SheetDetails|null>();
export function characterDetails(record:CharacterRecord):import("./detail-contracts.ts").SheetDetails|undefined{
 if(record.origin!=="foundry"||record.source.combat&&record.source.play){if(record.source.details)return record.source.details;const cached=detailCache.get(record);if(cached)return cached;const details=minimalNativeDetails(record.source);detailCache.set(record,details);return details;}
 const cached=detailCache.get(record);if(cached!==undefined)return cached??undefined;
 try{const raw=parseCharacterJson(encoder.encode(record.original)),details=completeFoundryDetails(raw,extractFoundryDetails(raw,true,true));detailCache.set(record,details);return details;}
 catch{detailCache.set(record,record.source.details??null);return record.source.details;}
}


/** A read-time view of an older immutable Foundry revision. Source bytes/digest/revision stay unchanged.
 * Only deterministic supported additions are recovered; existing source corrections win.
 */
const viewCache=new WeakMap<CharacterRecord,CharacterSource>();
export function characterViewSource(record:CharacterRecord):CharacterSource{
 const original=record.source;if(original.combat&&original.play||record.origin==="native"&&original.play)return original;
 const cached=viewCache.get(record);if(cached)return cached;
 if(record.origin==="native"){try{const view=validateCharacter({...original,schemaVersion:2,details:characterDetails(record),play:emptyNativePlay()});viewCache.set(record,view);return view;}catch{viewCache.set(record,original);return original;}}
 try{
  const raw=parseCharacterJson(encoder.encode(record.original)),details=characterDetails(record);
  const addStats=(source:CharacterSource)=>completeFoundryStats(raw,source);
  if(original.play&&original.schemaVersion===2){const enriched=validateCharacter({...addStats(original),...(details?{details}:{}),combat:buildCombatProfile(raw,original.abilities,new Set(original.items.map(i=>i.id)))});viewCache.set(record,enriched);return enriched;}
  if(!details)return original;
  const extended=extendEquipmentBaselines(raw,addActivityPools(raw,extendRecordedBaselines(raw,original,[]),[],true),[]);
  const hidden=new Set(details.entries.filter(e=>e.visibility==="private").map(e=>e.id));
  const source=validateCharacter({...extended,schemaVersion:2,details,items:extended.items.map(i=>hidden.has(i.id)?{...i,visibility:"private"}:i),spells:extended.spells.map(i=>hidden.has(i.id)?{...i,visibility:"private"}:i),attacks:extended.attacks.map(i=>hidden.has(i.id)||i.itemId!==null&&hidden.has(i.itemId)?{...i,visibility:"private"}:i),resources:extended.resources.map(i=>i.id.startsWith("uses-")&&hidden.has(i.id.slice(5))?{...i,visibility:"private"}:i)});
  const normalized=validateCharacter({...addStats(source),play:foundryPlay(raw,source),combat:buildCombatProfile(raw,source.abilities,new Set(source.items.map(i=>i.id)))});
  deriveCharacter(normalized);viewCache.set(record,normalized);return normalized;
 }catch{viewCache.set(record,original);return original;}
}
