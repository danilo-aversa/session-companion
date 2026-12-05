import {ENTITY_TYPES,LIMITS,reject,validId,type PackageManifest,type Entity,type EntityType,type Visibility,type AssetMedia,type Adventure,type PackageFile,type ValidatedPackage,type EntityRef} from "./contracts.ts";
import {unzip,readBounded,decodeText,digestBytes,canonicalPath} from "./zip.ts";
import {parseStrictJson} from "./json.ts";
import {parseChapter,visitInlines} from "./markdown.ts";
function record(v:unknown,keys:string[],p:string):Record<string,unknown>{if(v===null||typeof v!=="object"||Array.isArray(v))reject("SCHEMA",p,"Expected object");const o=v as Record<string,unknown>;if(Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)))reject("SCHEMA",p,"Missing or unknown fields");return o;}
function str(v:unknown,p:string,max=LIMITS.text,nonempty=false):string{if(typeof v!=="string"||(nonempty&&!v.trim())||Array.from(v).length>max||/[\u0000]/.test(v))reject("SCHEMA",p,"Invalid text");return v;}
function id(v:unknown,p:string){if(!validId(v))reject("SCHEMA",p,"Invalid stable ID");return v;}
function path(v:unknown,p:string,ext:RegExp){const s=str(v,p,240,true);if(!canonicalPath(s)||!ext.test(s))reject("SCHEMA",p,"Invalid descriptor path");return s;}
function array(v:unknown,p:string,max=512,min=0):unknown[]{if(!Array.isArray(v)||v.length<min||v.length>max)reject("SCHEMA",p,"Invalid collection length");return v;}
function entityType(v:unknown,p:string):EntityType{if(!ENTITY_TYPES.includes(v as EntityType))reject("SCHEMA",p,"Unknown entity type");return v as EntityType;}
function visibility(v:unknown,p:string):Visibility{if(v!=="private"&&v!=="public")reject("SCHEMA",p,"Invalid visibility");return v;}
function unique<T>(items:T[],key:(item:T)=>string,p:string){if(new Set(items.map(key)).size!==items.length)reject("DUPLICATE",p,"Duplicate ID or path");}
export function validatePackageManifest(v:unknown):PackageManifest{
 const p="manifest.json",o=record(v,["format","schemaVersion","id","revision","title","summary","chapters","entities","assets"],p);
 if(o.format!=="session-companion-adventure"||o.schemaVersion!==1)reject("VERSION",p,"Unsupported package format/version");
 const chapters=array(o.chapters,p,128,1).map(v=>{const a=record(v,["id","title","path"],p);return {id:id(a.id,p),title:str(a.title,p,256,true),path:path(a.path,p,/^chapters\/.+\.md$/)};});
 const entities=array(o.entities,p).map(v=>{const a=record(v,["id","type","path"],p);return {id:id(a.id,p),type:entityType(a.type,p),path:path(a.path,p,/^entities\/.+\.json$/)};});
 const assets=array(o.assets,p).map(v=>{const a=record(v,["id","path","mediaType","visibility"],p);const mediaType=a.mediaType;if(mediaType!=="image/png"&&mediaType!=="image/jpeg"&&mediaType!=="image/webp")reject("ASSET_TYPE",p,"Unsupported media type");const pattern=mediaType==="image/png"?/\.png$/:mediaType==="image/jpeg"?/\.jpe?g$/:/\.webp$/;const f=path(a.path,p,/^assets\//);if(!pattern.test(f))reject("ASSET_TYPE",p,"Asset extension does not match media type");return {id:id(a.id,p),path:f,mediaType:mediaType as AssetMedia,visibility:visibility(a.visibility,p)};});
 unique(chapters,a=>a.id,p);unique(entities,a=>a.id,p);unique(assets,a=>a.id,p);unique([...chapters,...entities,...assets],a=>a.path.toLowerCase(),p);
 if(1+chapters.length+entities.length+assets.length>LIMITS.entries)reject("LIMIT",p,"Too many declared entries");
 return {format:"session-companion-adventure",schemaVersion:1,id:id(o.id,p),revision:id(o.revision,p),title:str(o.title,p,256,true),summary:str(o.summary,p,4096),chapters,entities,assets};
}
export function validateEntity(v:unknown,p:string):Entity{
 const o=record(v,["id","type","title","description","visibility","relationships"],p);
 const relationships=array(o.relationships,p,128).map(v=>{const a=record(v,["type","id"],p);return {type:entityType(a.type,p),id:id(a.id,p)};});unique(relationships,a=>a.type+"/"+a.id,p);
 return {id:id(o.id,p),type:entityType(o.type,p),title:str(o.title,p,256,true),description:str(o.description,p),visibility:visibility(o.visibility,p),relationships};
}
export function refKey(ref:EntityRef){return ref.type+"/"+ref.id;}
export function verifyImage(bytes:Uint8Array,media:AssetMedia,p:string){
 const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.length),n=bytes.length;let w=0,h=0;
 const ascii=(offset:number,len:number)=>String.fromCharCode(...bytes.subarray(offset,offset+len));
 if(media==="image/png"&&n>=45&&bytes[0]===137&&ascii(1,3)==="PNG"&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10&&d.getUint32(8)===13&&ascii(12,4)==="IHDR"&&ascii(n-8,4)==="IEND"){w=d.getUint32(16);h=d.getUint32(20);}
 else if(media==="image/jpeg"&&n>8&&d.getUint16(0)===0xffd8&&d.getUint16(n-2)===0xffd9){
  let i=2;while(i+4<=n&&bytes[i]===255){while(bytes[i]===255)i++;const marker=bytes[i++]!;if(i+2>n||marker===0xda||marker===0xd9)break;const len=d.getUint16(i);if(len<2||i+len>n)break;if([0xc0,0xc1,0xc2].includes(marker)&&len>=8){h=d.getUint16(i+3);w=d.getUint16(i+5);break;}i+=len;}
 }
 else if(media==="image/webp"&&n>=30&&ascii(0,4)==="RIFF"&&d.getUint32(4,true)+8===n&&ascii(8,4)==="WEBP"){
  const kind=ascii(12,4);
  if(kind==="VP8X"&&!(bytes[20]!&2)){w=1+bytes[24]!+(bytes[25]!<<8)+(bytes[26]!<<16);h=1+bytes[27]!+(bytes[28]!<<8)+(bytes[29]!<<16);}
  else if(kind==="VP8L"&&bytes[20]===0x2f){const bits=d.getUint32(21,true);w=(bits&0x3fff)+1;h=((bits>>>14)&0x3fff)+1;}
  else if(kind==="VP8 "&&bytes[23]===0x9d&&bytes[24]===1&&bytes[25]===0x2a){w=d.getUint16(26,true)&0x3fff;h=d.getUint16(28,true)&0x3fff;}
 }
 if(!w||!h||w>4096||h>4096||w*h>16000000)reject("ASSET_IMAGE",p,"Invalid, unsupported or oversized raster image");
}
export async function validatePackageArchive(input:Uint8Array):Promise<ValidatedPackage & {files:Map<string,Uint8Array>}>{
 if(input.byteLength>LIMITS.archive)reject("LIMIT","archive","File exceeds archive limit");
 const bytes=Uint8Array.from(input);const files=await unzip(bytes);const get=(p:string)=>{const a=files.get(p);if(!a)reject("MISSING_FILE",p,"Declared file missing");return a;};
 let textTotal=0;for(const [p,data] of files)if(/\.(?:json|md)$/.test(p))textTotal+=data.length;if(textTotal>16*1024*1024)reject("LIMIT","archive","Total authored text exceeds 16 MiB");
 const manifest=validatePackageManifest(parseStrictJson(get("manifest.json"),"manifest.json"));
 const declared=new Set(["manifest.json",...manifest.chapters.map(a=>a.path),...manifest.entities.map(a=>a.path),...manifest.assets.map(a=>a.path)]);
 for(const path of files.keys())if(!declared.has(path))reject("UNDECLARED_FILE",path,"Undeclared file rejected");
 const chapters=manifest.chapters.map(a=>parseChapter(decodeText(get(a.path),a.path),a));
 const entities=manifest.entities.map(a=>{const e=validateEntity(parseStrictJson(get(a.path),a.path),a.path);if(e.id!==a.id||e.type!==a.type)reject("ENTITY_ID",a.path,"Entity descriptor identity mismatch");return e;});
 for(const a of manifest.assets)verifyImage(get(a.path),a.mediaType,a.path);
 const refs=new Set(entities.map(refKey)),sections=new Set(chapters.flatMap(c=>c.sections.map(s=>c.id+"/"+s.id))),assets=new Set(manifest.assets.map(a=>a.id));
 for(const e of entities)for(const ref of e.relationships)if(!refs.has(refKey(ref)))reject("REFERENCE",manifest.entities.find(a=>a.id===e.id)!.path,"Unknown entity "+refKey(ref));
 let nodes=0;for(const chapter of chapters){const path=manifest.chapters.find(a=>a.id===chapter.id)!.path;for(const section of chapter.sections)visitInlines(section.blocks,n=>{
  if(++nodes>131072)reject("MARKDOWN_LIMIT",path,"Package inline node budget exceeded");
  if(n.kind==="entity"&&!refs.has(refKey(n.ref)))reject("REFERENCE",path,"Unknown entity "+refKey(n.ref),n.line);
  if(n.kind==="section"&&!sections.has(n.chapterId+"/"+n.sectionId))reject("REFERENCE",path,"Unknown section "+n.chapterId+"/"+n.sectionId,n.line);
  if(n.kind==="image"&&!assets.has(n.assetId))reject("REFERENCE",path,"Unknown asset "+n.assetId,n.line);
 });}
 const adventure:Adventure={manifest,chapters,entities,assets:manifest.assets};return {adventure,digest:await digestBytes(bytes),bytes,files};
}
export async function validatePackageBytes(bytes:Uint8Array):Promise<ValidatedPackage>{const {adventure,digest,bytes:original}=await validatePackageArchive(bytes);return {adventure,digest,bytes:original};}
export async function validatePackage(file:PackageFile):Promise<ValidatedPackage>{return validatePackageBytes(await readBounded(file,LIMITS.archive));}
