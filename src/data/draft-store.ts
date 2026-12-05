import {LIMITS,reject,type PackageFile} from "../domain/adventure/contracts.ts";
import {readBounded} from "../domain/adventure/zip.ts";
import {STUDIO_LIMITS,type DraftStore,type DraftSource,type DraftEdit,type DraftMetadata,type PatchReview,type DraftSummary} from "../domain/studio/contracts.ts";
import {checkMetadata,checkTarget,editFiles,forkDraft,importDraftSource,snapshotDigest,summary,validateDraft,packDraft} from "../domain/studio/source.ts";
import {createTemplate} from "../domain/studio/templates.ts";
import {stagePatch} from "../domain/studio/patch.ts";
import {makeDraftBackup,parseDraftBackupBundle,mergeApprovals,type ApprovalRecord} from "../domain/studio/backup.ts";
const DRAFTS="drafts",META="meta";
type Finish<T>=(v:T)=>void;type Fail=(e:unknown)=>void;
function req<T>(r:IDBRequest<T>,fail:Fail,next:(v:T)=>void){r.onsuccess=()=>{try{next(r.result);}catch(e){fail(e);}};}
function transact<T>(db:IDBDatabase,mode:IDBTransactionMode,run:(s:IDBObjectStore,m:IDBObjectStore,done:Finish<T>,fail:Fail)=>void):Promise<T>{
 return new Promise((resolve,rejectPromise)=>{const t=db.transaction([DRAFTS,META],mode);let value:T,ready=false,failed=false,error:unknown;
  const fail=(e:unknown)=>{failed=true;error=e;try{t.abort();}catch{/* already aborted */}};
  t.oncomplete=()=>{if(failed)rejectPromise(error);else if(!ready)rejectPromise(Error("Draft transaction missing result"));else resolve(value);};t.onabort=()=>rejectPromise(failed?error:t.error??Error("Draft transaction aborted"));t.onerror=()=>{};
  try{run(t.objectStore(DRAFTS),t.objectStore(META),v=>{value=v;ready=true;},fail);}catch(e){fail(e);}
 });
}
function required(d:DraftSource|undefined):DraftSource{if(!d)reject("STUDIO_NOT_FOUND","draft","Draft not found");return d;}
function cas(d:DraftSource,version:number){if(!Number.isSafeInteger(version)||d.version!==version)reject("STUDIO_CONFLICT","draft","Draft version changed; reload before saving");}
function nextVersion(raw:unknown,n=1):number{const v=raw===undefined?0:raw;if(typeof v!=="number"||!Number.isSafeInteger(v)||v<0||v+n>Number.MAX_SAFE_INTEGER)reject("STUDIO_INTEGRITY","draft","Invalid version counter");return v+n;}
export async function openDraftStore(repository?:import('./directory-repository.ts').DirectoryRepository):Promise<DraftStore>{
 if(repository){const {openDirectoryDraftStore}=await import('./directory-draft-store.ts');return openDirectoryDraftStore(repository)}
 const o=indexedDB.open("session-companion-studio",1);o.onupgradeneeded=()=>{o.result.createObjectStore(DRAFTS,{keyPath:"id"});o.result.createObjectStore(META);};
 const db=await new Promise<IDBDatabase>((resolve,rejectPromise)=>{let blocked=false;o.onblocked=()=>{blocked=true;rejectPromise(Error("Studio upgrade blocked"));};o.onerror=()=>rejectPromise(o.error);o.onsuccess=()=>{if(blocked)o.result.close();else resolve(o.result);};});db.onversionchange=()=>db.close();
 const backupSnapshot=()=>transact<{drafts:DraftSource[];approvals:ApprovalRecord[]}>(db,"readonly",(s,m,done,fail)=>req(s.getAll(),fail,v=>req(m.get("approvals"),fail,a=>done({drafts:v as DraftSource[],approvals:mergeApprovals(a)}))));
 const get=(id:string)=>transact<DraftSource|undefined>(db,"readonly",(s,_m,done,fail)=>req(s.get(id),fail,v=>done(v as DraftSource|undefined)));
 const index=(v:unknown):DraftSummary[]=>{if(v===undefined)return [];if(!Array.isArray(v)||v.length>STUDIO_LIMITS.drafts||v.some(x=>!x||!Number.isSafeInteger(x.bytes)||x.bytes<0))reject("STUDIO_INTEGRITY","draft","Invalid draft index");return v as DraftSummary[];};
 const commit=(draft:DraftSource,expected:number|null)=>transact<DraftSource>(db,"readwrite",(s,m,done,fail)=>req(m.get("index"),fail,v=>{
  const rows=index(v),existing=rows.find(d=>d.id===draft.id);
  if(expected===null){if(existing)reject("STUDIO_CONFLICT","draft","Draft already exists");}else if(!existing||existing.version!==expected)reject("STUDIO_CONFLICT","draft","Draft changed");
  const others=rows.filter(d=>d.id!==draft.id),bytes=summary(draft).bytes;
  if(others.length+1>STUDIO_LIMITS.drafts||others.reduce((n,d)=>n+d.bytes,bytes)>STUDIO_LIMITS.retainedBytes)reject("STUDIO_QUOTA","drafts","Draft count or retained bytes exceeds quota");
  req(m.get("sequence"),fail,raw=>{const version=nextVersion(raw),next={...draft,version,updatedAt:new Date().toISOString()};req(m.put(version,"sequence"),fail,()=>req(m.put([...others,summary(next)],"index"),fail,()=>req(s.put(next),fail,()=>done(next))));});
 }));
 async function current(id:string){return required(await get(id));}
 async function save(id:string,expectedVersion:number,edits:readonly DraftEdit[],metadata?:DraftMetadata,targetRevision?:string){
  const before=await current(id);cas(before,expectedVersion);const draft={...before,files:editFiles(before.files,edits),metadata:metadata===undefined?before.metadata:checkMetadata(metadata),targetRevision:targetRevision===undefined?before.targetRevision:checkTarget(targetRevision,before.base)};draft.digest=await snapshotDigest(draft);return commit(draft,expectedVersion);
 }
 async function reviewPatch(id:string,file:PackageFile){const before=await current(id),bytes=await readBounded(file,STUDIO_LIMITS.patchBytes);return (await stagePatch(before,bytes)).review;}
 async function applyPatch(id:string,expectedVersion:number,file:PackageFile,review:PatchReview){const before=await current(id);cas(before,expectedVersion);if(review.draftId!==id||review.version!==expectedVersion||review.digest!==before.digest)reject("PATCH_STALE","patch","Review is stale");const staged=await stagePatch(before,await readBounded(file,STUDIO_LIMITS.patchBytes));if(staged.review.candidateDigest!==review.candidateDigest||staged.review.targetRevision!==review.targetRevision)reject("PATCH_STALE","patch","Reviewed candidate differs");return commit(staged.draft,expectedVersion);}
 return {list:()=>transact<DraftSummary[]>(db,"readonly",(_s,m,done,fail)=>req(m.get("index"),fail,v=>done(index(v).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt))))),get,
 create:async(template,title)=>commit(await createTemplate(template,title),null),
 fork:async(file,targetRevision)=>commit(await forkDraft(await readBounded(file,LIMITS.archive),targetRevision),null),
 importSource:async file=>commit(await importDraftSource(await readBounded(file,LIMITS.archive)),null),
 save,validate:async id=>validateDraft(await current(id)),reviewPatch,applyPatch,
 async approve(id,expectedVersion,expectedDigest){const before=await current(id);cas(before,expectedVersion);if(before.digest!==expectedDigest||await snapshotDigest(before)!==expectedDigest)reject("STUDIO_STALE","draft","Validation snapshot changed");const p=await packDraft(before);return transact(db,"readwrite",(_s,m,done,fail)=>req(m.get("index"),fail,v=>{const row=index(v).find(x=>x.id===id);if(!row||row.version!==expectedVersion||row.digest!==expectedDigest)reject("STUDIO_STALE","draft","Validation snapshot changed");req(m.get("approvals"),fail,a=>{const ledger=mergeApprovals(a,[{adventureId:before.adventureId,revision:before.targetRevision,packageDigest:p.digest}]);req(m.put(ledger,"approvals"),fail,()=>done(p));});}));},
 async exportBackup(){const {drafts,approvals}=await backupSnapshot();return makeDraftBackup(drafts,approvals);},
 async restoreBackup(file){const {drafts:rows,approvals}=await parseDraftBackupBundle(await readBounded(file,STUDIO_LIMITS.backupBytes));await transact<void>(db,"readwrite",(s,m,done,fail)=>req(m.get("approvals"),fail,a=>{const ledger=mergeApprovals(a,approvals);req(m.get("sequence"),fail,raw=>{const end=nextVersion(raw,rows.length+1);req(s.clear(),fail,()=>{let cursor=0;const summaries:DraftSummary[]=[];const insert=()=>{const row=rows[cursor++];if(!row){req(m.put(end,"sequence"),fail,()=>req(m.put(summaries,"index"),fail,()=>req(m.put(ledger,"approvals"),fail,()=>done(undefined))));return;}const restored={...row,version:end-rows.length+cursor-1,updatedAt:new Date().toISOString()};summaries.push(summary(restored));req(s.put(restored),fail,insert);};insert();});});}));},
 async remove(id,expectedVersion){await transact<void>(db,"readwrite",(s,m,done,fail)=>req(m.get("index"),fail,v=>{const rows=index(v),d=rows.find(x=>x.id===id);if(!d||d.version!==expectedVersion)reject("STUDIO_CONFLICT","draft","Draft changed");req(s.delete(id),fail,()=>req(m.put(rows.filter(x=>x.id!==id),"index"),fail,()=>done(undefined)));}));},
 close(){db.close();}};
}
