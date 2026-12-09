import type {DirectoryRepository} from "./directory-repository.ts";
import {type NativeStore,type RevisionKey,type Position,revisionKey,reject} from "../domain/adventure/contracts.ts";
import {validatePackage,validatePackageArchive} from "../domain/adventure/package.ts";
import {checkLibraryLimits,summarize,makeNativeBackup,parseNativeBackup,type NativeBackupRecord} from "../domain/adventure/backup.ts";
import {createReaderIndex,checkPosition,positionKey,validateReaderState} from "../domain/adventure/reader.ts";
const KEY="adventures";
const asFile=(bytes:Uint8Array)=>new File([Uint8Array.from(bytes).buffer],"library.scbackup");
export async function openDirectoryNativeLibrary(repository:DirectoryRepository):Promise<NativeStore>{
 let closed=false;
 const active=()=>{if(closed)throw Error("Directory library closed")};
 async function read(){active();const disk=await repository.read(KEY);const records=disk.bytes?await parseNativeBackup(asFile(disk.bytes)):[];return {disk,records}}
 async function mutate<T>(fn:(records:NativeBackupRecord[])=>Promise<{result:T;changed:boolean}>):Promise<T>{const {disk,records}=await read();if(disk.recovered)throw Error("Explicit library recovery required");const out=await fn(records);if(out.changed){active();await repository.commit(KEY,disk,await makeNativeBackup(records))}return out.result}
 function required(records:NativeBackupRecord[],key:RevisionKey){const record=records.find(r=>revisionKey(r.revision)===revisionKey(key));if(!record)reject("NOT_FOUND","library","Revision not found");return record}
 async function loaded(key:RevisionKey){const {records}=await read(),record=required(records,key),p=await validatePackageArchive(record.bytes);return {record,p,index:createReaderIndex(p.adventure)}}
 async function modify(key:RevisionKey,position:Position,toggle:boolean){return mutate(async records=>{const r=required(records,key),p=await validatePackageArchive(r.bytes),pos=checkPosition(p.adventure,position),state=validateReaderState(p.adventure,r.state);if(toggle){const i=state.bookmarks.findIndex(b=>positionKey(b)===positionKey(pos));if(i<0)state.bookmarks.push(pos);else state.bookmarks.splice(i,1)}else state.position=pos;r.state=validateReaderState(p.adventure,state);return {result:r.state,changed:true}})}
 // Validate existing disk data before exposing this store. Never seed from browser cache.
 await read();
 return {
 async list(){return (await read()).records.map(r=>r.revision)},
 async importPackage(file){const p=await validatePackage(file),revision=summarize(p);return mutate<{status:"imported"|"unchanged";revision:typeof revision}>(async records=>{const old=records.find(r=>revisionKey(r.revision)===revisionKey(revision));if(old){if(old.revision.digest!==revision.digest)reject("REVISION_CONFLICT","library","Immutable revision differs");return {result:{status:"unchanged",revision:old.revision},changed:false}}checkLibraryLimits([...records.map(r=>r.revision),revision]);records.push({revision,state:{position:null,bookmarks:[]},bytes:p.bytes});return {result:{status:"imported",revision},changed:true}})},
 async get(key){const record=(await read()).records.find(r=>revisionKey(r.revision)===revisionKey(key));return record?(await validatePackageArchive(record.bytes)).adventure:undefined},
 async getMapWorkspace(key){const r=(await read()).records.find(r=>revisionKey(r.revision)===revisionKey(key));if(!r)return undefined;const p=await validatePackageArchive(r.bytes);return {title:p.adventure.manifest.title,digest:p.digest,maps:Object.freeze([...(p.adventure.maps??[])]),boundBridgeMapIds:Object.freeze([...new Set([...(p.adventure.interactions?.bridgeBindings??[]),...(p.adventure.interactions?.mapBindings??[])].map(b=>b.mapId))])}},
 async exportPackage(key){return required((await read()).records,key).bytes},
 async remove(key,expected){await mutate(async records=>{const r=required(records,key);if(r.revision.digest!==expected)reject("REVISION_CONFLICT","library","Revision changed");records.splice(records.indexOf(r),1);return {result:undefined,changed:true}})},
 async getAsset(key,assetId){const {p}=await loaded(key),asset=p.adventure.assets.find(a=>a.id===assetId),bytes=asset&&p.files.get(asset.path);if(!asset||!bytes)reject("NOT_FOUND","asset","Asset not found");return new Blob([Uint8Array.from(bytes).buffer],{type:asset.mediaType})},
 async search(key,query,filter){return (await loaded(key)).index.search(query,filter)},
 async backlinks(key,ref){return (await loaded(key)).index.backlinks(ref)},
 async getReaderState(key){return required((await read()).records,key).state},
 setPosition:(key,pos)=>modify(key,pos,false),toggleBookmark:(key,pos)=>modify(key,pos,true),
 async exportBackup(){return makeNativeBackup((await read()).records)},
 async restoreBackup(file){const staged=await parseNativeBackup(file);await mutate(async records=>{for(const r of staged){const old=records.find(x=>revisionKey(x.revision)===revisionKey(r.revision));if(old&&old.revision.digest!==r.revision.digest)reject("REVISION_CONFLICT","backup","Immutable revision differs")}records.splice(0,records.length,...staged);return {result:undefined,changed:true}})},
 close(){closed=true}
 }
}
/** Explicit migration to an empty destination only. The legacy store remains untouched. */
export async function migrateNativeLibraryToDirectory(legacy:NativeStore,repository:DirectoryRepository,reviewedBytes?:Uint8Array){const current=await repository.read(KEY);if(current.generation!==0||current.recovered)throw Error("Migration destination is not empty");const bytes=reviewedBytes??await legacy.exportBackup();await parseNativeBackup(asFile(bytes));const saved=await repository.commit(KEY,current,bytes);if(!saved.bytes)throw Error("Migration readback missing");const records=await parseNativeBackup(asFile(saved.bytes));return {revisions:records.length,generation:saved.generation}}
