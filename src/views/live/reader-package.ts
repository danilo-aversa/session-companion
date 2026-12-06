import type {LiveService,ReaderSnapshot} from "../../domain/live/contracts";
import {validatePackageArchive} from "../../domain/adventure/package";

type Package=Awaited<ReturnType<typeof validatePackageArchive>>;
export const readerPackageKey=(s:ReaderSnapshot)=>JSON.stringify([s.id,s.adventure.id,s.adventure.revision,s.adventure.digest,s.adventure.bytes]);
/** Share only an in-flight authorized download on the exact same scoped service.
 * A foreground/visibility transition can cancel a React effect but cannot cancel
 * the peer's already issued package RPC. Do not send it again or cache completed
 * private packages outside the Reader component. */
const pending=new WeakMap<LiveService,{key:string;promise:Promise<Package>}>();
export function openReaderPackage(service:LiveService,snapshot:ReaderSnapshot):Promise<Package>{
 if(snapshot.capability!=="reader"||!snapshot.packageReady)return Promise.reject(Error("Reader package unavailable"));
 const key=readerPackageKey(snapshot),existing=pending.get(service);
 if(existing)return existing.key===key?existing.promise:Promise.reject(Error("Another package request is still in flight"));
 const sessionId=snapshot.id,identity={...snapshot.adventure};
 const promise=Promise.resolve().then(async()=>{
  const bytes=await service.downloadPackage(sessionId,identity);
  if(bytes.byteLength!==identity.bytes)throw Error("Package length mismatch");
  const validated=await validatePackageArchive(bytes),a=validated.adventure;
  if(validated.digest!==identity.digest||a.manifest.id!==identity.id||a.manifest.revision!==identity.revision)throw Error("Package identity mismatch");
  return validated;
 });
 const entry={key,promise};pending.set(service,entry);
 const clear=()=>{if(pending.get(service)===entry)pending.delete(service);};
 void promise.then(clear,clear);
 return promise;
}
