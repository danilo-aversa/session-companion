import {type AdventureManifest, type Backup, parseManifest, parseBackup, ImportError, MAX_ADVENTURES, BACKUP_BYTES} from "../domain/manifest";
export interface LibraryStore {
  list():Promise<AdventureManifest[]>; get(id:string):Promise<AdventureManifest|undefined>;
  importManifest(text:string):Promise<AdventureManifest>; remove(id:string,expected?:AdventureManifest):Promise<void>;
  exportBackup():Promise<string>; restoreBackup(text:string):Promise<void>; close():void;
}
export class LibraryConflictError extends Error { override name="LibraryConflictError"; }
const STORE="adventures";
function transact<T>(db:IDBDatabase,mode:IDBTransactionMode,run:(s:IDBObjectStore,finish:(value:T)=>void,fail:(reason:unknown)=>void)=>void):Promise<T>{
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(STORE,mode);
    let result:T;let ready=false;let failed=false;let failure:unknown;
    const finish=(value:T)=>{result=value;ready=true;};
    const fail=(reason:unknown)=>{failed=true;failure=reason;try{tx.abort();}catch{}};
    tx.oncomplete=()=>{if(failed)reject(failure);else if(!ready)reject(new Error("Storage transaction completed without result"));else resolve(result);};
    tx.onabort=()=>reject(failed?failure:tx.error??new Error("Storage transaction aborted"));
    // Request failures abort by default. Never prevent default or resolve before commit.
    tx.onerror=()=>{};
    try{run(tx.objectStore(STORE),finish,fail);}catch(e){fail(e);}
  });
}
function serialize(items:AdventureManifest[]):string {
  const backup:Backup={schemaVersion:1,kind:"session-companion-backup",adventures:items};
  const text=JSON.stringify(backup);
  if(new TextEncoder().encode(text).byteLength>BACKUP_BYTES) throw new ImportError("Library exceeds portable backup limit");
  return text;
}
export async function openLibrary():Promise<LibraryStore>{
  const opening=indexedDB.open("session-companion-local",1);
  opening.onupgradeneeded=()=>{opening.result.createObjectStore(STORE,{keyPath:"id"});};
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    let blocked=false;
    opening.onerror=()=>reject(opening.error);
    opening.onblocked=()=>{blocked=true;reject(new Error("Storage upgrade blocked; close other tabs"));};
    opening.onsuccess=()=>{if(blocked)opening.result.close();else resolve(opening.result);};
  });
  db.onversionchange=()=>db.close();
  const list=()=>transact<AdventureManifest[]>(db,"readonly",(s,finish)=>{const r=s.getAll();r.onsuccess=()=>finish(r.result as AdventureManifest[]);});
  return {
    list,get:id=>transact<AdventureManifest|undefined>(db,"readonly",(s,finish)=>{const r=s.get(id);r.onsuccess=()=>finish(r.result as AdventureManifest|undefined);}),
    async importManifest(text){
      const item=parseManifest(text);
      return transact<AdventureManifest>(db,"readwrite",(s,finish,fail)=>{
        const r=s.getAll();
        r.onsuccess=()=>{try{
          const items=r.result as AdventureManifest[];
          if(items.some(a=>a.id===item.id)) throw new ImportError("Adventure ID already exists");
          if(items.length>=MAX_ADVENTURES) throw new ImportError("Library item limit reached");
          serialize([...items,item]); const add=s.add(item);add.onsuccess=()=>finish(item);
        }catch(e){fail(e);}};
      });
    },
    remove:(id,expected)=>transact<void>(db,"readwrite",(s,finish,fail)=>{
      const remove=()=>{const r=s.delete(id);r.onsuccess=()=>finish(undefined);};
      if(!expected){remove();return;}
      // Snapshot the primitive fields before issuing the asynchronous read.
      const snapshot={...expected};
      const read=s.get(id);
      read.onsuccess=()=>{try{
        const current=read.result as AdventureManifest|undefined;
        if(!current||current.schemaVersion!==snapshot.schemaVersion||current.id!==snapshot.id||
          current.title!==snapshot.title||current.summary!==snapshot.summary){
          fail(new LibraryConflictError("Adventure changed or was removed since confirmation. Review the current library before deleting."));return;
        }
        // Compare and delete within the same serialized readwrite transaction.
        remove();
      }catch(e){fail(e);}};
    }),
    exportBackup:async()=>serialize(await list()),
    async restoreBackup(text){
      const backup=parseBackup(text);serialize(backup.adventures);
      await transact<void>(db,"readwrite",(s,finish)=>{
        // Queue clear and all inserts during the same active transaction. A thrown
        // request or asynchronous request error aborts the entire replacement.
        s.clear();for(const item of backup.adventures)s.add(item);finish(undefined);
      });
    },
    close:()=>db.close()
  };
}
