import type {DirectoryRepository} from "./directory-repository.ts";
import {LIMITS,reject,type PackageFile} from "../domain/adventure/contracts.ts";
import {readBounded} from "../domain/adventure/zip.ts";
import {STUDIO_LIMITS,type DraftStore,type DraftSource,type DraftEdit,type DraftMetadata,type PatchReview} from "../domain/studio/contracts.ts";
import {checkMetadata,checkTarget,editFiles,forkDraft,importDraftSource,snapshotDigest,summary,validateDraft,packDraft} from "../domain/studio/source.ts";
import {createTemplate} from "../domain/studio/templates.ts";
import {stagePatch} from "../domain/studio/patch.ts";
import {makeDraftBackup,parseDraftBackupBundle,mergeApprovals,checkQuota,type ApprovalRecord} from "../domain/studio/backup.ts";
const KEY="drafts";
type Data={sequence:number;drafts:DraftSource[];approvals:ApprovalRecord[]};
async function decode(bytes:Uint8Array|null):Promise<Data>{if(!bytes)return {sequence:0,drafts:[],approvals:[]};if(bytes.length<9||bytes.length>STUDIO_LIMITS.backupBytes+8)throw Error("Invalid draft repository");const sequence=Number(new DataView(bytes.buffer,bytes.byteOffset,8).getBigUint64(0));if(!Number.isSafeInteger(sequence)||sequence<0)throw Error("Invalid draft sequence");const parsed=await parseDraftBackupBundle(bytes.slice(8));if(parsed.drafts.some(d=>d.version>sequence))throw Error("Invalid draft version");return {sequence,...parsed}}
async function encode(data:Data){const backup=await makeDraftBackup(data.drafts,data.approvals),bytes=new Uint8Array(backup.length+8);new DataView(bytes.buffer).setBigUint64(0,BigInt(data.sequence));bytes.set(backup,8);return bytes}
function next(data:Data){if(!Number.isSafeInteger(data.sequence+1))throw Error("Draft sequence exhausted");return ++data.sequence}
function required(data:Data,id:string){const d=data.drafts.find(d=>d.id===id);if(!d)reject("STUDIO_NOT_FOUND","draft","Draft not found");return d}
function cas(d:DraftSource,v:number){if(!Number.isSafeInteger(v)||d.version!==v)reject("STUDIO_CONFLICT","draft","Draft version changed")}
export async function openDirectoryDraftStore(repo:DirectoryRepository):Promise<DraftStore>{
 let closed=false;const active=()=>{if(closed)throw Error("Draft store closed")};
 async function read(){active();const disk=await repo.read(KEY);return {disk,data:await decode(disk.bytes)}}
 async function mutate<T>(fn:(data:Data)=>Promise<T>){const {disk,data}=await read();if(disk.recovered)throw Error("Explicit draft recovery required");const value=await fn(data);active();await repo.commit(KEY,disk,await encode(data));return value}
 async function commit(draft:DraftSource,expected:number|null){return mutate(async data=>{const old=data.drafts.find(d=>d.id===draft.id);if(expected===null?!!old:!old||old.version!==expected)reject("STUDIO_CONFLICT","draft","Draft changed");const nextDraft={...draft,version:next(data),updatedAt:new Date().toISOString()};data.drafts=[...data.drafts.filter(d=>d.id!==draft.id),nextDraft];checkQuota(data.drafts);return nextDraft})}
 const get=async(id:string)=>(await read()).data.drafts.find(d=>d.id===id);
 const current=async(id:string)=>required((await read()).data,id);
 async function save(id:string,expected:number,edits:readonly DraftEdit[],metadata?:DraftMetadata,targetRevision?:string){const before=await current(id);cas(before,expected);const draft={...before,files:editFiles(before.files,edits),metadata:metadata===undefined?before.metadata:checkMetadata(metadata),targetRevision:targetRevision===undefined?before.targetRevision:checkTarget(targetRevision,before.base)};draft.digest=await snapshotDigest(draft);return commit(draft,expected)}
 async function reviewPatch(id:string,file:PackageFile){return (await stagePatch(await current(id),await readBounded(file,STUDIO_LIMITS.patchBytes))).review}
 async function applyPatch(id:string,expected:number,file:PackageFile,review:PatchReview){const before=await current(id);cas(before,expected);if(review.draftId!==id||review.version!==expected||review.digest!==before.digest)reject("PATCH_STALE","patch","Review is stale");const staged=await stagePatch(before,await readBounded(file,STUDIO_LIMITS.patchBytes));if(staged.review.candidateDigest!==review.candidateDigest||staged.review.targetRevision!==review.targetRevision)reject("PATCH_STALE","patch","Reviewed candidate differs");return commit(staged.draft,expected)}
 await read();return {
 async list(){return (await read()).data.drafts.map(summary).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))},get,
 create:async(t,title)=>commit(await createTemplate(t,title),null),fork:async(file,target)=>commit(await forkDraft(await readBounded(file,LIMITS.archive),target),null),importSource:async file=>commit(await importDraftSource(await readBounded(file,LIMITS.archive)),null),
 save,validate:async id=>validateDraft(await current(id)),reviewPatch,applyPatch,
 async approve(id,expected,digest){return mutate(async data=>{const before=required(data,id);cas(before,expected);if(before.digest!==digest||await snapshotDigest(before)!==digest)reject("STUDIO_STALE","draft","Validation snapshot changed");const p=await packDraft(before);data.approvals=mergeApprovals(data.approvals,[{adventureId:before.adventureId,revision:before.targetRevision,packageDigest:p.digest}]);return p})},
 async exportBackup(){const {data}=await read();return makeDraftBackup(data.drafts,data.approvals)},
 async restoreBackup(file){const staged=await parseDraftBackupBundle(await readBounded(file,STUDIO_LIMITS.backupBytes));await mutate(async data=>{data.approvals=mergeApprovals(data.approvals,staged.approvals);data.sequence=Math.max(data.sequence,...staged.drafts.map(d=>d.version));data.drafts=staged.drafts.map(d=>({...d,version:next(data),updatedAt:new Date().toISOString()}));checkQuota(data.drafts)})},
 async remove(id,expected){await mutate(async data=>{cas(required(data,id),expected);data.drafts=data.drafts.filter(d=>d.id!==id);next(data)})},close(){closed=true}
 }
}
export async function migrateDraftsToDirectory(legacy:DraftStore,repo:DirectoryRepository,reviewedBytes?:Uint8Array){const disk=await repo.read(KEY);if(disk.generation!==0||disk.recovered)throw Error("Migration destination not empty");const parsed=await parseDraftBackupBundle(reviewedBytes??await legacy.exportBackup());const sequence=Math.max(0,...parsed.drafts.map(d=>d.version));const committed=await repo.commit(KEY,disk,await encode({sequence,...parsed}));const verified=await decode(committed.bytes);return {drafts:verified.drafts.length,approvals:verified.approvals.length,generation:committed.generation}}
