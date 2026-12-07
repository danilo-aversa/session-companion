// Player-only browser vault. The resume secret never enters a URL, localStorage,
// or a service-worker cache. IndexedDB stores an authenticated ciphertext and
// a non-extractable, origin-local WebCrypto key in one atomic record.
export type PlayerVaultValue={record:unknown;expiresAt:number;retired:boolean};
type Row={id:string;key:CryptoKey;iv:Uint8Array;cipher:ArrayBuffer};
const DB="session-companion-player-resume-v1",STORE="credentials",SLOT="player",LIMIT=8192,TTL=24*60*60*1000;
const enc=new TextEncoder(),dec=new TextDecoder("utf-8",{fatal:true}),aad=enc.encode(DB+":"+SLOT);
let cached:PlayerVaultValue|null=null,revision:string|null=null,loaded=false,tail:Promise<unknown>=Promise.resolve();
function checked(v:unknown):PlayerVaultValue{
 if(!v||typeof v!=="object"||Array.isArray(v))throw Error("Invalid saved Player credential");
 const x=v as PlayerVaultValue;
 if(Object.keys(x).sort().join(",")!=="expiresAt,record,retired"||!Number.isSafeInteger(x.expiresAt)||x.expiresAt<=0||x.expiresAt>Date.now()+TTL+60000||typeof x.retired!=="boolean")throw Error("Invalid saved Player credential");
 return x;
}
function db():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB,1);let done=false;
  const timer=setTimeout(()=>{done=true;reject(Error("Player credential storage unavailable"))},5000);
  req.onupgradeneeded=()=>req.result.createObjectStore(STORE);
  req.onerror=()=>{clearTimeout(timer);done=true;reject(Error("Player credential storage unavailable"))};
  req.onblocked=()=>{clearTimeout(timer);done=true;reject(Error("Player credential storage blocked"))};
  req.onsuccess=()=>{clearTimeout(timer);if(done){req.result.close();return}done=true;resolve(req.result)};
 });
}
async function readRow():Promise<Row|undefined>{
 const d=await db();try{return await new Promise((resolve,reject)=>{const tx=d.transaction(STORE,"readonly"),req=tx.objectStore(STORE).get(SLOT);tx.oncomplete=()=>resolve(req.result as Row|undefined);tx.onabort=tx.onerror=()=>reject(Error("Player credential read failed"))})}finally{d.close()}
}
// A write/delete is conditional on the exact encrypted record read earlier.
// This also fences a late token update or exit racing another browser tab.
async function replaceRow(expected:string|null,next:Row|null){
 const d=await db();try{await new Promise<void>((resolve,reject)=>{
  const tx=d.transaction(STORE,"readwrite"),store=tx.objectStore(STORE),req=store.get(SLOT);
  req.onsuccess=()=>{const old=req.result as Row|undefined;if((old?.id??null)!==expected){tx.abort();return}if(next)store.put(next,SLOT);else store.delete(SLOT)};
  tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(Error("Player credential changed or storage unavailable"));
 })}finally{d.close()}
}
async function decrypt(row:Row):Promise<PlayerVaultValue>{
 if(typeof row.id!=="string"||!/^[a-f0-9-]{36}$/.test(row.id)||!(row.iv instanceof Uint8Array)||row.iv.length!==12||!(row.cipher instanceof ArrayBuffer)||row.cipher.byteLength>LIMIT+16||row.cipher.byteLength<16||row.key?.extractable!==false)throw Error("Invalid encrypted Player credential");
 return checked(JSON.parse(dec.decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:Uint8Array.from(row.iv).buffer,additionalData:aad},row.key,row.cipher))));
}
function serial<T>(fn:()=>Promise<T>){const job=tail.then(fn);tail=job.catch(()=>undefined);return job}
export function playerVaultValue(){return cached&&cached.expiresAt>Date.now()?cached:null}
export function playerVaultLoaded(){return loaded}
export function loadPlayerVault(){return serial(async()=>{
 loaded=false;cached=null;revision=null;const row=await readRow();
 if(row){const value=await decrypt(row);if(value.expiresAt<=Date.now()){await replaceRow(row.id,null)}else{cached=value;revision=row.id}}
 loaded=true;return playerVaultValue();
})}
async function commitValue(value:PlayerVaultValue){
 if(!loaded)throw Error("Player credential storage not checked");const valid=checked(value),bytes=enc.encode(JSON.stringify(valid));if(valid.expiresAt<=Date.now()||bytes.length>LIMIT)throw Error("Player credential expired or too large");
 const key=await crypto.subtle.generateKey({name:"AES-GCM",length:256},false,["encrypt","decrypt"]),iv=crypto.getRandomValues(new Uint8Array(12)),cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv:Uint8Array.from(iv).buffer,additionalData:aad},key,bytes);
 const row:Row={id:crypto.randomUUID(),key,iv,cipher};await replaceRow(revision,row);
 const confirmed=await readRow();if(!confirmed||confirmed.id!==row.id||JSON.stringify(await decrypt(confirmed))!==JSON.stringify(valid))throw Error("Player credential storage was not confirmed");
 cached=valid;revision=row.id;
}
export function savePlayerVault(value:PlayerVaultValue,expected:PlayerVaultValue|null){return serial(async()=>{if(playerVaultValue()!==expected)throw Error("Player credential changed");await commitValue(value)})}
export function retirePlayerVault(matches:(value:PlayerVaultValue)=>boolean){return serial(async()=>{const value=playerVaultValue();if(value&&!value.retired&&matches(value))await commitValue({...value,retired:true})})}
export function clearPlayerVault(matches:(value:PlayerVaultValue)=>boolean){return serial(async()=>{if(!loaded)throw Error("Player credential storage not checked");if(cached&&!matches(cached))throw Error("Player credential changed");if(revision!==null)await replaceRow(revision,null);cached=null;revision=null})}
export const playerResumeLifetime=()=>Date.now()+TTL;
// One modern cloud Player per origin at a time. Never start a second claim
// or let two tabs replace each other's live peer and pending command.
let held=false,requesting=false,lockTicket=0;
export const playerBrowserLockTicket=()=>held?lockTicket:null;
export async function acquirePlayerBrowserLock():Promise<()=>void>{
 if(!navigator.locks)throw Error("This browser does not support safe Player recovery. Open the current QR in an updated browser.");
 if(held||requesting)throw Error("Player already connected in this tab");
 let release!:()=>void,granted!:(release:()=>void)=>void,failed!:(e:unknown)=>void;
 const hold=new Promise<void>(r=>{release=r}),ready=new Promise<()=>void>((r,j)=>{granted=r;failed=j});
 requesting=true;
 let job:Promise<void>;try{job=navigator.locks.request<void>(DB,{ifAvailable:true,mode:"exclusive"},async lock=>{
  requesting=false;
  if(!lock){failed(Error("Player already open in another tab. Close that tab before reconnecting."));return}
  held=true;lockTicket++;
  let done=false;granted(()=>{if(done)return;done=true;held=false;release()});await hold;
 })}catch(e){requesting=false;throw e}
 void job.catch(e=>{requesting=false;held=false;failed(e)});
 return ready;
}
