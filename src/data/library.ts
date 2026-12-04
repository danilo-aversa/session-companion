import {type AdventureManifest, type Backup, parseManifest, parseBackup, ImportError, MAX_ADVENTURES, BACKUP_BYTES} from "../domain/manifest";
export interface LibraryStore {
  list():Promise<AdventureManifest[]>; get(id:string):Promise<AdventureManifest|undefined>;
  importManifest(text:string):Promise<AdventureManifest>; remove(id:string):Promise<void>;
  exportBackup():Promise<string>; restoreBackup(text:string):Promise<void>; close():void;
}
const STORE="adventures";
function request<T>(r:IDBRequest<T>):Promise<T>{return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function done(tx:IDBTransaction):Promise<void>{return new Promise((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??new Error("Storage transaction aborted"));tx.onerror=()=>{};});}
async function transact<T>(db:IDBDatabase,mode:IDBTransactionMode,run:(s:IDBObjectStore)=>Promise<T>):Promise<T>{
  const tx=db.transaction(STORE,mode); const completion=done(tx);
  try { const result=await run(tx.objectStore(STORE)); await completion; return result; }
  catch(e){try{tx.abort();}catch{} await completion.catch(()=>{});throw e;}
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
    opening.onerror=()=>reject(opening.error);
    opening.onblocked=()=>reject(new Error("Storage upgrade blocked; close other tabs"));
    opening.onsuccess=()=>resolve(opening.result);
  });
  db.onversionchange=()=>db.close();
  const list=()=>transact(db,"readonly",s=>request<AdventureManifest[]>(s.getAll()));
  return {
    list,get:id=>transact(db,"readonly",s=>request<AdventureManifest|undefined>(s.get(id))),
    async importManifest(text){
      const item=parseManifest(text);
      return transact(db,"readwrite",async s=>{
        const items=await request<AdventureManifest[]>(s.getAll());
        if(items.some(a=>a.id===item.id)) throw new ImportError("Adventure ID already exists");
        if(items.length>=MAX_ADVENTURES) throw new ImportError("Library item limit reached");
        serialize([...items,item]); await request(s.add(item)); return item;
      });
    },
    remove:id=>transact(db,"readwrite",async s=>{await request(s.delete(id));}),
    exportBackup:async()=>serialize(await list()),
    async restoreBackup(text){const backup=parseBackup(text); serialize(backup.adventures);
      await transact(db,"readwrite",async s=>{await request(s.clear()); for(const item of backup.adventures) await request(s.add(item));});
    },
    close:()=>db.close()
  };
}
