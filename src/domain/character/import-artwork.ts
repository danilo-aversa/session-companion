/** Explicit owner-selected raster files. Produces a new Foundry revision;
 * the old archive and sessions are never overwritten. No URL fetches. */
import {ARTWORK_CHARS,embeddedArtwork} from "./embedded-artwork";
import {CHARACTER_LIMITS} from "./contracts";
import {parseCharacterJson} from "./importer";
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const clean=(path:string)=>{try{return decodeURIComponent(path).replace(/\\/g,"/").replace(/^\/+|\/+$/g,"");}catch{return "";}};
const basename=(path:string)=>path.split("/").at(-1)??"";
const supported=/\.(png|jpe?g|webp)$/i;
export function matchArtworkFile(path:unknown,files:readonly File[]):File|undefined{
 if(typeof path!=="string"||/^data:|^[a-z][a-z0-9+.-]*:|^\/\//i.test(path))return undefined;
 const target=clean(path);if(!target||target.split("/").includes("..")||!supported.test(target))return undefined;
 const exact=files.filter(f=>{const relative=clean(f.webkitRelativePath||f.name);return relative===target||relative.endsWith("/"+target)||target.endsWith("/"+relative)&&relative.includes("/");});
 if(exact.length===1)return exact[0];if(exact.length>1)return undefined;
 const byName=files.filter(f=>f.name===basename(target));return byName.length===1?byName[0]:undefined;
}
async function raster(file:File,maxDimension:number):Promise<string|null>{
 if(file.size<16||file.size>12*1024*1024||!supported.test(file.name))return null;
 const h=new Uint8Array(await file.slice(0,16).arrayBuffer());
 const png=h[0]===137&&h[1]===80&&h[2]===78&&h[3]===71;
 const jpeg=h[0]===255&&h[1]===216&&h[2]===255;
 const webp=String.fromCharCode(...h.slice(0,4))==="RIFF"&&String.fromCharCode(...h.slice(8,12))==="WEBP";
 if(!png&&!jpeg&&!webp)return null;
 const image=await createImageBitmap(file);
 try{
  if(image.width<1||image.height<1||image.width*image.height>32000000)return null;
  const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d");if(!ctx)return null;
  for(let size=maxDimension;size>=64;size=Math.floor(size*.7)){
   const factor=Math.min(1,size/Math.max(image.width,image.height));canvas.width=Math.max(1,Math.round(image.width*factor));canvas.height=Math.max(1,Math.round(image.height*factor));
   ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const data=canvas.toDataURL("image/webp",.82);
   if(data.length<=ARTWORK_CHARS){const valid=embeddedArtwork(data);if(valid)return valid;}
  }
  return null;
 }finally{image.close();}
}
export async function embedSelectedArtwork(original:string,files:readonly File[]){
 if(files.length===0||files.length>1024)throw Error("Select between 1 and 1024 raster image files.");
 const root=obj(parseCharacterJson(new TextEncoder().encode(original)));
 if(root.type!=="character")throw Error("Foundry character required.");
 let matched=0,omitted=0,remaining=CHARACTER_LIMITS.file-new TextEncoder().encode(JSON.stringify(root)).length-512;
 const candidates=[root,...(Array.isArray(root.items)?root.items.map(obj):[])];
 const cache=new Map<File,Map<number,string|null>>();
 for(const [index,candidate] of candidates.entries()){
  const file=matchArtworkFile(candidate.img,files);if(!file)continue;
  const size=index===0?512:128,bySize=cache.get(file)??new Map<number,string|null>();cache.set(file,bySize);
  if(!bySize.has(size)){let value:string|null=null;try{value=await raster(file,size);}catch{/* invalid/unsupported raster */}bySize.set(size,value);}
  const data=bySize.get(size);if(!data||data.length>remaining){omitted++;continue;}
  candidate.img=data;remaining-=data.length;matched++;
 }
 if(!matched)throw Error("No matching supported images found. Select the original Foundry PNG, JPEG or WebP files.");
 const json=JSON.stringify(root),blob=new Blob([json],{type:"application/json"});
 if(blob.size>CHARACTER_LIMITS.file)throw Error("Artwork revision exceeds the archive file limit.");
 return {blob,matched,omitted};
}
