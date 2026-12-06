import {LIMITS,PackageError,reject,validId,type Adventure,type ValidatedPackage} from "../adventure/contracts.ts";
import {canonicalPath,digestBytes,packageZipLimits,writeZip,unzip} from "../adventure/zip.ts";
import {parseStrictJson} from "../adventure/json.ts";
import {validatePackageArchive} from "../adventure/package.ts";
import {STUDIO_LIMITS,type DraftBase,type DraftEdit,type DraftMetadata,type DraftSource,type DraftSummary,type DraftValidation} from "./contracts.ts";
export const utf8=(s:string)=>new TextEncoder().encode(s);
export const jsonBytes=(v:unknown)=>utf8(JSON.stringify(v,null,2)+"\n");
export const ordered=<T>(files:ReadonlyMap<string,T>)=>new Map([...files].sort(([a],[b])=>a<b?-1:a>b?1:0));
export const sha=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
export function stableId(v:unknown,path:string):string{if(!validId(v))reject("STUDIO_ID",path,"Invalid stable ID");return v;}
export function shape(v:unknown,required:readonly string[],optional:readonly string[],p:string):Record<string,unknown>{
 if(!v||typeof v!=="object"||Array.isArray(v))reject("STUDIO_SCHEMA",p,"Expected object");
 const o=v as Record<string,unknown>;if(required.some(k=>!Object.hasOwn(o,k))||Object.keys(o).some(k=>!required.includes(k)&&!optional.includes(k)))reject("STUDIO_SCHEMA",p,"Missing or unknown field");return o;
}
export function draftPath(path:string):boolean{return typeof path==="string"&&canonicalPath(path)&&(path==="manifest.json"||path==="interactions/session.json"||/^(?:chapters\/.+\.md|entities\/.+\.json|maps\/.+\.json|assets\/.+\.(?:png|jpe?g|webp))$/.test(path));}
export function checkFiles(files:ReadonlyMap<string,Uint8Array>):number{
 if(!(files instanceof Map)||files.size<1||files.size>LIMITS.entries||!files.has("manifest.json"))reject("STUDIO_LIMIT","draft","Invalid file count or missing manifest");
 let total=0,text=0;const names=new Set<string>();
 for(const [p,b] of files){if(!draftPath(p)||names.has(p.toLowerCase()))reject("STUDIO_PATH",p,"Invalid or duplicate source path");names.add(p.toLowerCase());
  if(!(b instanceof Uint8Array)||b.byteLength>packageZipLimits.entry(p))reject("STUDIO_LIMIT",p,"Entry exceeds limit");total+=b.byteLength;
  if(/\.(?:md|json)$/.test(p))text+=b.byteLength;
  if(total>LIMITS.total||text>16*1024*1024)reject("STUDIO_LIMIT",p,"Source exceeds total limit");
 }return total;
}
export function checkMetadata(v:unknown):DraftMetadata{
 const o=shape(v,["brief","plan","review"],[],"metadata");if(typeof o.brief!=="string"||typeof o.plan!=="string"||typeof o.review!=="string"||utf8(JSON.stringify(o)).byteLength>STUDIO_LIMITS.metadataBytes)reject("STUDIO_LIMIT","metadata","Invalid or oversized authoring metadata");
 return {brief:o.brief,plan:o.plan,review:o.review};
}
export function checkBase(v:unknown,adventureId:string):DraftBase|null{
 if(v===null)return null;const o=shape(v,["id","revision","digest"],[],"base");if(o.id!==adventureId||!sha(o.digest))reject("STUDIO_BASE","base","Invalid base identity/digest");
 return {id:adventureId,revision:stableId(o.revision,"base/revision"),digest:o.digest};
}
export function checkTarget(v:unknown,base:DraftBase|null):string{
 const revision=stableId(v,"targetRevision");if(base?.revision===revision)reject("STUDIO_REVISION","manifest.json","Target revision must differ from immutable base");return revision;
}
export const emptyMetadata=():DraftMetadata=>({brief:"",plan:"",review:""});
export function sourceBytes(d:DraftSource):number{return checkFiles(d.files)+utf8(JSON.stringify(checkMetadata(d.metadata))).byteLength;}
export function summary(d:DraftSource):DraftSummary{const {id,adventureId,base,targetRevision,version,digest,updatedAt}=d;return {id,adventureId,base,targetRevision,version,digest,updatedAt,bytes:sourceBytes(d)};}
export async function snapshotDigest(d:Pick<DraftSource,"adventureId"|"base"|"targetRevision"|"metadata"|"files">):Promise<string>{
 checkFiles(d.files);checkMetadata(d.metadata);
 const inventory=await Promise.all([...ordered(d.files)].map(async([path,bytes])=>[path,bytes.byteLength,await digestBytes(bytes)]));
 return digestBytes(utf8(JSON.stringify([1,d.adventureId,d.base,d.targetRevision,d.metadata.brief,d.metadata.plan,d.metadata.review,inventory])));
}
export async function makeDraft(adventureId:string,base:DraftBase|null,targetRevision:string,files:Map<string,Uint8Array>,metadata=emptyMetadata()):Promise<DraftSource>{
 stableId(adventureId,"adventureId");checkBase(base,adventureId);checkTarget(targetRevision,base);checkFiles(files);checkMetadata(metadata);
 const d:DraftSource={schemaVersion:1,id:crypto.randomUUID(),adventureId,base,baseSnapshotDigest:null,targetRevision,version:0,digest:"",updatedAt:new Date().toISOString(),metadata:{...metadata},files:new Map([...files].map(([p,b])=>[p,Uint8Array.from(b)]))};d.digest=await snapshotDigest(d);if(base)d.baseSnapshotDigest=d.digest;return d;
}
export function editFiles(source:ReadonlyMap<string,Uint8Array>,edits:readonly DraftEdit[]):Map<string,Uint8Array>{
 if(!Array.isArray(edits)||edits.length>STUDIO_LIMITS.operations)reject("STUDIO_LIMIT","edits","Too many edits");
 const next=new Map(source),seen=new Set<string>();let total=checkFiles(source);
 for(const edit of edits){if(!edit||!draftPath(edit.path)||seen.has(edit.path.toLowerCase()))reject("STUDIO_PATH","edits","Invalid or repeated edit path");seen.add(edit.path.toLowerCase());const old=next.get(edit.path);
  if(edit.kind==="remove"){if(!old||edit.path==="manifest.json")reject("STUDIO_CONFLICT",edit.path,"Cannot remove missing file or manifest");total-=old.byteLength;next.delete(edit.path);}
  else if(edit.kind==="add"||edit.kind==="replace"){if((edit.kind==="add")===Boolean(old))reject("STUDIO_CONFLICT",edit.path,"File existence mismatch");if(!(edit.bytes instanceof Uint8Array)||edit.bytes.byteLength>packageZipLimits.entry(edit.path))reject("STUDIO_LIMIT",edit.path,"Entry exceeds limit");total+=edit.bytes.byteLength-(old?.byteLength??0);if(total>LIMITS.total)reject("STUDIO_LIMIT",edit.path,"Source exceeds total limit");next.set(edit.path,Uint8Array.from(edit.bytes));}
  else reject("STUDIO_SCHEMA","edits","Unknown operation");
 }checkFiles(next);return next;
}
export async function packDraft(d:Pick<DraftSource,"adventureId"|"base"|"targetRevision"|"files">):Promise<ValidatedPackage>{
 checkFiles(d.files);checkTarget(d.targetRevision,d.base);const bytes=writeZip(ordered(d.files));
 const validated=await validatePackageArchive(bytes);
 if(validated.adventure.manifest.id!==d.adventureId||validated.adventure.manifest.revision!==d.targetRevision)reject("STUDIO_REVISION","manifest.json","Manifest identity/target does not match draft");
 const {adventure,digest}=validated;return {adventure,digest,bytes};
}
export function editorialAdvisories(adventure:Adventure){
 return adventure.chapters.flatMap(c=>c.sections.filter(s=>s.blocks.length===0).map(s=>({code:"EDITORIAL_EMPTY_SECTION",path:adventure.manifest.chapters.find(d=>d.id===c.id)!.path,message:"Review empty section "+s.id})));
}
export async function validateDraft(d:DraftSource):Promise<DraftValidation>{
 const token={draftId:d.id,version:d.version,digest:d.digest};try{if(await snapshotDigest(d)!==d.digest)reject("STUDIO_INTEGRITY","draft","Snapshot digest mismatch");const p=await packDraft(d);return {...token,ok:true,package:p,advisories:editorialAdvisories(p.adventure)};}catch(e){if(!(e instanceof PackageError))throw e;return {...token,ok:false,diagnostic:e.diagnostic};}
}
export async function forkDraft(bytes:Uint8Array,targetRevision:string):Promise<DraftSource>{
 const p=await validatePackageArchive(bytes),m=p.adventure.manifest,base={id:m.id,revision:m.revision,digest:p.digest};checkTarget(targetRevision,base);
 // Preserve all original source entries, including the manifest. The author or patch
 // must explicitly declare the new revision in manifest.json before final approval.
 return makeDraft(m.id,base,targetRevision,p.files);
}

/** Explicit external source import, never an approved library revision. */
export async function importDraftSource(bytes:Uint8Array):Promise<DraftSource>{const files=await unzip(bytes);checkFiles(files);const o=parseStrictJson(files.get("manifest.json")!,"manifest.json");if(!o||typeof o!=="object"||Array.isArray(o))reject("STUDIO_SCHEMA","manifest.json","Expected manifest object");const m=o as Record<string,unknown>;if(m.format!=="session-companion-adventure"||(m.schemaVersion!==1&&m.schemaVersion!==2&&m.schemaVersion!==3))reject("STUDIO_SCHEMA","manifest.json","Unsupported source format");return makeDraft(stableId(m.id,"manifest.json"),null,stableId(m.revision,"manifest.json"),files);}
