import {LIMITS,reject,validId} from "../adventure/contracts.ts";
import {unzip,writeZip,digestBytes} from "../adventure/zip.ts";
import {parseStrictJson} from "../adventure/json.ts";
import {STUDIO_LIMITS,type DraftSource} from "./contracts.ts";
import {checkBase,checkFiles,checkMetadata,checkTarget,jsonBytes,ordered,sha,shape,snapshotDigest,sourceBytes,stableId} from "./source.ts";
const limits={archive:STUDIO_LIMITS.backupBytes,total:STUDIO_LIMITS.backupBytes,entries:STUDIO_LIMITS.drafts*(LIMITS.entries+1)+1,entry:(p:string)=>p==="backup.json"?LIMITS.text:p.endsWith("/draft.json")?STUDIO_LIMITS.metadataBytes+4096:/\.(png|jpe?g|webp)$/.test(p)?LIMITS.asset:LIMITS.text};
export function checkQuota(drafts:readonly DraftSource[]){if(drafts.length>STUDIO_LIMITS.drafts||drafts.reduce((n,d)=>n+sourceBytes(d),0)>STUDIO_LIMITS.retainedBytes)reject("STUDIO_QUOTA","drafts","Draft count or retained bytes exceeds quota");}
export async function makeDraftBackup(drafts:DraftSource[]):Promise<Uint8Array>{
 checkQuota(drafts);const files=new Map<string,Uint8Array>(),ids:string[]=[];
 for(const d of drafts){if(await snapshotDigest(d)!==d.digest)reject("STUDIO_INTEGRITY","draft","Invalid stored snapshot");ids.push(d.id);const {files:source,...meta}=d;files.set("drafts/"+d.id+"/draft.json",jsonBytes(meta));for(const [p,b] of source)files.set("drafts/"+d.id+"/source/"+p,b);}
 const inventory=await Promise.all([...ordered(files)].map(async([path,b])=>({path,sha256:await digestBytes(b)})));
 files.set("backup.json",jsonBytes({format:"session-companion-drafts",schemaVersion:1,ids,inventory}));return writeZip(ordered(files),limits);
}
export async function parseDraftBackup(bytes:Uint8Array):Promise<DraftSource[]>{
 const files=await unzip(bytes,limits),index=files.get("backup.json");if(!index)reject("STUDIO_BACKUP","backup","Missing backup index");
 const root=shape(parseStrictJson(index,"backup.json"),["format","schemaVersion","ids","inventory"],[],"backup.json");
 if(root.format!=="session-companion-drafts"||root.schemaVersion!==1||!Array.isArray(root.ids)||root.ids.length>STUDIO_LIMITS.drafts||new Set(root.ids).size!==root.ids.length||!Array.isArray(root.inventory)||root.inventory.length!==files.size-1)reject("STUDIO_BACKUP","backup","Invalid backup index");
 const expected=new Set<string>();for(const i of root.inventory){const e=shape(i,["path","sha256"],[],"inventory");if(typeof e.path!=="string"||e.path==="backup.json"||expected.has(e.path)||!sha(e.sha256))reject("STUDIO_BACKUP","inventory","Invalid inventory");const b=files.get(e.path);if(!b||await digestBytes(b)!==e.sha256)reject("STUDIO_INTEGRITY",e.path,"Backup digest mismatch");expected.add(e.path);}
 const drafts:DraftSource[]=[];
 for(const id of root.ids){if(!validId(id)||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id))reject("STUDIO_BACKUP","drafts","Invalid draft ID");const prefix="drafts/"+id+"/",metaPath=prefix+"draft.json",raw=files.get(metaPath);if(!raw)reject("STUDIO_BACKUP",metaPath,"Missing draft metadata");
  expected.delete(metaPath);const o=shape(parseStrictJson(raw,metaPath),["schemaVersion","id","adventureId","base","baseSnapshotDigest","targetRevision","version","digest","updatedAt","metadata"],[],metaPath);
  const adventureId=stableId(o.adventureId,"adventureId"),base=checkBase(o.base,adventureId),targetRevision=checkTarget(o.targetRevision,base);
  if(o.schemaVersion!==1||o.id!==id||!sha(o.digest)||typeof o.version!=="number"||!Number.isSafeInteger(o.version)||o.version<0||typeof o.updatedAt!=="string"||!Number.isFinite(Date.parse(o.updatedAt))||!(base?sha(o.baseSnapshotDigest):o.baseSnapshotDigest===null))reject("STUDIO_BACKUP",metaPath,"Invalid draft metadata");
  const source=new Map<string,Uint8Array>();for(const [p,b] of files)if(p.startsWith(prefix+"source/")){source.set(p.slice((prefix+"source/").length),b);expected.delete(p);}checkFiles(source);
  const d:DraftSource={schemaVersion:1,id,adventureId,base,baseSnapshotDigest:o.baseSnapshotDigest as string|null,targetRevision,version:o.version,digest:o.digest,updatedAt:o.updatedAt,metadata:checkMetadata(o.metadata),files:source};if(await snapshotDigest(d)!==d.digest)reject("STUDIO_INTEGRITY",metaPath,"Draft snapshot digest mismatch");drafts.push(d);
 }
 if(expected.size)reject("STUDIO_BACKUP","backup","Unexpected backup entry");checkQuota(drafts);return drafts;
}
