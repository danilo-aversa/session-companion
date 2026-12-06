/** Display-only vocabulary for Foundry D&D5e references (6.1.2).
 * Keep canonical codes, IDs, formulas, user prose, visibility and wire payloads
 * intact. An unfamiliar code is preserved rather than guessed. */
import type {DetailKind} from "./detail-contracts.ts";
type Vocabulary=Readonly<Record<string,string>>;
const schools={abj:"Abjuration",con:"Conjuration",div:"Divination",enc:"Enchantment",evo:"Evocation",ill:"Illusion",nec:"Necromancy",trs:"Transmutation"};
const weapon={simpleM:"Simple Melee Weapon",simpleR:"Simple Ranged Weapon",martialM:"Martial Melee Weapon",martialR:"Martial Ranged Weapon",natural:"Natural Weapon",improv:"Improvised Weapon",siege:"Siege Weapon"};
const equipment={light:"Light Armor",medium:"Medium Armor",heavy:"Heavy Armor",natural:"Natural Armor",shield:"Shield",clothing:"Clothing",trinket:"Trinket",wondrous:"Wondrous Item",ring:"Ring",rod:"Rod",staff:"Staff",wand:"Wand",vehicle:"Vehicle"};
const features={class:"Class Feature",race:"Species Feature",species:"Species Feature",background:"Background Feature",feat:"Feat",monster:"Monster Feature",supernaturalGift:"Supernatural Gift",piety:"Piety Trait"};
const subtypes={channelDivinity:"Channel Divinity",fightingStyle:"Fighting Style",eldritchInvocation:"Eldritch Invocation",metamagic:"Metamagic",maneuver:"Maneuver",origin:"Origin",general:"General",epicBoon:"Epic Boon",lineage:"Lineage",artificerInfusion:"Artificer Infusion",artificerPlan:"Artificer Plan",pactBoon:"Pact Boon",ki:"Ki Ability",psionicPower:"Psionic Power"};
const properties={amm:"Ammunition",fin:"Finesse",hvy:"Heavy",lgt:"Light",lod:"Loading",rch:"Reach",ret:"Returning",spc:"Special",thr:"Thrown",two:"Two-Handed",ver:"Versatile",mgc:"Magical",sil:"Silvered",ada:"Adamantine",foc:"Focus",stealthDisadvantage:"Stealth Disadvantage",vocal:"Verbal",somatic:"Somatic",material:"Material",concentration:"Concentration",ritual:"Ritual",trait:"Trait"};
const armorTraining={lgt:"Light Armor",med:"Medium Armor",hvy:"Heavy Armor",shl:"Shields"};
const weaponTraining={sim:"Simple Weapons",mar:"Martial Weapons"};
const weaponNames={club:"Club",dagger:"Dagger",greatclub:"Greatclub",handaxe:"Handaxe",javelin:"Javelin",lighthammer:"Light Hammer",mace:"Mace",quarterstaff:"Quarterstaff",sickle:"Sickle",spear:"Spear",lightcrossbow:"Light Crossbow",dart:"Dart",shortbow:"Shortbow",sling:"Sling",battleaxe:"Battleaxe",flail:"Flail",glaive:"Glaive",greataxe:"Greataxe",greatsword:"Greatsword",halberd:"Halberd",lance:"Lance",longsword:"Longsword",maul:"Maul",morningstar:"Morningstar",pike:"Pike",rapier:"Rapier",scimitar:"Scimitar",shortsword:"Shortsword",trident:"Trident",warhammer:"Warhammer",warpick:"War Pick",whip:"Whip",blowgun:"Blowgun",handcrossbow:"Hand Crossbow",heavycrossbow:"Heavy Crossbow",longbow:"Longbow",net:"Net",musket:"Musket",pistol:"Pistol"};
const mastery={cleave:"Cleave",graze:"Graze",nick:"Nick",push:"Push",sap:"Sap",slow:"Slow",topple:"Topple",vex:"Vex"};
const abilities={str:"Strength",dex:"Dexterity",con:"Constitution",int:"Intelligence",wis:"Wisdom",cha:"Charisma"};
const sizes={tiny:"Tiny",sm:"Small",med:"Medium",lg:"Large",huge:"Huge",grg:"Gargantuan"};
const languages={common:"Common",draconic:"Draconic",elvish:"Elvish",dwarvish:"Dwarvish",giant:"Giant",gnomish:"Gnomish",goblin:"Goblin",halfling:"Halfling",orc:"Orc",abyssal:"Abyssal",celestial:"Celestial",deep:"Deep Speech",deepSpeech:"Deep Speech",infernal:"Infernal",primordial:"Primordial",sylvan:"Sylvan",undercommon:"Undercommon",druidic:"Druidic",cant:"Thieves’ Cant",thievesCant:"Thieves’ Cant",commonSign:"Common Sign Language",aarakocra:"Aarakocra",aquan:"Aquan",auran:"Auran",gith:"Gith",gnoll:"Gnoll",ignan:"Ignan",terran:"Terran"};
const tools={card:"Playing Cards",dice:"Dice Set",chess:"Dragonchess Set",alchemist:"Alchemist’s Supplies",brewer:"Brewer’s Supplies",calligrapher:"Calligrapher’s Supplies",carpenter:"Carpenter’s Tools",cartographer:"Cartographer’s Tools",cobbler:"Cobbler’s Tools",cook:"Cook’s Utensils",glassblower:"Glassblower’s Tools",jeweler:"Jeweler’s Tools",leatherworker:"Leatherworker’s Tools",mason:"Mason’s Tools",painter:"Painter’s Supplies",potter:"Potter’s Tools",smith:"Smith’s Tools",tinker:"Tinker’s Tools",weaver:"Weaver’s Tools",woodcarver:"Woodcarver’s Tools",disg:"Disguise Kit",forg:"Forgery Kit",herb:"Herbalism Kit",navg:"Navigator’s Tools",pois:"Poisoner’s Kit",thief:"Thieves’ Tools",lute:"Lute",flute:"Flute",drum:"Drum"};
const toolTypes={art:"Artisan’s Tools",game:"Gaming Set",music:"Musical Instrument",vehicle:"Vehicle",other:"Other Tool"};
const consumable={ammo:"Ammunition",potion:"Potion",poison:"Poison",food:"Food",scroll:"Scroll",trinket:"Trinket",wand:"Wand",rod:"Rod"};
const loot={gem:"Gem",art:"Art Object",material:"Material",resource:"Resource",treasure:"Treasure",junk:"Junk"};
const timing={action:"Action",bonus:"Bonus Action",reaction:"Reaction",free:"Free Action",none:"No Action",minute:"Minute",hour:"Hour",day:"Day",special:"Special",shortRest:"Short Rest",longRest:"Long Rest",legendary:"Legendary Action",lair:"Lair Action",crew:"Crew Action"};
const duration={inst:"Instantaneous",turn:"Turn",round:"Round",minute:"Minute",hour:"Hour",day:"Day",month:"Month",year:"Year",perm:"Permanent",special:"Special",diss:"Until Dispelled"};
const range={self:"Self",touch:"Touch",spec:"Special",special:"Special",any:"Any Distance",sight:"Sight"};
const recovery={sr:"Short Rest",lr:"Long Rest",dawn:"Dawn",dusk:"Dusk",day:"Day",recharge:"Recharge",recoverAll:"Recover All",recoverFormula:"Recover by Formula",loseAll:"Lose All"};
const attack={mwak:"Melee Weapon Attack",rwak:"Ranged Weapon Attack",msak:"Melee Spell Attack",rsak:"Ranged Spell Attack",melee:"Melee",ranged:"Ranged",weapon:"Weapon",spell:"Spell",unarmed:"Unarmed"};
const methods={spell:"Spellcasting",pact:"Pact Magic",innate:"Innate",atwill:"At Will",ritual:"Ritual",always:"Always Prepared"};
const progressions={full:"Full Caster",half:"Half Caster",third:"One-Third Caster",pact:"Pact Magic",artificer:"Artificer",none:"None"};
const rarity={common:"Common",uncommon:"Uncommon",rare:"Rare",veryRare:"Very Rare",legendary:"Legendary",artifact:"Artifact",varies:"Varies"};
const activity={attack:"Attack",save:"Saving Throw",check:"Ability Check",damage:"Damage",heal:"Healing",utility:"Utility",summon:"Summon",enchant:"Enchant",cast:"Cast",forward:"Forward",transform:"Transform"};
const targets={self:"Self",creature:"Creature",ally:"Ally",enemy:"Enemy",object:"Object",space:"Space",willing:"Willing",any:"Any",cone:"Cone",cube:"Cube",cylinder:"Cylinder",line:"Line",radius:"Radius",sphere:"Sphere",square:"Square",wall:"Wall"};
const damage={acid:"Acid",bludgeoning:"Bludgeoning",cold:"Cold",fire:"Fire",force:"Force",lightning:"Lightning",necrotic:"Necrotic",piercing:"Piercing",poison:"Poison",psychic:"Psychic",radiant:"Radiant",slashing:"Slashing",thunder:"Thunder"};
const conditions={blinded:"Blinded",charmed:"Charmed",deafened:"Deafened",frightened:"Frightened",grappled:"Grappled",incapacitated:"Incapacitated",invisible:"Invisible",paralyzed:"Paralyzed",petrified:"Petrified",poisoned:"Poisoned",prone:"Prone",restrained:"Restrained",stunned:"Stunned",unconscious:"Unconscious",exhaustion:"Exhaustion"};
function exact(v:string,map:Vocabulary):string{const key=v.trim();return Object.hasOwn(map,key)?map[key]!:v;}
function list(v:string,map:Vocabulary):string{return v.split(",").map(s=>exact(s.trim(),map)).join(", ");}
function prefix(v:string,map:Vocabulary):string{return v.replace(/^(\s*(?:\d+(?:\.\d+)?\s+)?)([A-Za-z][A-Za-z0-9]*)(?=\s|$)/,(_,n:string,k:string)=>n+exact(k,map));}
export function activityLabel(code:string){return exact(code,activity);}
export function toolLabel(code:string){return exact(code,tools);}
export function referenceLabel(label:string){if(label.startsWith("Tool: "))return "Tool: "+exact(label.slice(6),tools);return label;}
export function referenceValue(label:string,value:string,kind?:DetailKind):string{
 switch(label){
 case "Type":return exact(value,kind==="weapon"?weapon:kind==="equipment"?equipment:kind==="feature"?features:kind==="tool"?toolTypes:kind==="consumable"?consumable:kind==="loot"?loot:kind==="species"?{humanoid:"Humanoid",fey:"Fey",celestial:"Celestial",construct:"Construct"}:{});
 case "Subtype":return exact(value,subtypes);
 case "School":return exact(value,schools);
 case "Properties":return list(value,properties);
 case "Weapon training":return list(value,{...weaponNames,...weaponTraining});
 case "Armor training":return list(value,armorTraining);
 case "Weapon mastery":return list(value,kind==="weapon"?mastery:weaponNames);
 case "Languages":return list(value,languages);
 case "Size":return exact(value,sizes);
 case "Spellcasting ability":case "Attack ability":case "Save ability":case "Check ability":return list(value,abilities);
 case "Activation":return prefix(value,timing);
 case "Duration":return prefix(value,duration);
 case "Range":return prefix(value,range);
 case "Targets":return prefix(value,targets);
 case "Attack type":return value.split(" ").map(k=>exact(k,attack)).join(" ");
 case "Recovery":return prefix(prefix(value,recovery).replace(/\b(recoverAll|recoverFormula|loseAll)\b/g,k=>exact(k,recovery)),recovery);
 case "Casting method":return exact(value,methods);
 case "Spell progression":return exact(value,progressions);
 case "Rarity":case "Rarities":return list(value,rarity);
 case "Damage immunities":case "Resistances":case "Vulnerabilities":return list(value,damage);
 case "Condition immunities":return list(value,conditions);
 default:
  if(label.startsWith("Tool: "))return value.replace(/^([a-z]{3})\s+(0(?:\.5)?|1|2)$/,(_,a:string,n:string)=>exact(a,abilities)+" · "+exact(n,{"0":"Not proficient","0.5":"Half proficiency","1":"Proficient","2":"Expertise"}));
  return value;
 }
}
