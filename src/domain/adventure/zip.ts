import {LIMITS,reject,type PackageFile} from "./contracts.ts";
const enc=new TextEncoder(), decoder=new TextDecoder("utf-8",{fatal:true});
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
export function crc32(bytes:Uint8Array):number{let c=0xffffffff;for(const x of bytes)c=(c>>>8)^crcTable[(c^x)&255]!;return (c^0xffffffff)>>>0;}
export function decodeText(bytes:Uint8Array,path:string):string{try{return decoder.decode(bytes);}catch{return reject("UTF8",path,"Invalid UTF-8");}}
export function canonicalPath(path:string):boolean{return path.length<=240&&/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.[a-z0-9]+$/.test(path)&&!/[\r\n]/.test(path);}
export async function readBounded(file:PackageFile,max:number):Promise<Uint8Array>{if(!Number.isSafeInteger(file.size)||file.size<0||file.size>max)reject("LIMIT","archive","File exceeds archive limit");const data=new Uint8Array(await file.arrayBuffer());if(data.length!==file.size||data.length>max)reject("LIMIT","archive","File size mismatch");return data;}
interface ZipLimits {archive:number;total:number;entries:number;entry:(path:string)=>number}
export const packageZipLimits:ZipLimits={archive:LIMITS.archive,total:LIMITS.total,entries:LIMITS.entries,entry:p=>/\.(?:png|jpg|jpeg|webp)$/.test(p)?LIMITS.asset:LIMITS.text};
export const backupZipLimits:ZipLimits={archive:LIMITS.backup,total:LIMITS.backup,entries:LIMITS.revisions+1,entry:p=>p==="backup.json"?LIMITS.positions:LIMITS.archive};
interface Entry{path:string;method:number;flags:number;crc:number;compressed:number;size:number;offset:number;start:number;end:number}
function assert(ok:unknown,code:string,path:string,message:string):asserts ok{if(!ok)reject(code,path,message);}
function checkExtra(bytes:Uint8Array,path:string){const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);for(let i=0;i<bytes.length;){assert(i+4<=bytes.length,"ZIP_EXTRA",path,"Truncated extra field");const type=d.getUint16(i,true),n=d.getUint16(i+2,true);assert(i+4+n<=bytes.length,"ZIP_EXTRA",path,"Truncated extra field");assert(type===0x5455||type===0x7875,"ZIP_EXTRA",path,"Unsupported ZIP extra field");i+=4+n;}}
async function inflate(bytes:Uint8Array,size:number,path:string):Promise<Uint8Array>{
 const output=new Uint8Array(size);let offset=0;
 try{
  let inputOffset=0;
  const input=new ReadableStream<Uint8Array<ArrayBuffer>>({pull(controller){if(inputOffset>=bytes.length){controller.close();return;}const end=Math.min(bytes.length,inputOffset+4096);controller.enqueue(Uint8Array.from(bytes.subarray(inputOffset,end)));inputOffset=end;}});
  const stream=input.pipeThrough(new DecompressionStream("deflate-raw"));
  const reader=stream.getReader();
  try{while(true){const {done,value}=await reader.read();if(done)break;if(offset+value.length>size){await reader.cancel();reject("ZIP_SIZE",path,"Actual decompressed size exceeds declaration");}output.set(value,offset);offset+=value.length;}}finally{reader.releaseLock();}
 }catch(e){if(e instanceof Error&&e.name==="PackageError")throw e;reject("ZIP_DEFLATE",path,"Invalid or unsupported DEFLATE stream");}
 assert(offset===size,"ZIP_SIZE",path,"Actual decompressed size differs");return output;
}
export async function unzip(bytes:Uint8Array,limits:ZipLimits=packageZipLimits):Promise<Map<string,Uint8Array>>{
 const n=bytes.length;assert(n>=22&&n<=limits.archive,"ZIP_SIZE","archive","Invalid archive size");
 const d=new DataView(bytes.buffer,bytes.byteOffset,n),u16=(i:number)=>d.getUint16(i,true),u32=(i:number)=>d.getUint32(i,true);
 // Require EOCD without comment, single disk, ZIP32. No arbitrary trailing/prefix payload.
 const e=n-22;assert(u32(e)===0x06054b50&&u16(e+20)===0,"ZIP_EOCD","archive","Invalid ZIP end record or unsupported comment");
 const count=u16(e+10),cdSize=u32(e+12),cdOffset=u32(e+16);
 assert(u16(e+4)===0&&u16(e+6)===0&&u16(e+8)===count&&count>0&&count<=limits.entries&&cdOffset+cdSize===e,"ZIP_DIRECTORY","archive","Invalid central directory or entry limit");
 const entries:Entry[]=[],names=new Set<string>();let p=cdOffset,total=0;
 for(let i=0;i<count;i++){
  assert(p+46<=e&&u32(p)===0x02014b50,"ZIP_DIRECTORY","archive","Invalid central directory entry");
  const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),compressed=u32(p+20),size=u32(p+24),nameLen=u16(p+28),extraLen=u16(p+30),commentLen=u16(p+32),disk=u16(p+34),external=u32(p+38),offset=u32(p+42),next=p+46+nameLen+extraLen+commentLen;
  assert(next<=e&&nameLen>0&&commentLen===0&&disk===0,"ZIP_DIRECTORY","archive","Unsupported or truncated entry");
  const rawName=bytes.subarray(p+46,p+46+nameLen);assert(rawName.every(v=>v>=32&&v<127),"ZIP_PATH","archive","ZIP paths must be ASCII");const path=decodeText(rawName,"archive");
  assert(canonicalPath(path),"ZIP_PATH",path,"Invalid canonical path");
  assert(!names.has(path.toLowerCase()),"ZIP_DUPLICATE",path,"Duplicate canonical path");names.add(path.toLowerCase());
  assert((flags&~0x080e)===0&&(method===0||method===8),"ZIP_METHOD",path,"Encryption or unsupported ZIP flags/method");
  assert(method!==0||((flags&6)===0&&compressed===size),"ZIP_SIZE",path,"Invalid stored entry");
  const unix=(external>>>16)&0xf000;
  assert((external&0x10)===0&&(unix===0||unix===0x8000),"ZIP_TYPE",path,"Directory, symlink or special entry rejected");
  checkExtra(bytes.subarray(p+46+nameLen,p+46+nameLen+extraLen),path);
  total+=size;assert(size<=limits.entry(path)&&total<=limits.total&&compressed<=limits.archive,"ZIP_LIMIT",path,"Declared uncompressed size exceeds limits");
  assert(offset+30<=cdOffset&&u32(offset)===0x04034b50,"ZIP_LOCAL",path,"Invalid local header");
  const ln=u16(offset+26),le=u16(offset+28),start=offset+30+ln+le;
  assert(start<=cdOffset&&start+compressed<=cdOffset&&ln===nameLen&&bytes.subarray(offset+30,offset+30+ln).every((v,j)=>v===rawName[j]),"ZIP_LOCAL",path,"Local name or bounds differ");
  assert(u16(offset+6)===flags&&u16(offset+8)===method,"ZIP_LOCAL",path,"Local flags or method differ");
  checkExtra(bytes.subarray(offset+30+ln,start),path);
  let end=start+compressed;
  if(flags&8){
   assert(end+12<=cdOffset,"ZIP_DESCRIPTOR",path,"Missing data descriptor");
   if(u32(end)===0x08074b50)end+=4;
   assert(end+12<=cdOffset&&u32(end)===crc&&u32(end+4)===compressed&&u32(end+8)===size,"ZIP_DESCRIPTOR",path,"Descriptor mismatch");end+=12;
   assert([0,crc].includes(u32(offset+14))&&[0,compressed].includes(u32(offset+18))&&[0,size].includes(u32(offset+22)),"ZIP_LOCAL",path,"Local descriptor declarations differ");
  }else assert(u32(offset+14)===crc&&u32(offset+18)===compressed&&u32(offset+22)===size,"ZIP_LOCAL",path,"Local size or CRC differs");
  entries.push({path,method,flags,crc,compressed,size,offset,start,end});p=next;
 }
 assert(p===e,"ZIP_DIRECTORY","archive","Extra central directory data");
 let last=0;for(const a of [...entries].sort((a,b)=>a.offset-b.offset)){assert(a.offset===last,"ZIP_OVERLAP",a.path,"Overlapping or unaccounted local data");last=a.end;}assert(last===cdOffset,"ZIP_OVERLAP","archive","Unaccounted archive data");
 const result=new Map<string,Uint8Array>();
 for(const a of entries){const input=bytes.subarray(a.start,a.start+a.compressed);const out=a.method===0?input.slice():await inflate(input,a.size,a.path);assert(out.length===a.size&&crc32(out)===a.crc,"ZIP_CRC",a.path,"CRC or actual size mismatch");result.set(a.path,out);}
 return result;
}
/** Deterministic ZIP32 STORE writer, used by authoring kit and native backup. */
export function writeZip(files:ReadonlyMap<string,Uint8Array>,limits:ZipLimits=packageZipLimits):Uint8Array{
 assert(files.size>0&&files.size<=limits.entries,"ZIP_LIMIT","archive","Entry count exceeds limit");
 let total=0,size=22;const entries=[...files].map(([path,data])=>{assert(canonicalPath(path),"ZIP_PATH",path,"Invalid path");const name=enc.encode(path);total+=data.length;size+=76+2*name.length+data.length;assert(data.length<=limits.entry(path)&&total<=limits.total&&size<=limits.archive,"ZIP_LIMIT",path,"Archive exceeds limit");return {path,name,data,crc:crc32(data)};});
 assert(new Set(entries.map(a=>a.path.toLowerCase())).size===entries.length,"ZIP_DUPLICATE","archive","Duplicate path");
 const out=new Uint8Array(size),d=new DataView(out.buffer);const w16=(p:number,v:number)=>d.setUint16(p,v,true),w32=(p:number,v:number)=>d.setUint32(p,v,true);
 let p=0;const offsets:number[]=[];
 for(const a of entries){offsets.push(p);w32(p,0x04034b50);w16(p+4,20);w16(p+6,0x800);w32(p+14,a.crc);w32(p+18,a.data.length);w32(p+22,a.data.length);w16(p+26,a.name.length);out.set(a.name,p+30);out.set(a.data,p+30+a.name.length);p+=30+a.name.length+a.data.length;}
 const central=p;
 for(let i=0;i<entries.length;i++){const a=entries[i]!;w32(p,0x02014b50);w16(p+4,20);w16(p+6,20);w16(p+8,0x800);w32(p+16,a.crc);w32(p+20,a.data.length);w32(p+24,a.data.length);w16(p+28,a.name.length);w32(p+42,offsets[i]!);out.set(a.name,p+46);p+=46+a.name.length;}
 w32(p,0x06054b50);w16(p+8,entries.length);w16(p+10,entries.length);w32(p+12,p-central);w32(p+16,central);return out;
}
export async function digestBytes(bytes:Uint8Array):Promise<string>{const hash=await crypto.subtle.digest("SHA-256",Uint8Array.from(bytes).buffer);return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");}
