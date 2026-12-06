import {ABILITIES,SKILLS,type Ability,type Skill,type CharacterSource,type CharacterSession,type DerivedCharacter,type Stat,type Proficiency,type SessionResource,type CharacterDiagnostic} from "./contracts.ts";
import {reviewedTerms} from "./reviewed-modifiers.ts";
import {MOVEMENT_MODES,evaluateMovement} from "./movement-profile.ts";
import {sessionSlots,slotId} from "./slot-profile.ts";
import type {CheckTerm} from "./check-profile.ts";
import {evaluateCombat} from "./combat-profile.ts";
import {invalid} from "./validate.ts";
const XP=[0,300,900,2700,6500,14000,23000,34000,48000,64000,85000,100000,120000,140000,165000,195000,225000,265000,305000,355000];
const SLOTS=[[],[2],[3],[4,2],[4,3],[4,3,2],[4,3,3],[4,3,3,1],[4,3,3,2],[4,3,3,3,1],[4,3,3,3,2],[4,3,3,3,2,1],[4,3,3,3,2,1],[4,3,3,3,2,1,1],[4,3,3,3,2,1,1],[4,3,3,3,2,1,1,1],[4,3,3,3,2,1,1,1],[4,3,3,3,2,1,1,1,1],[4,3,3,3,3,1,1,1,1],[4,3,3,3,3,2,1,1,1],[4,3,3,3,3,2,2,1,1]];
const stat=(value:number|null,status:Stat["status"],reason:string,terms:Stat["terms"]=[]):Stat=>({value,status,reason,terms});
const missing=(reason:string)=>stat(null,"missing",reason);
const unsupported=(reason:string)=>stat(null,"unsupported",reason);
const imported=(value:number|null,reason:string)=>value===null?missing(reason):stat(value,"imported",reason,[{label:"Source",value}]);
function sum(terms:{label:string;value:number|null}[],reason:string):Stat{if(terms.some(t=>t.value===null))return missing(reason+": missing input");const resolved=terms as {label:string;value:number}[];return stat(resolved.reduce((n,t)=>n+t.value,0),"derived",reason,resolved);}
export function abilityModifier(score:number):number{return Math.floor((score-10)/2);}
export function proficiencyBonus(level:number):number{return 2+Math.floor((level-1)/4);}
export function deriveCharacter(source:CharacterSource,session?:CharacterSession):DerivedCharacter{
 const diagnostics:CharacterDiagnostic[]=[];
 const exhaustion=(session?.play??source.play)?.exhaustion,rollPenalty=exhaustion==null?0:-2*exhaustion;
 const roll=(base:Stat):Stat=>base.value===null||rollPenalty===0?base:stat(base.value+rollPenalty,"derived",base.reason+"; D&D 2024 exhaustion penalty",[...base.terms,{label:"Exhaustion",value:rollPenalty}]);
 const warn=(path:string,message:string)=>diagnostics.push({severity:"warning",code:"RULE_UNSUPPORTED",path,message});
 const reviewed=reviewedTerms(source,session);
 const adjusted=(key:string,s:Stat):Stat=>{
  const r=reviewed.get(key);if(!r)return s;
  if(r.unknown){warn("modifier/"+key,"Reviewed conditional modifier requires known play state.");return stat(null,"unsupported",s.reason+"; unresolved reviewed modifier",s.terms);}
  if(s.value===null)return s;
  const value=s.value+r.terms.reduce((n,t)=>n+t.value,0);
  if(!Number.isFinite(value)||value< -100000||value>1000000||(["ac","proficiency","speed","capacityLb"].includes(key)&&value<0)){warn("modifier/"+key,"Reviewed modifier outside supported bounds.");return unsupported("Reviewed total outside supported bounds");}
  return stat(value,"derived",s.reason+"; reviewed modifiers",[...s.terms,...r.terms]);
 };
 const override=(key:string,s:Stat)=>{const base=adjusted(key,s),o=source.overrides[key];return o?stat(o.value,"override",o.reason,[...base.terms,{label:"Explicit override",value:o.value}]):base;};
 const total=source.classes.reduce((n,c)=>n+c.level,0),level=total?stat(total,"derived","Sum of class levels",source.classes.map(c=>({label:c.name,value:c.level}))):missing("No class levels supplied");
 const proficiency=override("proficiency",total?stat(proficiencyBonus(total),"derived","Total character level, SRD advancement table",[{label:"Level",value:total}]):missing("Level required"));
 const abilities=Object.fromEntries(ABILITIES.map(k=>[k,override("ability:"+k,source.abilities[k]===null?missing("Ability score not supplied"):stat(abilityModifier(source.abilities[k]),"derived","floor((score - 10) / 2)",[{label:"Score",value:source.abilities[k]}]))])) as Record<Ability,Stat>;
 function check(k:Ability,p:Proficiency|null):Stat{return p===null?missing("Proficiency not supplied"):sum([{label:"Ability modifier",value:abilities[k].value},{label:"Proficiency contribution",value:p===0?0:proficiency.value===null?null:Math.floor(p*proficiency.value)}],"Ability plus proficiency");}
 const profile=source.checks;
 const profCheck=(term:CheckTerm,additional:number|null=0):Stat=>term.ability===null?missing("Check ability unavailable"):term.training===null?missing("Check training unavailable"):sum([{label:"Ability modifier",value:abilities[term.ability].value},{label:"Proficiency contribution",value:term.training===0?0:proficiency.value===null?null:Math.floor(term.training*proficiency.value)},{label:"Stored numeric check bonus",value:term.bonus},{label:"Other supported bonus",value:additional}],"Source-backed check");
 if(profile?.unresolved)warn("checks","Some stored check terms require review. Arbitrary formulas and situational advantage are not evaluated.");
 const currentConditions=session?.conditions??source.conditions;
 const hasAntimagic=(conditions:CharacterSource["conditions"])=>conditions.some(c=>c.id==="status-antimagic"||c.name.trim().toLowerCase()==="antimagic");
 const liveAntimagic=source.gameplay?hasAntimagic(currentConditions):undefined;
 const combat=source.combat?evaluateCombat(liveAntimagic===undefined?source.combat:{...source.combat,antimagic:liveAntimagic||source.combat.antimagic&&!hasAntimagic(source.conditions)},session?.play?.gear??source.play?.gear??[],session?.inventory??Object.fromEntries(source.items.map(i=>[i.id,i.quantity])),abilities.dex.value):undefined;
 if(combat?.unresolved)warn("effects","Some AC or saving throw effect terms are not supported. Verify the shown numeric baseline.");
 const saves=Object.fromEntries(ABILITIES.map(k=>{const base=profile?profCheck(profile.saves[k]):check(k,source.saves[k]);return [k,override("save:"+k,roll(combat&&base.value!==null?sum([...base.terms,{label:"Supported transferred effects",value:combat.saveBonus}],"Ability, proficiency and supported transferred effects"):base))];})) as Record<Ability,Stat>;
 const skills=Object.fromEntries((Object.keys(SKILLS) as Skill[]).map(k=>[k,override("skill:"+k,roll(profile?profCheck(profile.skills[k]):check(SKILLS[k],source.skills[k])))])) as Record<Skill,Stat>;
 const a=source.armor;const ac=override("ac",combat?(combat.ac===null?unsupported("Equipped armor calculation unresolved"):stat(combat.ac,"derived","Current equipped armor and shield, supported additive transferred effects; unsupported effects require review",[{label:"Equipment and ability",value:combat.ac-combat.acBonus},{label:"Supported transferred effects",value:combat.acBonus}])):a.kind==="unknown"?unsupported("Armor calculation not normalized"):sum([{label:"Chosen base AC",value:a.base},...a.abilities.map(k=>({label:k.toUpperCase()+" modifier",value:k==="dex"&&a.dexCap!==null&&abilities[k].value!==null?Math.min(a.dexCap,abilities[k].value):abilities[k].value})),{label:"Shield",value:a.shield},{label:"Explicit bonus",value:a.bonus}],"Single selected AC formula"));
 const init=source.initiativeProfile;
 if(init?.unresolved)warn("initiative","Initiative baseline excludes unsupported conditional rules or effects. Review the modifier or final override.");
 const initiative=override("initiative",roll(init?(init.ability===null||init.training===null?missing("Initiative ability or proficiency unavailable"):sum([{label:init.ability.toUpperCase()+" modifier",value:abilities[init.ability].value},{label:"Initiative proficiency",value:init.training===0?0:proficiency.value},{label:"Stored initiative/check bonuses",value:init.bonus}],"Source-backed initiative modifier")):sum([{label:"DEX modifier",value:abilities.dex.value},{label:"Explicit bonus",value:source.initiativeBonus}],"Initiative modifier")));
 const sizeFactor=source.size===null?null:({tiny:0.5,small:1,medium:1,large:2,huge:4,gargantuan:8} as const)[source.size];
 const capacityLb=override("capacityLb",source.abilities.str===null||sizeFactor===null?missing("Strength score and size required"):stat(source.abilities.str*15*sizeFactor,"derived","Strength × 15 lb × size multiplier",[{label:"Strength",value:source.abilities.str},{label:"Size multiplier",value:sizeFactor}]));
 const weightTerms=source.items.map(i=>{const quantity=session?.inventory[i.id]??i.quantity;return {label:i.name,value:source.gameplay&&quantity===0?0:i.weightLb===null?null:i.weightLb*quantity};});
 const weightLb=override("weightLb",sum(weightTerms,"Declared inventory weight; coins/containers not inferred"));
 const attacks=source.attacks.map(a=>({id:a.id,name:a.name,bonus:override("attack:"+a.id,roll(a.ability===null||a.proficient===null?missing("Attack ability and proficiency required"):sum([{label:"Ability modifier",value:abilities[a.ability].value},{label:"Proficiency",value:a.proficient?proficiency.value:0},{label:"Current supported weapon bonus",value:a.itemId&&combat?.attackBonuses.has(a.itemId)?combat.attackBonuses.get(a.itemId)!:a.bonus},...(profile?[{label:"Stored ability attack bonus",value:profile.attacks[a.ability]}]:[])],"Attack modifier only")))}));
 const spellcasting=source.classes.filter(c=>c.progression!=="none").map(c=>{const base=c.ability===null?missing("Class casting ability required"):sum([{label:"Casting ability",value:abilities[c.ability].value},{label:"Proficiency",value:proficiency.value}],"Spellcasting basis");const attack=c.ability!==null&&profile&&base.value!==null?sum([...base.terms,{label:"Stored ability attack bonus",value:profile.attacks[c.ability]}],"Spell attack modifier"):base;return {classId:c.id,attack:override("spellAttack:"+c.id,roll(attack)),dc:override("spellDC:"+c.id,base.value===null?missing("Casting ability/proficiency required"):sum([{label:"Base DC",value:8},...base.terms,...(profile?[{label:"Stored spell DC bonus",value:profile.spellDc}]:[])],"Spell save DC"))};});
 const slots:SessionResource[]=source.slotProfile?sessionSlots(source.slotProfile):[];
 if(source.slotProfile){for(const p of source.slotProfile.pools)if(p.max===null||p.current===null)warn("slotProfile/"+slotId(p),"Slot values incomplete. Review source slot correction before tracking this pool.");}
 else {
 const slot=(kind:"slot"|"pact",level:number,max:number)=>{const id=kind+"-"+level;const current=source.slotCurrent[id]??max;if(current>max)invalid("character/slotCurrent/"+id,"Current exceeds derived capacity");slots.push({id,name:kind==="pact"?"Pact slot "+level:"Spell slot "+level,kind,level,max,current,reset:kind==="pact"?"short":"long",visibility:"player"});};
 const casters=source.classes.filter(c=>c.progression==="full"||c.progression==="half"||c.progression==="third");
 if(source.classes.some(c=>c.progression==="unknown"))warn("classes","Unknown progression: ordinary slot calculation suppressed.");
 else if(casters.length===1&&casters[0]!.progression==="third")warn("classes","Single-class one-third progression requires class-specific table; not inferred.");
 else {const effective=casters.reduce((n,c)=>n+(c.progression==="full"?c.level:c.progression==="half"?Math.ceil(c.level/2):Math.floor(c.level/3)),0);for(const [i,n] of (SLOTS[effective]??[]).entries())if(n)slot("slot",i+1,n);}
 const pact=source.classes.find(c=>c.progression==="pact");if(pact){const l=pact.level;slot("pact",Math.min(5,Math.ceil(l/2)),l===1?1:l<=10?2:l<=16?3:4);}
 for(const key of Object.keys(source.slotCurrent))if(!slots.some(s=>s.id===key))invalid("character/slotCurrent/"+key,"No supported derived slot pool");
 }
 if(total&&source.xp!==null&&source.xp<XP[total-1]!)warn("xp","XP below declared level; level is not changed.");
 const nextXp=total===20?stat(null,"derived","Maximum supported level"):total?stat(XP[total]??null,"derived","XP threshold for next declared level"):missing("Level required");
 let movement=source.movementProfile?evaluateMovement(liveAntimagic===undefined?source.movementProfile:{...source.movementProfile,antimagic:liveAntimagic||source.movementProfile.antimagic&&!hasAntimagic(source.conditions)},session?.play?.gear??source.play?.gear??[],session?.inventory??Object.fromEntries(source.items.map(i=>[i.id,i.quantity])),session?.conditions??source.conditions,exhaustion??null,source.abilities.str):undefined;
 if(movement&&source.reviewedModifiers){const initial=movement;let unresolved=initial.unresolved;
  const speeds=Object.fromEntries(MOVEMENT_MODES.map(k=>{const original=initial.speeds[k],r=reviewed.get("movement:"+k);
   if(!r)return [k,original];if(r.unknown||original===null){unresolved=true;return [k,null];}
   // A stopped mode remains stopped; a modifier cannot grant a new speed.
   if(original===0)return [k,0];const value=Math.max(0,original+r.terms.reduce((n,t)=>n+t.value,0));if(value>1000000){unresolved=true;return [k,null];}return [k,value];
  })) as typeof initial.speeds;
  movement={...initial,speeds,unresolved};
 }
 if(movement?.unresolved)warn("movement","Some movement inputs or conditional modifiers remain unresolved. Review source units, armor and effects.");
 const checks:DerivedCharacter["checks"]=profile?{
  abilities:Object.fromEntries(ABILITIES.map(k=>[k,adjusted("check:"+k,roll(profCheck(profile.abilities[k])))])) as Record<Ability,Stat>,
  passive:Object.fromEntries((["prc","ins","inv"] as const).map(k=>[k,adjusted("passive:"+k,skills[k].value===null?missing("Skill check unavailable"):sum([{label:"Base",value:10},{label:"Skill check",value:skills[k].value},{label:"Stored passive bonus",value:profile.skills[k].passiveBonus}],"Neutral passive score"))])) as Record<"prc"|"ins"|"inv",Stat>,
  tools:profile.tools.map(t=>({id:t.id,ability:t.ability,training:t.training,stat:adjusted("tool:"+t.id,roll(profCheck(t)))})),
  concentration:adjusted("concentration",profile.concentration.ability===null?missing("Concentration ability unavailable"):sum([{label:"Saving throw",value:saves[profile.concentration.ability].value},{label:"Stored concentration bonus",value:profile.concentration.bonus}],"Concentration saving throw"))
 }:undefined;
 return {...(movement?{movement}:{}),...(checks?{checks}:{}),level,proficiency,abilities,saves,skills,ac,initiative,speed:override("speed",movement?(movement.unit==="ft"&&movement.speeds.walk!==null?stat(Math.round(movement.speeds.walk),"derived","Supported movement, confirmed armor and conditions",[{label:"Effective walking speed",value:movement.speeds.walk}]):missing("Walking speed in feet unavailable; see movement modes")):source.speedFt===null?missing("Walking speed or unit unavailable"):exhaustion!=null&&exhaustion>0?stat(Math.max(0,source.speedFt-5*exhaustion),"derived","D&D 2024 walking baseline reduced by exhaustion; review armor and other effects",[{label:"Walking baseline",value:source.speedFt},{label:"Exhaustion",value:-5*exhaustion}]):imported(source.speedFt,"Numeric authored or supported source walking baseline; review armor and other conditional effects")),nextXp,capacityLb,weightLb,hpMax:override("hpMax",imported(source.hp.max,"Stored or source-backed maximum HP; no inferred hit dice rolls")),attacks,spellcasting,slots,diagnostics};
}
