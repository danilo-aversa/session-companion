import type {GameplayProfile} from "./gameplay-profile.ts";
import type {InitiativeProfile} from "./initiative-profile.ts";
import type {ShortRestSelection} from "./short-rest.ts";
import type {ReviewedModifiers} from "./reviewed-modifiers.ts";
import type {MovementProfile,MovementSummary} from "./movement-profile.ts";
import type {SlotProfile} from "./slot-profile.ts";
import type {CheckProfile} from "./check-profile.ts";
import type {PublicSheetSummary} from "./public-summary.ts";
import type {CombatProfile} from "./combat-profile.ts";
import type {PlayState,PlayAction} from "./play-contracts.ts";
import type {SheetDetails,PublicSheetDetails} from "./detail-contracts.ts";
/** C-01 canonical interchange. No executable expressions or runtime Foundry dependency. */
export const ABILITIES=["str","dex","con","int","wis","cha"] as const;
export type Ability=typeof ABILITIES[number];
export const SKILLS={acr:"dex",ani:"wis",arc:"int",ath:"str",dec:"cha",his:"int",ins:"wis",itm:"cha",inv:"int",med:"wis",nat:"int",prc:"wis",prf:"cha",per:"cha",rel:"int",slt:"dex",ste:"dex",sur:"wis"} as const;
export type Skill=keyof typeof SKILLS;
export type Proficiency=0|0.5|1|2;
export type Progression="none"|"full"|"half"|"third"|"pact"|"unknown";
export type Size="tiny"|"small"|"medium"|"large"|"huge"|"gargantuan";
export type RuleStatus="derived"|"override"|"imported"|"missing"|"unsupported";
export interface Stat {value:number|null;status:RuleStatus;terms:{label:string;value:number}[];reason:string}
export interface Override {value:number;reason:string}
export interface ClassInput {id:string;name:string;level:number;progression:Progression;ability:Ability|null}
export interface ArmorInput {kind:"unarmored"|"light"|"medium"|"heavy"|"alternative"|"unknown";base:number|null;abilities:Ability[];dexCap:number|null;shield:number|null;bonus:number}
export interface ItemInput {id:string;name:string;quantity:number;weightLb:number|null;visibility:"player"|"private"}
export interface AttackInput {id:string;name:string;ability:Ability|null;proficient:boolean|null;bonus:number|null;itemId:string|null;visibility:"player"|"private"}
export interface SpellInput {id:string;name:string;level:number;classId:string|null;visibility:"player"|"private"}
export type RecoveryPolicy="none"|"short"|"long"|"short-one-long";
export interface ResourceInput {id:string;name:string;kind:"charge"|"custom"|"consumable";max:number;current:number;reset:RecoveryPolicy;visibility:"player"|"private"}
export interface ConditionInput {id:string;name:string;visibility:"player"|"private"}
export interface CharacterSource {
 format:"session-companion-character";schemaVersion:1|2;details?:SheetDetails;play?:PlayState;combat?:CombatProfile;checks?:CheckProfile;slotProfile?:SlotProfile;movementProfile?:MovementProfile;reviewedModifiers?:ReviewedModifiers;initiativeProfile?:InitiativeProfile;gameplay?:GameplayProfile;system:"dnd-2024";id:string;revision:string;name:string;
 classes:ClassInput[];abilities:Record<Ability,number|null>;saves:Record<Ability,Proficiency|null>;skills:Record<Skill,Proficiency|null>;
 armor:ArmorInput;initiativeBonus:number|null;speedFt:number|null;size:Size|null;xp:number|null;
 hp:{max:number|null;current:number|null;temp:number};items:ItemInput[];attacks:AttackInput[];spells:SpellInput[];resources:ResourceInput[];conditions:ConditionInput[];
 slotCurrent:Record<string,number>;overrides:Record<string,Override>;notes:string;
}
export interface CharacterDiagnostic {severity:"warning";code:string;path:string;message:string}
export interface CharacterRecord {source:CharacterSource;digest:string;original:string;origin:"native"|"foundry";diagnostics:CharacterDiagnostic[]}
export interface CharacterKey {id:string;revision:string}
export interface CharacterSummary extends CharacterKey {name:string;digest:string;origin:"native"|"foundry";warnings:number}
export interface CharacterScope extends CharacterKey {sessionId:string}
export interface SessionResource {id:string;name:string;kind:"slot"|"pact"|"charge"|"custom"|"consumable";max:number;current:number;reset:RecoveryPolicy;visibility:"player"|"private";level?:number}
export interface DerivedCharacter {movement?:MovementSummary;checks?:{abilities:Record<Ability,Stat>;passive:Record<"prc"|"ins"|"inv",Stat>;tools:{id:string;ability:Ability|null;training:Proficiency|null;stat:Stat}[];concentration:Stat};level:Stat;proficiency:Stat;abilities:Record<Ability,Stat>;saves:Record<Ability,Stat>;skills:Record<Skill,Stat>;ac:Stat;initiative:Stat;speed:Stat;nextXp:Stat;capacityLb:Stat;weightLb:Stat;hpMax:Stat;attacks:{id:string;name:string;bonus:Stat}[];spellcasting:{classId:string;attack:Stat;dc:Stat}[];slots:SessionResource[];diagnostics:CharacterDiagnostic[]}
export interface CharacterSession {play?:PlayState;scope:CharacterScope;digest:string;version:number;hp:{max:number|null;current:number|null;temp:number};resources:SessionResource[];inventory:Record<string,number>;conditions:ConditionInput[];notes:string}
export type CharacterAction={kind:"play";action:PlayAction}|{kind:"hp";current:number;max:number;temp:number}|{kind:"resource";id:string;current:number;max?:number}|{kind:"inventory";id:string;quantity:number}|{kind:"condition";condition:ConditionInput;active:boolean}|{kind:"notes";text:string}|{kind:"rest";rest:"short"|"long";confirmed:true;selection?:ShortRestSelection;restoreMaximum?:true};
export interface RestPreview {next:CharacterSession;changes:string[];warnings:string[]}
export interface CharacterFile {size:number;arrayBuffer():Promise<ArrayBuffer>}
export interface CharacterPartyMember {summary:CharacterSummary;state:CharacterSession}
export interface CharacterStore {
 list():Promise<CharacterSummary[]>;importCharacter(file:CharacterFile,options?:FoundryOptions):Promise<{status:"imported"|"unchanged";record:CharacterRecord}>;
 get(key:CharacterKey):Promise<CharacterRecord|undefined>;exportCharacter(key:CharacterKey):Promise<Uint8Array>;exportOriginal(key:CharacterKey):Promise<Uint8Array>;
 remove(key:CharacterKey,expectedDigest:string):Promise<void>;
 /** Explicit destructive removal, including exact saved live bindings and campaign references. Directory stores only. */
 forceRemove?(key:CharacterKey,expectedDigest:string):Promise<{liveSessions:number;parties:number;initiativeEntries:number;savedStates:number}>;
 readParty?(sessionId:string):Promise<CharacterPartyMember[]>;
 listSessions(key:CharacterKey):Promise<CharacterScope[]>;openSession(scope:CharacterScope):Promise<CharacterSession>;getSession(scope:CharacterScope):Promise<CharacterSession>;
 apply(scope:CharacterScope,expectedVersion:number,action:CharacterAction):Promise<CharacterSession>;
 /** Explicit owner-side copy/replace, never called as part of live command ACK. */
 saveSessionCopy?(request:import("./session-transfer.ts").SessionCopyRequest):Promise<CharacterSession>;
 exportBackup():Promise<Uint8Array>;restoreBackup(file:CharacterFile):Promise<void>;close():void;
}
export interface FoundryOptions {id:string;revision:string;rules:"2024"}
export interface PlayerSheetDTO {schemaVersion:1|2;details?:PublicSheetDetails;play?:PlayState;summary?:PublicSheetSummary;name:string;level:number|null;hp:CharacterSession["hp"];ac:number|null;initiative:number|null;speed:number|null;abilities:Record<Ability,number|null>;saves:Record<Ability,number|null>;skills:Record<Skill,number|null>;resources:{name:string;kind:SessionResource["kind"];current:number;max:number;level?:number;sourceId?:string;reset?:RecoveryPolicy;itemId?:string;activityId?:string}[];conditions:string[];inventory:{name:string;quantity:number;id?:string}[];attacks:{name:string;bonus:number|null;id?:string}[];spells:{name:string;level:number;id?:string}[]}
export const CHARACTER_LIMITS={file:2*1024*1024,backup:64*1024*1024,archiveBytes:30*1024*1024,sessionBytes:64*1024,records:128,sessions:512,nodes:100000,array:4096,entries:512,text:65536,quantity:1000000,number:1000000} as const;
export const characterKey=(k:CharacterKey)=>JSON.stringify([k.id,k.revision]);
export const characterScopeKey=(k:CharacterScope)=>JSON.stringify([k.id,k.revision,k.sessionId]);
