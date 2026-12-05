import {LIMITS,reject,revisionKey,validId,type RevisionSummary,type ReaderState,type PackageFile} from "./contracts.ts";
import {validatePackageBytes} from "./package.ts";
import {validateReaderState} from "./reader.ts";
import {backupZipLimits,unzip,writeZip,readBounded,digestBytes} from "./zip.ts";
import {parseStrictJson} from "./json.ts";
export interface NativeBackupRecord {revision:RevisionSummary;state:ReaderState;bytes:Uint8Array}
export const nativeBackupFormat="session-companion-native-backup";
export function summarize(p:{adventure:{manifest:{id:string;revision:string;title:string;summary:string}};digest:string;bytes:Uint8Array}):RevisionSummary{
 const {id,revision,title,summary}=p.adventure.manifest;return {id,revision,title,summary,digest:p.digest,bytes:p.bytes.length};
}
export function checkLibraryLimits(records:RevisionSummary[]){
 if(records.length>LIMITS.revisions||records.reduce((n,r)=>n+r.bytes,0)>LIMITS.library)reject("LIBRARY_LIMIT","library","Native library exceeds 64 revisions or 64 MiB of original packages");
}
function object(v:unknown,keys:string[],p:string):Record<string,unknown>{
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))reject("BACKUP_SCHEMA",p,"Unexpected or missing backup fields");return v as Record<string,unknown>;
}
function archivePath(i:number){return "packages/"+String(i).padStart(3,"0")+".scadventure";}
export async function makeNativeBackup(records:NativeBackupRecord[]):Promise<Uint8Array>{
 checkLibraryLimits(records.map(r=>r.revision));const keys=new Set<string>();const files=new Map<string,Uint8Array>();
 const revisions=[];
 for(const [i,record] of records.entries()){
  const {revision,state,bytes}=record,key=revisionKey(revision),path=archivePath(i);
  if(keys.has(key))reject("BACKUP_DUPLICATE",path,"Duplicate revision");keys.add(key);
  if(bytes.length!==revision.bytes||await digestBytes(bytes)!==revision.digest)reject("INTEGRITY",path,"Stored original bytes differ from revision digest");
  revisions.push({id:revision.id,revision:revision.revision,digest:revision.digest,path,state});files.set(path,bytes);
 }
 files.set("backup.json",new TextEncoder().encode(JSON.stringify({format:nativeBackupFormat,schemaVersion:1,revisions})));
 return writeZip(files,backupZipLimits);
}
export async function parseNativeBackup(file:PackageFile):Promise<NativeBackupRecord[]>{
 const bytes=await readBounded(file,LIMITS.backup),files=await unzip(bytes,backupZipLimits),index=files.get("backup.json");
 if(!index)reject("BACKUP_SCHEMA","backup.json","Missing backup index");
 const root=object(parseStrictJson(index,"backup.json"),["format","schemaVersion","revisions"],"backup.json");
 if(root.format!==nativeBackupFormat||root.schemaVersion!==1||!Array.isArray(root.revisions)||root.revisions.length>LIMITS.revisions)reject("BACKUP_VERSION","backup.json","Invalid backup format/version or revision count");
 const out:NativeBackupRecord[]=[],keys=new Set<string>();let total=0;
 for(const [i,entry] of root.revisions.entries()){
  const path=archivePath(i),o=object(entry,["id","revision","digest","path","state"],"backup.json");
  if(!validId(o.id)||!validId(o.revision)||typeof o.digest!=="string"||!/^[a-f0-9]{64}$/.test(o.digest)||o.path!==path)reject("BACKUP_SCHEMA","backup.json","Invalid revision descriptor");
  const key=revisionKey({id:o.id,revision:o.revision});if(keys.has(key))reject("BACKUP_DUPLICATE",path,"Duplicate revision");keys.add(key);
  const original=files.get(path);if(!original)reject("MISSING_FILE",path,"Missing original package");
  total+=original.length;if(total>LIMITS.library)reject("LIBRARY_LIMIT",path,"Original packages exceed library limit");
  const p=await validatePackageBytes(original),revision=summarize(p);
  if(revision.id!==o.id||revision.revision!==o.revision||revision.digest!==o.digest)reject("INTEGRITY",path,"Package identity or digest differs from backup index");
  out.push({revision,state:validateReaderState(p.adventure,o.state),bytes:original});
 }
 if(files.size!==out.length+1)reject("UNDECLARED_FILE","backup.json","Unexpected backup entries");
 return out;
}
