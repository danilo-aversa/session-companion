import {type CharacterAction,type CharacterRecord,type CharacterSession,type PlayerSheetDTO,characterScopeKey} from "./contracts.ts";
import {playerSheet,playerSheetV2,type PlayerProjectionPolicy} from "./player.ts";
import {makeSessionTransfer,equalStateValue} from "./session-transfer.ts";
import {reduceCharacterSession,validateCharacterSession} from "./session.ts";
import {applySharedSheetAction,type SheetLiveAction} from "./shared-sheet-actions.ts";
import {exact,id,invalid,object,text,num} from "./validate.ts";
import {readPublicDetailPage,readAssignedDetailPage} from "./detail-read.ts";
import {characterViewSource} from "./importer.ts";
import {validatePlayAction} from "./play-state.ts";
import {standardConditionName} from "./gameplay-state.ts";

/** PRIVATE owner-side state only. Persist in the same authority record/transaction as
 * the public snapshot and command receipt. Never put this in a Player/Reader DTO
 * or in a portable public-only live backup. No source original is stored here.
 */
export interface CanonicalSeedMember {record:CharacterRecord;state:CharacterSession;sourceSession:boolean}
export interface CanonicalLiveBinding {
 schemaVersion:1;slotId:string;archiveVersion:number;state:CharacterSession;
}
export type CanonicalSharedSheet=Omit<PlayerSheetDTO,"resources">&{resources:(PlayerSheetDTO["resources"][number]&{id:string})[]};
export type CanonicalSheetAction=SheetLiveAction|
 {kind:"hp";characterId:string;current:number;temp:number;max?:number}|
 {kind:"resource";characterId:string;resourceId:string;current:number}|
 {kind:"condition";characterId:string;name:string;active:boolean};
const p="canonical-live";
const uuid=(v:unknown):string=>{if(typeof v!=="string"||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v))invalid(p,"Invalid live identity");return v;};
/** Validate loaded private binding against the exact immutable archive revision. */
export function validateCanonicalBinding(record:CharacterRecord,value:unknown,expectedSlot:string):CanonicalLiveBinding{
 const x=exact(value,["schemaVersion","slotId","archiveVersion","state"],p);
 if(x.schemaVersion!==1||uuid(x.slotId)!==uuid(expectedSlot))invalid(p,"Live slot identity mismatch");
 const raw=object(x.state,p+"/state"),scope=object(raw.scope,p+"/scope");
 const state=validateCharacterSession(record,x.state,{id:id(scope.id,p),revision:id(scope.revision,p),sessionId:id(scope.sessionId,p)});
 const archiveVersion=num(x.archiveVersion,p+"/archiveVersion",0,Number.MAX_SAFE_INTEGER-1);
 if(state.version<archiveVersion)invalid(p,"Canonical state predates its archive origin");
 return {schemaVersion:1,slotId:expectedSlot,archiveVersion,state};
}
function project(record:CharacterRecord,state:CharacterSession,ids?:ReadonlyMap<string,string>,allocate?:()=>string,policy:PlayerProjectionPolicy="mobile-v5"):CanonicalSharedSheet{
 const preferred=playerSheetV2(record,state,policy);
 // Keep basic play available for an extreme sheet that cannot carry the
 // full visible policy. Its old projection remains subject to parity checks.
 const dto=preferred.schemaVersion===2?preferred:playerSheetV2(record,state,"legacy");
 if(dto.schemaVersion!==2)invalid(p,"Character cannot be projected as a complete bounded v2 sheet");
 const seen=new Set<string>(),resources=dto.resources.map(r=>{
  if(!r.sourceId)invalid(p,"Resource source identity absent");
  const key=ids?.get(r.sourceId)??allocate?.();if(key===undefined)invalid(p,"Resource identity mapping changed");
  const value=uuid(key);if(seen.has(value))invalid(p,"Duplicate transport resource identity");seen.add(value);
  return {...r,id:value};
 });
 if(ids&&ids.size!==resources.length)invalid(p,"Unexpected public resource mapping");
 return {...dto,resources};
}
/** Called at exact seed creation, after archive revision/digest/session version checks. */
export function createCanonicalBinding(record:CharacterRecord,state:CharacterSession,slotId:string,allocate:()=>string=()=>crypto.randomUUID()){
 const binding:CanonicalLiveBinding={schemaVersion:1,slotId:uuid(slotId),archiveVersion:state.version,state:validateCharacterSession(record,state,state.scope)};
 return {binding,sheet:project(record,binding.state,undefined,allocate)};
}
function resourceMapping(sheet:CanonicalSharedSheet):Map<string,string>{
 if(sheet.schemaVersion!==2)invalid(p,"Canonical binding requires v2");
 const ids=new Map<string,string>(),seen=new Set<string>();for(const r of sheet.resources){
  if(!r.sourceId||ids.has(r.sourceId)||seen.has(uuid(r.id)))invalid(p,"Duplicate or absent resource identity");ids.set(r.sourceId,r.id);seen.add(r.id);
 }return ids;
}
/** Reproject on resume and before accepting a new operation. Compare by field
 * value rather than property insertion order; a stale/inconsistent snapshot fails closed.
 */
function equal(a:unknown,b:unknown):boolean{
 if(a===b)return true;if(typeof a!=="object"||typeof b!=="object"||!a||!b)return false;
 if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>equal(v,b[i]));
 const x=a as Record<string,unknown>,y=b as Record<string,unknown>,keys=Object.keys(x);
 return keys.length===Object.keys(y).length&&keys.every(k=>Object.hasOwn(y,k)&&equal(x[k],y[k]));
}
export function verifyCanonicalSnapshot(record:CharacterRecord,raw:unknown,slotId:string,sheet:CanonicalSharedSheet):CanonicalLiveBinding{
 const binding=validateCanonicalBinding(record,raw,slotId);
 const ids=resourceMapping(sheet);
 if(!equal(project(record,binding.state,ids),sheet)&&!equal(project(record,binding.state,ids,undefined,"gameplay-first-v2"),sheet)&&!equal(project(record,binding.state,ids,undefined,"gameplay-first"),sheet)&&!equal(project(record,binding.state,ids,undefined,"legacy"),sheet))invalid(p,"Persisted public sheet differs from canonical state");
 return binding;
}
/** Caller MUST first validate command, role, assignment, expected live version and receipt.
 * Result contains both the new private canonical state and regenerated public view.
 * The caller commits both in the same authority write, then ACKs. No dual-store writes here.
 */
export function prepareCanonicalMutation(record:CharacterRecord,raw:unknown,sheet:CanonicalSharedSheet,action:CanonicalSheetAction,requestId:string){
 const binding=verifyCanonicalSnapshot(record,raw,action.characterId,sheet),ids=resourceMapping(sheet);uuid(requestId);
 let state=binding.state,expectedUse:CanonicalSharedSheet|undefined;
 const apply=(a:CharacterAction)=>{state=reduceCharacterSession(record,state,a,state.scope);};
 switch(action.kind){
 case "hp":{const maximum=action.max??state.hp.max;if(maximum===null)invalid(p,"Maximum HP unavailable");apply({kind:"hp",current:action.current,max:maximum,temp:action.temp});break;}
 case "resource":{const row=sheet.resources.find(r=>r.id===action.resourceId);if(!row?.sourceId)invalid(p,"Unknown visible resource");apply({kind:"resource",id:row.sourceId,current:action.current});break;}
 case "condition":{
  const name=standardConditionName(text(action.name,p+"/condition")),visible=state.conditions.filter(c=>c.visibility==="player"&&standardConditionName(c.name)===name);
  if(action.active){if(!visible.length)apply({kind:"condition",condition:{id:"live-"+requestId,name,visibility:"player"},active:true});}
  else for(const c of visible)apply({kind:"condition",condition:c,active:false});
  break;
 }
 case "play":case "inventory":case "rest":{
  // This checks the public allowlist/known IDs before any canonical mutation.
  const preview=applySharedSheetAction(sheet,action);
  expectedUse=preview;
  if(action.kind==="play"){const a=validatePlayAction(action.action);if(a.kind==="hit-die"&&!sheet.play?.hitDice.some(d=>d.id===a.id))invalid(p,"Unknown visible hit die");apply({kind:"play",action:a});}
  else if(action.kind==="inventory")apply({kind:"inventory",id:action.itemId,quantity:action.quantity});
  else apply({kind:"rest",rest:action.rest,confirmed:action.confirmed,...(action.selection?{selection:action.selection}:{}),...(action.restoreMaximum?{restoreMaximum:action.restoreMaximum}:{})});
  break;
 }
 default:invalid(p,"Unsupported character operation");
 }
 if(characterScopeKey(state.scope)!==characterScopeKey(binding.state.scope)||state.digest!==binding.state.digest)invalid(p,"Canonical state identity changed");
 const projected=project(record,state,ids);
 // All mutable visible outcomes must match the reviewed public preview.
 // Favorite visibility may change when the bounded reference catalogue changes;
 // compare explicit favorite intent separately, not unrelated omitted rows.
 if(expectedUse){
  const before=expectedUse.play,after=projected.play;
  const comparable=(play:PlayerSheetDTO["play"])=>{if(!play)return null;const {favorites:_favorites,...rest}=play;return rest;};
  if(!equal(expectedUse.resources.map(r=>[r.id,r.current]),projected.resources.map(r=>[r.id,r.current]))||
     !equal(expectedUse.inventory.map(i=>[i.id,i.quantity]),projected.inventory.map(i=>[i.id,i.quantity]))||
     !equal(expectedUse.hp,projected.hp)||!equal(comparable(before),comparable(after)))invalid(p,"Operation requires owner review: projected changes differ from preview");
  if(action.kind==="play"&&action.action.kind==="favorite"){
   const key=action.action.id;if(after?.favorites.includes(key)!==action.action.value)invalid(p,"Favorite is not present in the updated visible sheet");
  }
 }
 return {binding:{...binding,state},sheet:projected};
}

/** Owner-side read of a live slot for initiative. The caller must enforce
 * owner/slot authorization, expected live and initiative-tool versions, and
 * persist initiative through its existing authority. No archive scope opening,
 * name-based matching, random roll or second initiative engine. */
export function canonicalInitiativeReference(record:CharacterRecord,raw:unknown,slotId:string,sheet:CanonicalSharedSheet){
 const binding=verifyCanonicalSnapshot(record,raw,slotId,sheet),source=characterViewSource(record),profile=source.initiativeProfile;
 return {slotId:binding.slotId,name:sheet.name,modifier:sheet.initiative,mode:profile?.mode??null,unresolved:!source.overrides.initiative&&(profile?.unresolved??false),stateVersion:binding.state.version};
}
export function canonicalInitiativeTotal(record:CharacterRecord,raw:unknown,slotId:string,sheet:CanonicalSharedSheet,reviewedD20:unknown){
 const ref=canonicalInitiativeReference(record,raw,slotId,sheet);
 if(ref.modifier===null||ref.unresolved)invalid(p,"Initiative requires a reviewed modifier or manual total");
 const die=num(reviewedD20,p+"/initiative/d20",1,20),total=num(ref.modifier+die,p+"/initiative/total",-1000000,1000000);
 return {...ref,die,total};
}

/** The live caller checks current assignment and role before using this read.
 * Exact canonical state and source digest are verified, without mutating state.
 */
export function readCanonicalDetail(record:CharacterRecord,raw:unknown,slotId:string,sheet:CanonicalSharedSheet,request:unknown,assignedPlayer=false){
 // A structurally valid but mismatched persisted binding must never serve
 // another archive's details to the assigned player. Use the same exact
 // projection/source check as mutation and initiative before reading.
 if(sheet.schemaVersion!==2)invalid(p,"Canonical sheet unavailable");const binding=verifyCanonicalSnapshot(record,raw,slotId,sheet);return assignedPlayer?readAssignedDetailPage(record,request,binding.state):readPublicDetailPage(record,request,binding.state);
}

/** Owner explicitly selects an exact archive record and a reviewed saved state.
 * A legacy slot is not evidence of archive identity. Refuse when ANY public
 * field differs or resource mapping is ambiguous; no guessing by name/position.
 * Only caller's owner-authorized live CAS may persist the resulting binding.
 */
export function prepareLegacyBinding(record:CharacterRecord,state:CharacterSession,slotId:string,previous:CanonicalSharedSheet){
 const binding:CanonicalLiveBinding={schemaVersion:1,slotId:uuid(slotId),archiveVersion:state.version,state:validateCharacterSession(record,state,state.scope)};
 if(previous.schemaVersion===2){
  const sheet=project(record,binding.state,resourceMapping(previous));
  if(!equalStateValue(sheet,previous)&&!equalStateValue(project(record,binding.state,resourceMapping(previous),undefined,"gameplay-first-v2"),previous)&&!equalStateValue(project(record,binding.state,resourceMapping(previous),undefined,"gameplay-first"),previous)&&!equalStateValue(project(record,binding.state,resourceMapping(previous),undefined,"legacy"),previous))invalid(p,"Selected archive state does not exactly match the public-only sheet");
  return {binding,sheet};
 }
 if(previous.schemaVersion!==1)invalid(p,"Unsupported legacy sheet");
 const expected=playerSheet(record,binding.state),{resources,...rest}=previous;
 const bare={...rest,resources:resources.map(({id:_id,...r})=>r)};
 if(!equalStateValue(expected,bare))invalid(p,"Selected archive state differs from legacy sheet; retain it or explicitly start a new character");
 const v2=playerSheetV2(record,binding.state);
 if(v2.schemaVersion!==2||v2.resources.length!==resources.length)invalid(p,"Legacy resources cannot be mapped");
 const identities=new Map<string,string>(),seen=new Set<string>();
 const signature=(r:PlayerSheetDTO["resources"][number])=>JSON.stringify([r.kind,r.level??null,r.name]);
 for(const r of resources){const k=signature(r),transport=uuid(r.id);if(identities.has(k)||seen.has(transport))invalid(p,"Ambiguous legacy resource identity");identities.set(k,transport);seen.add(transport);}
 const mapping=new Map<string,string>();
 for(const r of v2.resources){const transport=identities.get(signature(r));if(!transport||!r.sourceId||mapping.has(r.sourceId))invalid(p,"Missing legacy resource identity");mapping.set(r.sourceId,transport);}
 if(new Set(mapping.values()).size!==resources.length)invalid(p,"Ambiguous resource mapping");
 return {binding,sheet:project(record,binding.state,mapping)};
}
/** Export a private, independently reviewable copy. Caller must be the current
 * owner and use the exact committed row, not a guest snapshot or pending command.
 * This performs NO archive write. Import requires the same archive digest.
 */
export async function exportCanonicalSession(record:CharacterRecord,raw:unknown,slotId:string,sheet:CanonicalSharedSheet){
 const binding=verifyCanonicalSnapshot(record,raw,slotId,sheet);return makeSessionTransfer(record,binding.state);
}
/** Owner-side recovery of a previously committed binding with its exact resource
 * identities. The caller must fence the live version/slot and commit both at once.
 * A different source/digest or changed state is not silently reconciled.
 */
export function recoverCanonicalBinding(record:CharacterRecord,raw:unknown,slotId:string,sheet:CanonicalSharedSheet){
 const binding=verifyCanonicalSnapshot(record,raw,slotId,sheet);
 return {binding,sheet:project(record,binding.state,resourceMapping(sheet))};
}
