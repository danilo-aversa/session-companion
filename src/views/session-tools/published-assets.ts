import {LIMITS,type AssetMedia} from "../../domain/adventure/contracts";
import {verifyRaster} from "../../domain/adventure/media";
import type {LiveService} from "../../domain/live/contracts";

export function supportsPublishedImages(service:LiveService){
 return service.transport==="lan"&&service.tools?.native===true&&typeof service.tools.asset==="function";
}
/** Only the existing public raster types are accepted. Use the same verifier
 * as native package import, never trust an extension, DOM or arbitrary MIME. */
export async function publishedRaster(bytes:Uint8Array,expected?:AssetMedia):Promise<Blob>{
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>LIMITS.asset)throw Error("Disclosed image exceeds bounds");
 const ascii=(offset:number,n:number)=>String.fromCharCode(...bytes.subarray(offset,offset+n));
 const media:AssetMedia|null=bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71?"image/png":bytes[0]===255&&bytes[1]===216?"image/jpeg":ascii(0,4)==="RIFF"&&ascii(8,4)==="WEBP"?"image/webp":null;
 if(!media||expected&&expected!==media)throw Error("Disclosed image type rejected");
 await verifyRaster(bytes,media,"published image");
 return new Blob([Uint8Array.from(bytes).buffer],{type:media});
}
/** Serialize requests per disclosure surface. Do not flood the bounded
 * DataChannel queue when several handouts contain images. No cache; a queued
 * request must still be authorized before dispatch and after raster validation. */
export function createPublishedImageLoader(service:LiveService,sessionId:string){
 let tail:Promise<void>=Promise.resolve();
 return (id:string,uid:string,allowed:()=>boolean,expected?:AssetMedia):Promise<Blob>=>{
  const task=tail.then(async()=>{
   if(!supportsPublishedImages(service)||!allowed()||!service.tools?.asset)throw Error("Image not authorized");
   const identity=await service.identity();
   if(identity?.uid!==uid||!allowed())throw Error("Image authorization changed");
   const bytes=await service.tools.asset(sessionId,id,uid);
   if(!allowed())throw Error("Image disclosure revoked");
   const blob=await publishedRaster(bytes,expected);
   if(!allowed())throw Error("Image disclosure revoked");
   return blob;
  });
  tail=task.then(()=>undefined,()=>undefined);
  return task;
 };
}
