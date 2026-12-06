import {validatePlayerSheetV2,validateSheetLiveAction} from "../character/shared-sheet-actions.ts";
import {ABILITIES,SKILLS,type PlayerSheetDTO,type Ability,type Skill} from "../character/contracts.ts";
import {exact,object,arr,num,text,choice,nullable,bool,invalid,record,id} from "../character/validate.ts";
import {validateProjectionDTO} from "../map/projection-dto.ts";
import {LIVE_LIMITS,type AdventureIdentity,type LiveSeed,type SharedSheet,type LiveSnapshot,type SessionSummary,type Member,type PairRequest,type Invite,type SnapshotResult,type CommandResult,type LiveCommand,type LiveAction,type LiveConfig} from "./contracts.ts";
const enc=new TextEncoder();
const cap=["reader","projection","player"] as const;
const memberStates=["pending","approved","denied","revoked","expired"] as const;
export function uuid(v:unknown,p="id"):string {if(typeof v!=="string"||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v))invalid(p,"Invalid UUID");return v;}
export function version(v:unknown,p="version"){return num(v,p,1,Number.MAX_SAFE_INTEGER);}
export function hash(v:unknown,p="digest"){if(typeof v!=="string"||!/^[a-f0-9]{64}$/.test(v))invalid(p,"Invalid SHA256");return v;}
export function limitBytes(v:unknown,n:number,p:string){if(enc.encode(JSON.stringify(v)).length>n)invalid(p,"Payload exceeds byte limit");}
const number=(v:unknown,p:string)=>num(v,p,0,1000000);
const stat=(v:unknown,p:string)=>nullable(v,v=>num(v,p,-100000,1000000));
const when=(v:unknown,p:string)=>{if(typeof v!=="string"||v.length>64||!Number.isFinite(Date.parse(v)))invalid(p,"Invalid timestamp");return v;};
const label=(v:unknown,p:string)=>text(v,p);
export function validateAdventureIdentity(v:unknown):AdventureIdentity{const o=exact(v,["id","revision","digest","bytes"],"adventure");return {id:id(o.id,"adventure/id"),revision:id(o.revision,"adventure/revision"),digest:hash(o.digest),bytes:num(o.bytes,"adventure/bytes",1,LIVE_LIMITS.packageBytes)};}
export function validatePlayerSheet(v:unknown):PlayerSheetDTO{
 return object(v,"sheet").schemaVersion===1?validatePlayerSheetV1(v):validatePlayerSheetV2(v,x=>validatePlayerSheetV1(x,522));
}
function validatePlayerSheetV1(v:unknown,maxResources=512):PlayerSheetDTO{
 limitBytes(v,LIVE_LIMITS.sheetBytes,"sheet");const o=exact(v,["schemaVersion","name","level","hp","ac","initiative","speed","abilities","saves","skills","resources","conditions","inventory","attacks","spells"],"sheet");
 if(o.schemaVersion!==1)invalid("sheet","Unsupported schema");const hp=exact(o.hp,["max","current","temp"],"sheet/hp"),max=nullable(hp.max,v=>number(v,"hp/max")),current=nullable(hp.current,v=>number(v,"hp/current"));if(max!==null&&current!==null&&current>max)invalid("sheet/hp","Current above max");
 const resources=arr(o.resources,"sheet/resources",maxResources).map(v=>{const r=exact(v,["name","kind","current","max"],"sheet/resource",["level"]),kind=choice(r.kind,["slot","pact","charge","custom","consumable"] as const,"resource/kind"),max=number(r.max,"resource/max"),current=num(r.current,"resource/current",0,max);const base={name:label(r.name,"resource/name"),kind,max,current};if(kind==="slot"||kind==="pact")return {...base,level:num(r.level,"resource/level",1,9)};if(Object.hasOwn(r,"level"))invalid("resource/level","Unexpected level");return base;});
 return {schemaVersion:1,name:label(o.name,"sheet/name"),level:nullable(o.level,v=>num(v,"sheet/level",1,20)),hp:{max,current,temp:number(hp.temp,"hp/temp")},ac:nullable(o.ac,v=>number(v,"sheet/ac")),initiative:stat(o.initiative,"sheet/initiative"),speed:nullable(o.speed,v=>number(v,"sheet/speed")),abilities:record(o.abilities,ABILITIES,"sheet/abilities",(v,p)=>nullable(v,v=>num(v,p,1,30))) as Record<Ability,number|null>,saves:record(o.saves,ABILITIES,"sheet/saves",stat),skills:record(o.skills,Object.keys(SKILLS) as Skill[],"sheet/skills",stat),resources,conditions:arr(o.conditions,"sheet/conditions",512).map(v=>label(v,"condition")),inventory:arr(o.inventory,"sheet/inventory",512).map(v=>{const x=exact(v,["name","quantity"],"inventory");return {name:label(x.name,"inventory/name"),quantity:number(x.quantity,"inventory/quantity")};}),attacks:arr(o.attacks,"sheet/attacks",512).map(v=>{const x=exact(v,["name","bonus"],"attack");return {name:label(x.name,"attack/name"),bonus:stat(x.bonus,"attack/bonus")};}),spells:arr(o.spells,"sheet/spells",512).map(v=>{const x=exact(v,["name","level"],"spell");return {name:label(x.name,"spell/name"),level:num(x.level,"spell/level",0,9)};})};
}
export function validateSharedSheet(v:unknown):SharedSheet{
 limitBytes(v,98304,"shared-sheet");const o=object(v,"shared-sheet"),ids:string[]=[];
 const resources=arr(o.resources,"shared-sheet/resources",o.schemaVersion===2?522:512).map(v=>{const x=object(v,"resource"),{id:resourceId,...rest}=x;ids.push(uuid(resourceId,"resource/id"));return rest;});
 if(new Set(ids).size!==ids.length)invalid("resources","Duplicate resource identity");
 const sheet=validatePlayerSheet({...o,resources});return {...sheet,resources:sheet.resources.map((r,i)=>({...r,id:ids[i]!}))};
}
export function validateSeed(v:unknown):LiveSeed{const o=exact(v,["title","adventure","characters"],"seed");return {title:label(o.title,"seed/title"),adventure:validateAdventureIdentity(o.adventure),characters:arr(o.characters,"seed/characters",LIVE_LIMITS.characters).map(validatePlayerSheet)};}
export function validateSummary(v:unknown):SessionSummary{const o=exact(v,["id","title","version","status","expiresAt"],"session");return {id:uuid(o.id),title:label(o.title,"session/title"),version:version(o.version),status:choice(o.status,["active","ended"] as const,"session/status"),expiresAt:when(o.expiresAt,"session/expiresAt")};}
const member=(v:unknown):Member=>{const o=exact(v,["id","name","capability","status"],"member");return {id:uuid(o.id),name:text(o.name,"member/name",80),capability:choice(o.capability,cap,"member/capability"),status:choice(o.status,memberStates,"member/status")};};
export function validatePair(v:unknown):PairRequest{const o=exact(v,["memberId","sessionId","status"],"pair");return {memberId:uuid(o.memberId),sessionId:uuid(o.sessionId),status:choice(o.status,memberStates,"pair/status")};}
export function validateInvite(v:unknown):Invite{const o=exact(v,["id","nonce","code","expiresAt","capability"],"invite");if(typeof o.nonce!=="string"||!/^[0-9a-f]{64}$/.test(o.nonce)||typeof o.code!=="string"||!/^[0-9a-f]{10}$/.test(o.code))invalid("invite","Invalid secret format");return {id:uuid(o.id),nonce:o.nonce,code:o.code,expiresAt:when(o.expiresAt,"invite/expiresAt"),capability:choice(o.capability,cap,"invite/capability")};}
export function validateSnapshot(v:unknown):LiveSnapshot{
 const o=object(v,"snapshot"),role=choice(o.capability,["owner",...cap] as const,"snapshot/capability");
 const common={id:uuid(o.id),version:version(o.version)};
 if(role==="owner"||role==="reader"){
 const extra=role==="owner"?["members","characters","projection"]:[];exact(o,["id","title","version","status","expiresAt","capability","adventure","packageReady",...extra],"snapshot",role==="owner"?["stateAdventure"]:[]);
 const base={...common,title:label(o.title,"snapshot/title"),status:choice(o.status,["active","ended"] as const,"snapshot/status"),expiresAt:when(o.expiresAt,"snapshot/expiresAt"),adventure:validateAdventureIdentity(o.adventure),packageReady:bool(o.packageReady,"packageReady")};
 if(role==="reader"){if(base.status!=="active")invalid("snapshot","Reader cannot access ended session");return {...base,capability:"reader"};}
 const members=arr(o.members,"snapshot/members",48).map(member);
 const characters=arr(o.characters,"snapshot/characters",LIVE_LIMITS.characters).map(v=>{const c=exact(v,["id","sheet","assignedMemberId"],"character",["canonical"]),sheet=validateSharedSheet(c.sheet);if(Object.hasOwn(c,"canonical")&&(c.canonical!==true||sheet.schemaVersion!==2))invalid("character","Invalid canonical capability");return {id:uuid(c.id),sheet,assignedMemberId:nullable(c.assignedMemberId,v=>uuid(v)),...(c.canonical===true?{canonical:true as const}:{})};});
 if(new Set(members.map(m=>m.id)).size!==members.length||new Set(characters.map(c=>c.id)).size!==characters.length)invalid("snapshot","Duplicate identities");
 const stateAdventure=Object.hasOwn(o,"stateAdventure")?validateAdventureIdentity(o.stateAdventure):undefined;if(stateAdventure&&(!base.packageReady||stateAdventure.id!==base.adventure.id||stateAdventure.revision===base.adventure.revision&&JSON.stringify(stateAdventure)!==JSON.stringify(base.adventure)||stateAdventure.digest===base.adventure.digest&&JSON.stringify(stateAdventure)!==JSON.stringify(base.adventure)))invalid("snapshot/stateAdventure","Invalid original state identity");
 return {...base,capability:"owner",members,characters,projection:validateProjectionDTO(o.projection),...(stateAdventure?{stateAdventure}:{})};
 }
 if(o.status!=="active")invalid("snapshot/status","Guest cannot access ended session");
 if(role==="projection"){exact(o,["id","version","status","capability","projection"],"snapshot");return {...common,status:"active",capability:"projection",projection:validateProjectionDTO(o.projection)};}
 exact(o,["id","version","status","capability","character"],"snapshot");const c=nullable(o.character,v=>{const x=exact(v,["id","sheet"],"character",["canonical"]),sheet=validateSharedSheet(x.sheet);if(Object.hasOwn(x,"canonical")&&(x.canonical!==true||sheet.schemaVersion!==2))invalid("character","Invalid canonical capability");return {id:uuid(x.id),sheet,...(x.canonical===true?{canonical:true as const}:{})};});return {...common,status:"active",capability:"player",character:c};
}
export function validateSnapshotResult(v:unknown):SnapshotResult{const o=object(v,"result");switch(o.kind){case "denied":exact(o,["kind"],"result");return {kind:"denied"};case "unchanged":exact(o,["kind","version"],"result");return {kind:"unchanged",version:version(o.version)};case "snapshot":exact(o,["kind","snapshot"],"result");return {kind:"snapshot",snapshot:validateSnapshot(o.snapshot)};default:return invalid("result","Unknown result");}}
export function validateCommandResult(v:unknown):CommandResult{const o=object(v,"receipt");switch(o.kind){case "applied":case "duplicate":exact(o,["kind","version"],"receipt");return {kind:o.kind,version:version(o.version)};case "conflict":exact(o,["kind","version"],"receipt",["snapshot"]);return {kind:o.kind,version:version(o.version),...(o.snapshot===undefined?{}:{snapshot:validateSnapshot(o.snapshot)})};case "denied":case "invalid":case "rate-limited":exact(o,["kind"],"receipt");return {kind:o.kind};default:return invalid("receipt","Unknown result");}}
export function validateAction(v:unknown):LiveAction{const o=object(v,"action");switch(o.kind){
 case "approve":case "deny":case "revoke":exact(o,["kind","memberId"],"action");return {kind:o.kind,memberId:uuid(o.memberId)};
 case "assign":exact(o,["kind","memberId","characterId"],"action");return {kind:o.kind,memberId:uuid(o.memberId),characterId:nullable(o.characterId,v=>uuid(v))};
 case "rotate-invites":case "end":case "package-ready":case "blackout":exact(o,["kind"],"action");return {kind:o.kind};
 case "publish":exact(o,["kind","projection"],"action");limitBytes(o.projection,LIVE_LIMITS.projectionBytes,"projection");return {kind:o.kind,projection:validateProjectionDTO(o.projection)};
 case "play":case "inventory":case "rest":return validateSheetLiveAction(v,uuid);
 case "hp":{exact(o,["kind","characterId","current","temp"],"action",["max"]);const current=number(o.current,"current"),maximum=Object.hasOwn(o,"max")?num(o.max,"max",1,1000000):undefined;if(maximum!==undefined&&current>maximum)invalid("action/current","Current HP above maximum");return {kind:o.kind,characterId:uuid(o.characterId),current,temp:number(o.temp,"temp"),...(maximum===undefined?{}:{max:maximum})};}
 case "resource":exact(o,["kind","characterId","resourceId","current"],"action");return {kind:o.kind,characterId:uuid(o.characterId),resourceId:uuid(o.resourceId),current:number(o.current,"current")};
 case "condition":exact(o,["kind","characterId","name","active"],"action");return {kind:o.kind,characterId:uuid(o.characterId),name:label(o.name,"condition"),active:bool(o.active,"active")};
 default:return invalid("action","Unknown command");}}
export function validateCommand(v:unknown):LiveCommand{limitBytes(v,LIVE_LIMITS.commandBytes,"command");const o=exact(v,["schemaVersion","sessionId","requestId","expectedVersion","action"],"command",["writeScope"]);if(o.schemaVersion!==1)invalid("command","Unsupported schema");const action=validateAction(o.action);
 if(Object.hasOwn(o,"writeScope")&&(o.writeScope!=="assigned-canonical"||!["hp","resource","condition","play","inventory","rest"].includes(action.kind)))invalid("command","Invalid write scope");
 return {schemaVersion:1,sessionId:uuid(o.sessionId),requestId:uuid(o.requestId),expectedVersion:version(o.expectedVersion),action,...(o.writeScope==="assigned-canonical"?{writeScope:"assigned-canonical" as const}:{})};}
export function validateLiveConfig(v:unknown):LiveConfig{
 const o=exact(v,["url","publishableKey"],"config");if(typeof o.url!=="string"||typeof o.publishableKey!=="string"||o.url.length>2048||o.publishableKey.length>4096)invalid("config","Invalid public configuration");
 let url:URL;try{url=new URL(o.url);}catch{return invalid("config/url","Invalid URL");}
 const loopback=["localhost","127.0.0.1","[::1]"].includes(url.hostname);if((url.protocol!=="https:"&&!(url.protocol==="http:"&&loopback))||url.username||url.password||url.search||url.hash||url.pathname!=="/")invalid("config/url","HTTPS origin (HTTP loopback only) required");
 const key=o.publishableKey;let acceptable=/^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
 if(!acceptable&&key.split(".").length===3){try{const payload=JSON.parse(atob(key.split(".")[1]!.replaceAll("-","+").replaceAll("_","/")));acceptable=payload.role==="anon";}catch{/* reject */}}
 if(!acceptable)invalid("config/key","Publishable or legacy anon key only; never use service role");
 return {url:url.origin,publishableKey:key};
}
