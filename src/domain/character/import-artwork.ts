/** Explicit owner-selected raster files. Produces a new Foundry revision;
 * the old archive and sessions are never overwritten. No URL fetches. */
import {ARTWORK_CHARS,embeddedArtwork} from "./embedded-artwork";
import {CHARACTER_LIMITS} from "./contracts";
import {parseCharacterJson} from "./importer";
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const clean=(path:string)=>{try{return decodeURIComponent(path).replace(/\\/g,"/").replace(/^\/+|\/+$/g,"");}catch{return "";}};
const basename=(path:string)=>path.split("/").at(-1)??"";
const supported=/\.(png|jpe?g|webp)$/i;
export function matchArtworkFile(path:unknown,files:readonly File[],allowBasename=true):File|undefined{
 if(typeof path!=="string"||/^data:|^[a-z][a-z0-9+.-]*:|^\/\//i.test(path))return undefined;
 const target=clean(path);if(!target||target.split("/").includes("..")||!supported.test(target))return undefined;
 const exact=files.filter(f=>{const relative=clean(f.webkitRelativePath||f.name);return relative===target||relative.endsWith("/"+target)||target.endsWith("/"+relative)&&relative.includes("/");});
 if(exact.length===1)return exact[0];if(exact.length>1)return undefined;
 if(!allowBasename)return undefined;const byName=files.filter(f=>f.name===basename(target));return byName.length===1?byName[0]:undefined;
}
/** Reject decompression bombs before browser decoding. Only bounded raster
 * headers are inspected; the canvas re-encodes all accepted source bytes. */
export function rasterDimensions(h:Uint8Array):{width:number;height:number;type:string}|null{
 const v=new DataView(h.buffer,h.byteOffset,h.byteLength),s=(a:number,b:number)=>String.fromCharCode(...h.subarray(a,b));
 if(h.length<24)return null;let width=0,height=0,type="";
 if(h[0]===137&&s(1,8)==="PNG\r\n\x1a\n"&&s(12,16)==="IHDR"){width=v.getUint32(16);height=v.getUint32(20);type="image/png";}
 else if(h[0]===255&&h[1]===216){type="image/jpeg";let p=2;
  while(p+8<h.length&&h[p]===255){while(h[p]===255)p++;const marker=h[p++]!;if(marker===218||marker===217||p+2>h.length)break;const len=v.getUint16(p);if(len<2||p+len>h.length)break;
   if([192,193,194].includes(marker)&&len>=8){height=v.getUint16(p+3);width=v.getUint16(p+5);break;}p+=len;
  }
 }else if(h.length>=30&&s(0,4)==="RIFF"&&s(8,12)==="WEBP"){type="image/webp";const tag=s(12,16);
  if(tag==="VP8X"){if(h[20]!&2)return null;width=1+h[24]!+256*h[25]!+65536*h[26]!;height=1+h[27]!+256*h[28]!+65536*h[29]!;}
  else if(tag==="VP8 "&&h[23]===157&&h[24]===1&&h[25]===42){width=v.getUint16(26,true)&16383;height=v.getUint16(28,true)&16383;}
  else if(tag==="VP8L"&&h[20]===47){width=1+((h[21]!|h[22]!<<8)&16383);height=1+((h[22]!>>6|h[23]!<<2|h[24]!<<10)&16383);}
 }
 return width>0&&height>0&&width<=8192&&height<=8192&&width*height<=16000000?{width,height,type}:null;
}
async function raster(file:File,maxDimension:number):Promise<string|null>{
 if(file.size<24||file.size>12*1024*1024||!supported.test(file.name))return null;
 const dimensions=rasterDimensions(new Uint8Array(await file.slice(0,256*1024).arrayBuffer()));if(!dimensions)return null;
 let image:ImageBitmap|HTMLImageElement,dispose:()=>void;
 if(typeof createImageBitmap==="function"){const bitmap=await createImageBitmap(file);image=bitmap;dispose=()=>bitmap.close();}
 else{const url=URL.createObjectURL(new Blob([file],{type:dimensions.type}));try{const element=new Image();element.src=url;await new Promise<void>((resolve,reject)=>{element.onload=()=>resolve();element.onerror=()=>reject(Error("Image decode failed"));if(element.complete&&element.naturalWidth)resolve();});image=element;dispose=()=>URL.revokeObjectURL(url);}catch(e){URL.revokeObjectURL(url);throw e;}}
 try{
  const width="naturalWidth" in image?image.naturalWidth:image.width,height="naturalHeight" in image?image.naturalHeight:image.height;
  if(width<1||height<1||width*height>16000000)return null;
  const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");if(!ctx)return null;
  for(let size=maxDimension;size>=64;size=Math.floor(size*.7)){
   const factor=Math.min(1,size/Math.max(width,height));canvas.width=Math.max(1,Math.round(width*factor));canvas.height=Math.max(1,Math.round(height*factor));
   ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const data=canvas.toDataURL("image/webp",.82);
   if(data.length<=ARTWORK_CHARS){const valid=embeddedArtwork(data);if(valid)return valid;}
  }
  return null;
 }finally{dispose();}
}
export async function embedSelectedArtwork(original:string,files:readonly File[]){
 if(files.length===0||files.length>1024)throw Error("Select between 1 and 1024 raster image files.");
 const root=obj(parseCharacterJson(new TextEncoder().encode(original)));
 if(root.type!=="character")throw Error("Foundry character required.");
 let matched=0,omitted=0,remaining=CHARACTER_LIMITS.file-new TextEncoder().encode(JSON.stringify(root)).length-512;
 const candidates=[root,...(Array.isArray(root.items)?root.items.map(obj):[])];
 const cache=new Map<File,Map<number,string|null>>(),pathsByName=new Map<string,Set<string>>();
 for(const c of candidates){if(typeof c.img!=="string"||/^data:|^[a-z][a-z0-9+.-]*:|^\/\//i.test(c.img))continue;const path=clean(c.img),name=basename(path),set=pathsByName.get(name)??new Set<string>();set.add(path);pathsByName.set(name,set);}
 let cachedBytes=0;
 for(const [index,candidate] of candidates.entries()){
  const name=typeof candidate.img==="string"?basename(clean(candidate.img)):"",file=matchArtworkFile(candidate.img,files,(pathsByName.get(name)?.size??0)<=1);if(!file)continue;if(remaining<128){omitted++;continue;}
  const size=index===0?512:128,bySize=cache.get(file)??new Map<number,string|null>();cache.set(file,bySize);
  if(!bySize.has(size)){let value:string|null=null;try{value=await raster(file,size);}catch{/* invalid/unsupported raster */}if(value&&cachedBytes+value.length>CHARACTER_LIMITS.file){cache.clear();cachedBytes=0;cache.set(file,bySize);}bySize.set(size,value);cachedBytes+=value?.length??0;}
  const data=bySize.get(size);if(!data||data.length>remaining){omitted++;continue;}
  candidate.img=data;remaining-=data.length;matched++;
 }
 if(!matched)throw Error("No matching supported images found. Select the original Foundry PNG, JPEG or WebP files.");
 const json=JSON.stringify(root),blob=new Blob([json],{type:"application/json"});
 if(blob.size>CHARACTER_LIMITS.file)throw Error("Artwork revision exceeds the archive file limit.");
 return {blob,matched,omitted};
}
