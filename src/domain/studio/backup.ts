import {LIMITS,reject,validId} from "../adventure/contracts.ts";
import {unzip,writeZip,digestBytes,packageZipLimits} from "../adventure/zip.ts";
import {parseStrictJson} from "../adventure/json.ts";
import {STUDIO_LIMITS,type DraftSource} from "./contracts.ts";
import {checkBase,checkFiles,checkMetadata,checkTarget,jsonBytes,ordered,sha,shape,snapshotDigest,sourceBytes,stableId} from "./source.ts";
const outer={archive:STUDIO_LIMITS.backupBytes,total:STUDIO_LIMITS.backupBytes,entries:STUDIO_LIMITS.drafts+1,entry:(p:string)=>p==="backup.json"?LIMITS.text:STUDIO_LIMITS.backupBytes};
const inner={archive:STUDIO_LIMITS.backupBytes,total:STUDIO_LIMITS.backupBytes,entries:LIMITS.entries+1,entry:(p:string)=>p==="draft.json"?STUDIO_LIMITS.metadataBytes+4096:packageZipLimits.entry(p)};
export function checkQuota(drafts:readonly DraftSource[]){if(drafts.length>STUDIO_LIMITS.drafts||drafts.reduce((n,d)=>n+sourceBytes(d),0)>STUDIO_LIMITS.retainedBytes)reject("STUDIO_QUOTA","drafts","Draft count or retained bytes exceeds quota");}
export interface ApprovalRecord {adventureId:string;revision:string;packageDigest:string}
export function mergeApprovals(...inputs:unknown[]):ApprovalRecord[]{
 const records=new Map<string,ApprovalRecord>();
 for(const input of inputs){if(input===undefined)continue;if(!Array.isArray(input)||input.length>512)reject("STUDIO_APPROVAL_QUOTA","approvals","Invalid approval ledger");
  for(const entry of input){const o=shape(entry,["adventureId","revision","packageDigest"],[],"approvals");const adventureId=stableId(o.adventureId,"approvals"),revision=stableId(o.revision,"approvals");if(!sha(o.packageDigest))reject("STUDIO_INTEGRITY","approvals","Invalid approval digest");const key=JSON.stringify([adventureId,revision]),prior=records.get(key);if(prior&&prior.packageDigest!==o.packageDigest)reject("STUDIO_REVISION_CONFLICT","approvals","Approved revision already has different bytes; choose a new revision");records.set(key,{adventureId,revision,packageDigest:o.packageDigest});if(records.size>512)reject("STUDIO_APPROVAL_QUOTA","approvals","Approval ledger full");}
 }
 return [...records.values()].sort((a,b)=>a.adventureId.localeCompare(b.adventureId)||a.revision.localeCompare(b.revision));
}
export async function makeDraftBackup(drafts:DraftSource[],approvals:ApprovalRecord[]=[]):Promise<Uint8Array>{
 checkQuota(drafts);const files=new Map<string,Uint8Array>();
 for(const d of drafts){if(await snapshotDigest(d)!==d.digest)reject("STUDIO_INTEGRITY","draft","Invalid stored snapshot");const {files:source,...meta}=d;const entries=new Map(source);entries.set("draft.json",jsonBytes(meta));files.set("drafts/"+d.id+".zip",writeZip(ordered(entries),inner));}
 const inventory=await Promise.all([...ordered(files)].map(async([path,b])=>({path,sha256:await digestBytes(b)})));
 files.set("backup.json",jsonBytes({format:"session-companion-drafts",schemaVersion:1,inventory,approvals:mergeApprovals(approvals)}));return writeZip(ordered(files),outer);
}
export async function parseDraftBackupBundle(bytes:Uint8Array):Promise<{drafts:DraftSource[];approvals:ApprovalRecord[]}>{
 const files=await unzip(bytes,outer),index=files.get("backup.json");if(!index)reject("STUDIO_BACKUP","backup","Missing backup index");
 const root=shape(parseStrictJson(index,"backup.json"),["format","schemaVersion","inventory"],["approvals"],"backup.json");
 if(root.format!=="session-companion-drafts"||root.schemaVersion!==1||!Array.isArray(root.inventory)||root.inventory.length!==files.size-1||root.inventory.length>STUDIO_LIMITS.drafts)reject("STUDIO_BACKUP","backup","Invalid backup index");
 const expected=new Set<string>(),drafts:DraftSource[]=[];let retained=0;
 for(const i of root.inventory){const e=shape(i,["path","sha256"],[],"inventory");if(typeof e.path!=="string"||expected.has(e.path)||!sha(e.sha256))reject("STUDIO_BACKUP","inventory","Invalid inventory");const match=/^drafts\/([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\.zip$/.exec(e.path);if(!match)reject("STUDIO_BACKUP","inventory","Invalid draft path");const id=match[1]!;if(!validId(id))reject("STUDIO_BACKUP","drafts","Invalid draft ID");const b=files.get(e.path);if(!b||await digestBytes(b)!==e.sha256)reject("STUDIO_INTEGRITY",e.path,"Backup digest mismatch");expected.add(e.path);
 const source=await unzip(b,{...inner,total:Math.max(1,STUDIO_LIMITS.retainedBytes-retained+STUDIO_LIMITS.metadataBytes+4096)}),raw=source.get("draft.json");if(!raw)reject("STUDIO_BACKUP",e.path,"Missing draft metadata");source.delete("draft.json");
 const o=shape(parseStrictJson(raw,"draft.json"),["schemaVersion","id","adventureId","base","baseSnapshotDigest","targetRevision","version","digest","updatedAt","metadata"],[],"draft.json");const adventureId=stableId(o.adventureId,"adventureId"),base=checkBase(o.base,adventureId),targetRevision=checkTarget(o.targetRevision,base);
 if(o.schemaVersion!==1||o.id!==id||!sha(o.digest)||typeof o.version!=="number"||!Number.isSafeInteger(o.version)||o.version<0||typeof o.updatedAt!=="string"||!Number.isFinite(Date.parse(o.updatedAt))||!(base?sha(o.baseSnapshotDigest):o.baseSnapshotDigest===null))reject("STUDIO_BACKUP",e.path,"Invalid draft metadata");
 checkFiles(source);const d:DraftSource={schemaVersion:1,id,adventureId,base,baseSnapshotDigest:o.baseSnapshotDigest as string|null,targetRevision,version:o.version,digest:o.digest,updatedAt:o.updatedAt,metadata:checkMetadata(o.metadata),files:source};retained+=sourceBytes(d);if(retained>STUDIO_LIMITS.retainedBytes)reject("STUDIO_QUOTA","drafts","Backup exceeds retained quota");if(await snapshotDigest(d)!==d.digest)reject("STUDIO_INTEGRITY",e.path,"Draft snapshot digest mismatch");drafts.push(d);
 }checkQuota(drafts);return {drafts,approvals:mergeApprovals(root.approvals)};
}
export async function parseDraftBackup(bytes:Uint8Array):Promise<DraftSource[]>{return (await parseDraftBackupBundle(bytes)).drafts;}

