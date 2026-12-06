import type {SheetLiveAction} from "../character/shared-sheet-actions.ts";
import type {DetailRequest,DetailPage} from "../character/detail-read.ts";
import type {PlayerSheetDTO} from "../character/contracts.ts";
import type {ProjectionDTO} from "../map/contracts.ts";
export type Capability="owner"|"reader"|"projection"|"player";
export type GuestCapability=Exclude<Capability,"owner">;
export type MemberStatus="pending"|"approved"|"denied"|"revoked"|"expired";
export interface LiveConfig {url:string;publishableKey:string}
export interface Identity {uid:string;anonymous:boolean}
export interface AdventureIdentity {id:string;revision:string;digest:string;bytes:number}
export type LiveResource=PlayerSheetDTO["resources"][number]&{id:string}; 
export type SharedSheet=Omit<PlayerSheetDTO,"resources"> & {resources:(PlayerSheetDTO["resources"][number]&{id:string})[]};
export interface CharacterSlot {id:string;sheet:SharedSheet;assignedMemberId:string|null;canonical?:true}
export interface Member {id:string;name:string;capability:GuestCapability;status:MemberStatus}
export interface SessionSummary {id:string;title:string;version:number;status:"active"|"ended";expiresAt:string}
export interface LiveSeed {title:string;adventure:AdventureIdentity;characters:PlayerSheetDTO[]}
export type InvitationStatus="waiting"|"paired"|"failed";
export interface Invite {id:string;nonce:string;code:string;expiresAt:string;capability:GuestCapability}
export interface PairRequest {memberId:string;sessionId:string;status:MemberStatus}
export interface OwnerSnapshot extends SessionSummary {capability:"owner";adventure:AdventureIdentity;/** Immutable original compatible map/tools state scope; never disclosed in guest snapshots. */ stateAdventure?:AdventureIdentity;packageReady:boolean;members:Member[];characters:CharacterSlot[];projection:ProjectionDTO}
export interface LiveRevisionReview {sessionId:string;expectedVersion:number;source:AdventureIdentity;target:AdventureIdentity;stateAdventure:AdventureIdentity}
export interface ReaderSnapshot extends SessionSummary {capability:"reader";adventure:AdventureIdentity;packageReady:boolean}
export interface ProjectionSnapshot {id:string;version:number;status:"active";capability:"projection";projection:ProjectionDTO}
export interface PlayerSnapshot {id:string;version:number;status:"active";capability:"player";character:{id:string;sheet:SharedSheet;canonical?:true}|null}
export type LiveSnapshot=OwnerSnapshot|ReaderSnapshot|ProjectionSnapshot|PlayerSnapshot;
export type SnapshotResult={kind:"snapshot";snapshot:LiveSnapshot}|{kind:"unchanged";version:number}|{kind:"denied"};
export type LiveAction=SheetLiveAction|
 {kind:"approve"|"deny"|"revoke";memberId:string}|
 {kind:"assign";memberId:string;characterId:string|null}|
 {kind:"rotate-invites"}|{kind:"end"}|{kind:"package-ready"}|
 {kind:"publish";projection:ProjectionDTO}|{kind:"blackout"}|
 {kind:"hp";characterId:string;current:number;temp:number;max?:number}|
 {kind:"resource";characterId:string;resourceId:string;current:number}|
 {kind:"condition";characterId:string;name:string;active:boolean};
export interface LiveCommand {schemaVersion:1;sessionId:string;requestId:string;expectedVersion:number;action:LiveAction;writeScope?:"assigned-canonical"}
export type CommandResult={kind:"applied"|"duplicate";version:number}|{kind:"conflict";version:number;snapshot?:LiveSnapshot}|{kind:"denied"}|{kind:"invalid"}|{kind:"rate-limited"};
export interface LiveBackup {format:"session-companion-live";schemaVersion:1;seed:LiveSeed;packageDigest:string;digest:string}
export type ConnectionState={status:"connecting"|"confirmed"|"stale"|"denied";snapshot:LiveSnapshot|null;pending:LiveCommand|null;recoveryBlocked?:boolean};
/** Optional negotiated receipt+authorized view; old hosts use the original command RPC. */
export interface LiveCommandReply {receipt:CommandResult;view:SnapshotResult|null}
export interface LiveService {
 transport?:"lan";
 cloudRelay?:true;
 /** Explicit local owner authority; unlike a remote LAN guest this service does not depend on Internet reachability. */
 readonly localAuthority?:true;
 tools?:import("../session-tools/contracts.ts").RemoteToolTransport;
 identity():Promise<Identity|null>;signIn(email:string,password:string):Promise<Identity>;signInGuest(captchaToken?:string):Promise<Identity>;signOut():Promise<void>;
 list():Promise<SessionSummary[]>;create(seed:LiveSeed):Promise<OwnerSnapshot>;
 /** Scoped reference read; only implemented by the canonical LAN authority. */
 readCharacterDetail?(sessionId:string,characterId:string,request:DetailRequest,expectedUid?:string):Promise<DetailPage>;
 invite(sessionId:string,capability:GuestCapability):Promise<Invite>;
 /** Optional native transport lifecycle, no invitation token or peer identity in status callbacks. */
 watchInvitation?(id:string,listener:(status:InvitationStatus)=>void):()=>void;
 pair(secret:string,capability:GuestCapability,name:string):Promise<PairRequest>;
 pairing(memberId:string):Promise<PairRequest|null>;
 snapshot(sessionId:string,since?:number,expectedUid?:string):Promise<SnapshotResult>;command(command:LiveCommand,expectedUid?:string):Promise<CommandResult>;
 commandWithView?(command:LiveCommand,expectedUid?:string):Promise<LiveCommandReply>;
 /** True only after encrypted negotiation with this exact live peer. */
 supportsScopedPlayerWrites?():boolean;
 uploadPackage(sessionId:string,bytes:Uint8Array):Promise<void>;downloadPackage(sessionId:string,identity:AdventureIdentity):Promise<Uint8Array>;
 exportBackup(sessionId:string):Promise<Uint8Array>;restoreBackup(bytes:Uint8Array,packageBytes:Uint8Array):Promise<OwnerSnapshot>;
 close():void;
}
export interface LiveConnection {getState():ConnectionState;subscribe(listener:(state:ConnectionState)=>void):()=>void;start():void;refresh():Promise<void>;send(action:LiveAction,rendered?:LiveSnapshot):Promise<CommandResult>;retry():Promise<CommandResult>;close():void}
export const LIVE_LIMITS={characters:6,members:12,invites:12,sessionHours:24,inviteMinutes:10,leaseMs:8000,activePollMs:750,idlePollMs:5000,packageBytes:32*1024*1024,sheetBytes:64*1024,projectionBytes:512*1024,commandBytes:600*1024,backupBytes:1024*1024} as const;
