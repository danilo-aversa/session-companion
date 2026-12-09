import type {Adventure,EntityRef,Position,RevisionKey,PackageFile} from "../adventure/contracts.ts";
import type {MapLink} from "../map/contracts.ts";
export const TOOL_LIMITS={variables:128,actions:128,effects:16,predicateDepth:6,predicateNodes:128,instances:32,entries:64,journal:128,history:128,receipts:256,sessions:32,stateBytes:512*1024,backupBytes:18*1024*1024,timerMs:86400000,counter:1000000} as const;
export type Value=boolean|number|string;
export type Variable={id:string;label:string;kind:"boolean";initial:boolean}|{id:string;label:string;kind:"integer";min:number;max:number;initial:number}|{id:string;label:string;kind:"enum";values:string[];initial:string};
export type ContextRef={kind:"section";position:Position}|{kind:"entity";ref:EntityRef}|{kind:"region";ref:MapLink}|{kind:"element";mapId:string;floorId:string;elementId:string};
export type Predicate={op:"eq";variableId:string;value:Value}|{op:"lt"|"lte"|"gt"|"gte";variableId:string;value:number}|{op:"all"|"any";conditions:Predicate[]}|{op:"not";condition:Predicate};
export type Effect={op:"set";variableId:string;value:Value}|{op:"increment";variableId:string;delta:number}|{op:"request-disclosure";handoutId:string};
export interface Interaction {id:string;label:string;context?:ContextRef;condition?:Predicate;effects:Effect[]}
export type ToolConfig={kind:"initiative";id:string;label:string}|{kind:"clock";id:string;label:string;segments:number}|{kind:"timer";id:string;label:string;durationMs:number}|{kind:"journal"|"handout"|"party";id:string;label:string};
/** Private authored bridge binding; the boolean interaction variable is the only authority. */
export interface BridgeBinding {mapId:string;floorId:string;elementId:string;variableId:string;stowedWhen:boolean}
export interface MapBinding {mapId:string;floorId:string;elementId:string;variableId:string;property:"door-state"|"hatch-open"|"lift-stop"|"lift-floor"|"basin-depth"|"mechanism-state"|"arcane-state"}
export interface InteractionDocument {schemaVersion:1;variables:Variable[];actions:Interaction[];utilities:ToolConfig[];bridgeBindings?:BridgeBinding[];mapBindings?:MapBinding[]}
export interface SessionScope extends RevisionKey {sessionId:string}
export interface InitiativeEntry {id:string;label:string;initiative:number;notes:string;character?:RevisionKey;entity?:EntityRef;liveSlotId?:string}
export interface JournalEntry {id:string;text:string;createdAt:number;updatedAt:number;context?:ContextRef}
export type ToolState={kind:"initiative";id:string;entries:InitiativeEntry[];turn:number;round:number}|{kind:"clock";id:string;value:number}|{kind:"timer";id:string;remainingMs:number;deadline:number|null}|{kind:"journal";id:string;entries:JournalEntry[]}|{kind:"handout"|"party";id:string};
export interface Disclosure {handouts:{id:string;title:string;text:string;assetIds:string[]}[];clocks:{id:string;label:string;value:number;segments:number}[]}
export type ToolAction={kind:"trigger";actionId:string;override:boolean}|{kind:"undo"}|{kind:"add-tool";config:ToolConfig}|{kind:"remove-tool"|"pin"|"unpin";id:string}|{kind:"initiative-set";id:string;entries:InitiativeEntry[];review?:{entryId:string;d20:number;expectedLiveVersion:number}}|{kind:"initiative-step";id:string;direction:1|-1}|{kind:"clock-step";id:string;delta:number}|{kind:"clock-reset";id:string}|{kind:"timer-start"|"timer-pause"|"timer-reset";id:string}|{kind:"journal-add"|"journal-edit";id:string;entryId:string;text:string;context?:ContextRef}|{kind:"journal-remove";id:string;entryId:string}|{kind:"handout-publish"|"handout-revoke";handoutId:string;assetIds?:string[]}|{kind:"clock-publish"|"clock-revoke";id:string};
export interface ToolCommand {schemaVersion:1;requestId:string;expectedVersion:number;action:ToolAction}
export interface ToolHistory {version:number;at:number;kind:ToolAction["kind"];label:string;override:boolean;requests:string[]}
export interface ToolSession {schemaVersion:1;scope:SessionScope;sourceDigest:string;version:number;values:Record<string,Value>;configs:ToolConfig[];tools:ToolState[];pinned:string[];publishedHandouts:{id:string;assetIds:string[]}[];publishedClocks:string[];history:ToolHistory[];archived:boolean}
export type ToolReceipt={kind:"applied"|"duplicate";version:number;state:ToolSession}|{kind:"conflict";version:number;state:ToolSession}|{kind:"condition-failed";reasons:string[];state:ToolSession};
export interface SessionToolsStore {get():Promise<ToolSession>;apply(command:ToolCommand):Promise<ToolReceipt>;archive(expectedVersion:number):Promise<ToolSession>;reopen(expectedVersion:number):Promise<ToolSession>;exportBackup():Promise<Uint8Array>;restoreBackup(file:PackageFile,expectedVersion:number):Promise<ToolSession>;close():void}
export interface ToolContext {adventure:Adventure;sourceDigest:string;sessionId:string}
export const UTILITY_KINDS=["initiative","clock","timer","journal","handout","party"] as const;
export const LIVE_TOOLS_SUPPORTED=false as boolean;

export interface RemoteToolSource {schemaVersion:1;sourceDigest:string;definition:InteractionDocument;handouts:{id:string;title:string;text:string}[];contexts:ContextRef[]}
export interface RemoteToolEvent {action:ToolAction;at:number}
export interface RemoteToolTransport {
 /** Native LAN host: use the existing IndexedDB tool engine and its portable backup. */
 native?:true;
 /** Local owner only: initialize from the already validated exact package. */
 initNative?(sessionId:string,sourceDigest:string,uid:string):Promise<unknown>;
 nativeBackup?(sessionId:string,uid:string):Promise<Uint8Array>;
 restoreNative?(sessionId:string,bytes:Uint8Array,uid:string):Promise<unknown>;
 asset?(sessionId:string,assetId:string,uid:string):Promise<Uint8Array>;
 snapshot(sessionId:string,uid:string):Promise<unknown>;
 init(sessionId:string,source:RemoteToolSource,uid:string):Promise<unknown>;
 command(sessionId:string,command:ToolCommand,uid:string):Promise<unknown>;
 backup(sessionId:string,uid:string):Promise<unknown>;
 restore(sessionId:string,source:RemoteToolSource,events:RemoteToolEvent[],uid:string):Promise<unknown>;
}
export interface RemoteToolsStore {get():Promise<ToolSession>;apply(command:ToolCommand):Promise<ToolReceipt>;pendingCommand?():ToolCommand|null;retry?():Promise<ToolReceipt>;exportBackup():Promise<Uint8Array>;close():void}
