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
/** Serialize distinct image requests per disclosure surface. Share only pending
 * exact scoped requests, never completed private/public bytes. Each consumer
 * keeps its own authorization fence even when a transfer is shared. */
export function createPublishedImageLoader(service:LiveService,sessionId:string){
 let tail:Promise<void>=Promise.resolve();
 const pending=new Map<string,{waiters:Set<()=>boolean>;promise:Promise<Blob>}>();
 return (id:string,uid:string,allowed:()=>boolean,expected?:AssetMedia):Promise<Blob>=>{
  const permit=()=>{try{return allowed()}catch{return false}};
  if(!supportsPublishedImages(service)||!permit())return Promise.reject(Error("Image not authorized"));
  const key=JSON.stringify([uid,id,expected??null]);
  let entry=pending.get(key);
  if(!entry){
   const waiters=new Set<()=>boolean>();
   const anyAllowed=()=>Array.from(waiters).some(check=>check());
   const task=tail.then(async()=>{
    if(!supportsPublishedImages(service)||!anyAllowed()||!service.tools?.asset)throw Error("Image not authorized");
    const identity=await service.identity();
    if(identity?.uid!==uid||!anyAllowed())throw Error("Image authorization changed");
    const bytes=await service.tools.asset(sessionId,id,uid);
    if(!anyAllowed())throw Error("Image disclosure revoked");
    const blob=await publishedRaster(bytes,expected);
    if(!anyAllowed())throw Error("Image disclosure revoked");
    return blob;
   });
   const created={waiters,promise:task};entry=created;pending.set(key,created);
   const clear=()=>{if(pending.get(key)===created)pending.delete(key);};
   void task.then(clear,clear);
   tail=task.then(()=>undefined,()=>undefined);
  }
  entry.waiters.add(permit);
  const shared=entry;
  return shared.promise.then(blob=>{if(!permit())throw Error("Image disclosure revoked");return blob;}).finally(()=>shared.waiters.delete(permit));
 };
}
