import {type NativeStore,type RevisionKey,type RevisionSummary,type ReaderState,type Position,type Adventure,type ValidatedPackage,revisionKey,reject} from "../domain/adventure/contracts.ts";
import {validatePackageArchive,validatePackage} from "../domain/adventure/package.ts";
import {checkLibraryLimits,summarize,makeNativeBackup,parseNativeBackup,type NativeBackupRecord} from "../domain/adventure/backup.ts";
import {createReaderIndex,checkPosition,positionKey,validateReaderState,type ReaderIndex} from "../domain/adventure/reader.ts";
import {digestBytes} from "../domain/adventure/zip.ts";
const META="revisions",RAW="packages";
interface Meta {key:string;revision:RevisionSummary;state:ReaderState}
interface Raw {key:string;bytes:Uint8Array}
interface Cached {key:string;digest:string;adventure:Adventure;files:Map<string,Uint8Array>;index:ReaderIndex}
type Finish<T>=(value:T)=>void;
type Fail=(error:unknown)=>void;
function tx<T>(db:IDBDatabase,mode:IDBTransactionMode,run:(meta:IDBObjectStore,raw:IDBObjectStore,finish:Finish<T>,fail:Fail)=>void):Promise<T>{
 return new Promise((resolve,rejectPromise)=>{
  const transaction=db.transaction([META,RAW],mode);let value:T,ready=false,failed=false,error:unknown;
  const finish=(v:T)=>{value=v;ready=true;};
  const fail=(e:unknown)=>{failed=true;error=e;try{transaction.abort();}catch{}};
  transaction.oncomplete=()=>{if(failed)rejectPromise(error);else if(!ready)rejectPromise(new Error("Native transaction completed without result"));else resolve(value);};
  transaction.onabort=()=>rejectPromise(failed?error:transaction.error??new Error("Native transaction aborted"));
  transaction.onerror=()=>{};
  try{run(transaction.objectStore(META),transaction.objectStore(RAW),finish,fail);}catch(e){fail(e);}
 });
}
function request<T>(r:IDBRequest<T>,fail:Fail,success:(v:T)=>void){r.onsuccess=()=>{try{success(r.result);}catch(e){fail(e);}};}
const emptyState=():ReaderState=>({position:null,bookmarks:[]});
function required(meta:Meta|undefined):Meta{if(!meta)reject("NOT_FOUND","library","Revision not found");return meta;}
function payload(raw:Raw|undefined,meta:Meta):Uint8Array{if(!raw||!(raw.bytes instanceof Uint8Array)||raw.bytes.length!==meta.revision.bytes)reject("INTEGRITY","library","Missing or invalid original package bytes");return raw.bytes;}
export async function openNativeLibrary(repository?:import("./directory-repository.ts").DirectoryRepository):Promise<NativeStore>{
 if(repository){const {openDirectoryNativeLibrary}=await import("./directory-native-library.ts");return openDirectoryNativeLibrary(repository)}
 const opening=indexedDB.open("session-companion-native",1);
 opening.onupgradeneeded=()=>{const db=opening.result;db.createObjectStore(META,{keyPath:"key"});db.createObjectStore(RAW,{keyPath:"key"});};
 const db=await new Promise<IDBDatabase>((resolve,rejectPromise)=>{
  let blocked=false;opening.onerror=()=>rejectPromise(opening.error);
  opening.onblocked=()=>{blocked=true;rejectPromise(new Error("Native storage upgrade blocked; close other tabs"));};
  opening.onsuccess=()=>{if(blocked)opening.result.close();else resolve(opening.result);};
 });
 let cache:Cached|null=null,closed=false;
 const close=()=>{closed=true;cache=null;db.close();};db.onversionchange=close;
 const metaFor=(key:RevisionKey)=>tx<Meta>(db,"readonly",(m,_r,finish,fail)=>request(m.get(revisionKey(key)),fail,v=>finish(required(v as Meta|undefined))));
 const list=()=>tx<RevisionSummary[]>(db,"readonly",(m,_r,finish,fail)=>request(m.getAll(),fail,items=>finish((items as Meta[]).map(x=>x.revision))));
 const snapshot=(key:RevisionKey)=>tx<{meta:Meta;bytes:Uint8Array|null;cached:Cached|null}|null>(db,"readonly",(m,r,finish,fail)=>{
  const k=revisionKey(key);
  request(m.get(k),fail,v=>{const meta=v as Meta|undefined;if(!meta){finish(null);return;}
   if(cache?.key===k&&cache.digest===meta.revision.digest){finish({meta,bytes:null,cached:cache});return;}
   request(r.get(k),fail,raw=>finish({meta,bytes:payload(raw as Raw|undefined,meta),cached:null}));
  });
 });
 async function load(key:RevisionKey):Promise<Cached|undefined>{
  const s=await snapshot(key);if(!s)return undefined;if(s.cached)return s.cached;
  const p=await validatePackageArchive(s.bytes!);
  if(p.digest!==s.meta.revision.digest||revisionKey(p.adventure.manifest)!==s.meta.key)reject("INTEGRITY","library","Stored package digest or identity mismatch");
  const next={key:s.meta.key,digest:p.digest,adventure:p.adventure,files:p.files,index:createReaderIndex(p.adventure)};
  if(!closed)cache=next;return next;
 }
 async function requireLoaded(key:RevisionKey):Promise<Cached>{const loaded=await load(key);if(!loaded)reject("NOT_FOUND","library","Revision not found");return loaded;}
 async function modifyState(key:RevisionKey,position:Position,toggle:boolean):Promise<ReaderState>{
  const loaded=await requireLoaded(key),pos=checkPosition(loaded.adventure,position),k=revisionKey(key);
  return tx<ReaderState>(db,"readwrite",(m,_r,finish,fail)=>request(m.get(k),fail,v=>{
   const meta=required(v as Meta|undefined);if(meta.revision.digest!==loaded.digest)reject("REVISION_CONFLICT","reader","Revision changed during reading");
   const state=validateReaderState(loaded.adventure,meta.state);
   if(toggle){const id=positionKey(pos),index=state.bookmarks.findIndex(p=>positionKey(p)===id);if(index>=0)state.bookmarks.splice(index,1);else state.bookmarks.push(pos);}
   else state.position=pos;
   const next=validateReaderState(loaded.adventure,state);
   request(m.put({...meta,state:next}),fail,()=>finish(next));
  }));
 }
 return {
  list,
  async importPackage(file){
   const p:ValidatedPackage=await validatePackage(file),revision=summarize(p),k=revisionKey(revision);
   return tx(db,"readwrite",(m,r,finish,fail)=>request(m.getAll(),fail,v=>{
    const all=v as Meta[],existing=all.find(x=>x.key===k);
    if(existing){if(existing.revision.digest!==revision.digest)reject("REVISION_CONFLICT","library","Same adventure/revision has different original bytes");request(r.get(k),fail,value=>{const original=payload(value as Raw|undefined,existing);if(original.length!==p.bytes.length||!original.every((v,i)=>v===p.bytes[i]))reject("INTEGRITY","library","Stored revision bytes differ; restore from a verified backup");finish({status:"unchanged" as const,revision:existing.revision});});return;}
    checkLibraryLimits([...all.map(x=>x.revision),revision]);
    r.add({key:k,bytes:p.bytes} satisfies Raw);m.add({key:k,revision,state:emptyState()} satisfies Meta);
    finish({status:"imported" as const,revision});
   }));
  },
  async get(key){const loaded=await load(key);return loaded?structuredClone(loaded.adventure):undefined;},
  async getMapWorkspace(key){const loaded=await load(key);if(!loaded)return undefined;return {title:loaded.adventure.manifest.title,digest:loaded.digest,maps:Object.freeze([...(loaded.adventure.maps??[])]),boundBridgeMapIds:Object.freeze([...new Set([...(loaded.adventure.interactions?.bridgeBindings??[]),...(loaded.adventure.interactions?.mapBindings??[])].map(b=>b.mapId))])};},
  async exportPackage(key){
   const result=await tx<{meta:Meta;bytes:Uint8Array}>(db,"readonly",(m,r,finish,fail)=>request(m.get(revisionKey(key)),fail,v=>{
    const meta=required(v as Meta|undefined);request(r.get(meta.key),fail,p=>finish({meta,bytes:payload(p as Raw|undefined,meta)}));
   }));
   if(await digestBytes(result.bytes)!==result.meta.revision.digest)reject("INTEGRITY","library","Stored package digest differs");
   return result.bytes;
  },
  async remove(key,expectedDigest){
   const k=revisionKey(key);await tx<void>(db,"readwrite",(m,r,finish,fail)=>request(m.get(k),fail,v=>{
    const meta=required(v as Meta|undefined);if(meta.revision.digest!==expectedDigest)reject("REVISION_CONFLICT","library","Revision changed since confirmation");
    m.delete(k);r.delete(k);finish(undefined);
   }));if(cache?.key===k)cache=null;
  },
  async getAsset(key,assetId){const a=await requireLoaded(key),descriptor=a.adventure.assets.find(x=>x.id===assetId);if(!descriptor)reject("NOT_FOUND","asset","Asset not found");const bytes=a.files.get(descriptor.path);if(!bytes)reject("INTEGRITY","asset","Asset bytes missing");return new Blob([Uint8Array.from(bytes).buffer],{type:descriptor.mediaType});},
  async search(key,query,filter){return (await requireLoaded(key)).index.search(query,filter);},
  async backlinks(key,ref){return (await requireLoaded(key)).index.backlinks(ref);},
  async getReaderState(key){const m=await metaFor(key);return m.state;},
  setPosition:(key,pos)=>modifyState(key,pos,false),
  toggleBookmark:(key,pos)=>modifyState(key,pos,true),
  async exportBackup(){
   const records=await tx<NativeBackupRecord[]>(db,"readonly",(m,r,finish,fail)=>request(m.getAll(),fail,v=>{
    const all=v as Meta[];request(r.getAll(),fail,raw=>{
     const byKey=new Map((raw as Raw[]).map(x=>[x.key,x]));
     if(byKey.size!==all.length)reject("INTEGRITY","library","Metadata and package count differ");
     finish(all.map(meta=>({revision:meta.revision,state:meta.state,bytes:payload(byKey.get(meta.key),meta)})));
    });
   }));return makeNativeBackup(records);
  },
  async restoreBackup(file){
   // Validate every nested package and reading position before opening write transaction.
   const records=await parseNativeBackup(file);
   await tx<void>(db,"readwrite",(m,r,finish,fail)=>request(m.getAll(),fail,v=>{
    const current=new Map((v as Meta[]).map(x=>[x.key,x.revision.digest]));
    for(const record of records){const old=current.get(revisionKey(record.revision));if(old&&old!==record.revision.digest)reject("REVISION_CONFLICT","backup","Backup contains different bytes under an existing immutable revision");}
    m.clear();r.clear();
    for(const record of records){const key=revisionKey(record.revision);r.add({key,bytes:record.bytes} satisfies Raw);m.add({key,revision:record.revision,state:record.state} satisfies Meta);}
    finish(undefined);
   }));cache=null;
  },
  close
 };
}
