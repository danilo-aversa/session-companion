import {test,expect} from "@playwright/test";
import {performancePackage} from "../qa/iteration-a/adventure-fixtures.mjs";
test("E real IndexedDB CAS, invalid recovery, atomic rollback, backup and isolated revision",async({page,context})=>{
 await page.goto("./");const second=await context.newPage();await second.goto("./");
 const init=async p=>p.evaluate(async()=>{const {openDraftStore}=await import(new URL("src/data/draft-store.ts",document.baseURI).href);window.scDraft=await openDraftStore();});
 await init(page);await init(second);
 const first=await page.evaluate(async()=>{const d=await window.scDraft.create("mapped","Synthetic draft");return {id:d.id,version:d.version,digest:d.digest};});
 const edit=async(p,text)=>p.evaluate(async({first,text})=>{try{const d=await window.scDraft.save(first.id,first.version,[{kind:"replace",path:"chapters/start.md",bytes:new TextEncoder().encode(text)}]);return {ok:true,version:d.version};}catch{return {ok:false};}},{first,text});
 const race=await Promise.all([edit(page,"# Bad heading"),edit(second,"# Also invalid")]);expect(race.filter(x=>x.ok)).toHaveLength(1);
 const results=await page.evaluate(async({id,version})=>{
  const a=window.scDraft,b=await (await import(new URL("src/data/draft-store.ts",document.baseURI).href)).openDraftStore();
  const {openNativeLibrary}=await import(new URL("src/data/native-library.ts",document.baseURI).href);
  const native=await openNativeLibrary(),out={};
  try{
   const saved=await a.get(id);out.invalid=!(await a.validate(id)).ok;
   const backup=await a.exportBackup(),file=bytes=>new File([bytes],"synthetic.zip");
   const put=IDBObjectStore.prototype.put;
   IDBObjectStore.prototype.put=function(...args){if(this.name==="drafts")throw Error("Injected failure");return put.apply(this,args);};
   try{await a.save(id,saved.version,[{kind:"replace",path:"chapters/start.md",bytes:new TextEncoder().encode("# Start {#start}\\n")}]);out.rollback=false;}catch{out.rollback=(await b.get(id)).digest===saved.digest&&(await b.list())[0].version===saved.version;}
   try{await a.restoreBackup(file(backup));out.restoreRollback=false;}catch{out.restoreRollback=(await b.get(id)).digest===saved.digest&&(await b.list())[0].version===saved.version;}
   IDBObjectStore.prototype.put=put;
   await a.restoreBackup(file(backup));const restored=await b.get(id);out.restored=restored.version>saved.version&&restored.digest===saved.digest;
   try{await b.save(id,version,[]);out.stale=false;}catch{out.stale=true;}
   const valid=await a.save(id,restored.version,[{kind:"replace",path:"chapters/start.md",bytes:new TextEncoder().encode("# Start {#start}\\n\\nInspect the room.\\n".replaceAll("\\n","\n"))}]);
   const validation=await a.validate(id);out.valid=validation.ok;
   const approved=await a.approve(id,valid.version,valid.digest);out.noImplicitImport=(await native.list()).length===0;
   await native.importPackage(file(approved.bytes));const original=await native.exportPackage(approved.adventure.manifest);
   const fork=await a.fork(file(original),"r2");out.originalManifest=new TextDecoder().decode(fork.files.get("manifest.json")).includes('"revision": "r1"');
   const m=JSON.parse(new TextDecoder().decode(fork.files.get("manifest.json")));
   const next=await a.save(fork.id,fork.version,[{kind:"replace",path:"manifest.json",bytes:new TextEncoder().encode(JSON.stringify({...m,revision:"r2"}))}]);
   const revised=await a.approve(next.id,next.version,next.digest);await native.importPackage(file(revised.bytes));
   out.immutable=(await native.list()).length===2&&JSON.stringify(await native.exportPackage(approved.adventure.manifest))===JSON.stringify(original);
   out.recovery=(await b.get(id)).digest===valid.digest;
   const corrupt=backup.slice();corrupt[50]^=1;try{await a.restoreBackup(file(corrupt));out.corrupt=false;}catch{out.corrupt=(await b.get(id)).digest===valid.digest;}
   await a.remove(fork.id,next.version);out.remove=(await a.get(fork.id))===undefined&&(await native.list()).length===2;
  }finally{native.close();b.close();}
  return out;
 },first);
 expect(results).toEqual({invalid:true,rollback:true,restoreRollback:true,restored:true,stale:true,valid:true,noImplicitImport:true,originalManifest:true,immutable:true,recovery:true,corrupt:true,remove:true});
 await page.reload();await init(page);expect(await page.evaluate(async id=>!!await window.scDraft.get(id),first.id)).toBe(true);
});
test("E representative 5 MiB draft open, shared validate and deterministic pack",async({page},info)=>{
 await page.goto("./");const base64=Buffer.from(performancePackage()).toString("base64");
 const metrics=await page.evaluate(async base64=>{
  const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0)),{openDraftStore}=await import(new URL("src/data/draft-store.ts",document.baseURI).href);
  const {packDraft}=await import(new URL("src/domain/studio/source.ts",document.baseURI).href),a=await openDraftStore(),samples=[];
  try{const d=await a.importSource(new File([bytes],"synthetic.scadventure"));
   for(let i=0;i<5;i++){const start=performance.now(),saved=await a.get(d.id),opened=performance.now();const validated=await a.validate(d.id),done=performance.now();if(!validated.ok)throw Error(validated.diagnostic.code);const p=await packDraft(saved);if(p.digest!==validated.package.digest)throw Error("Digest mismatch");samples.push({open:opened-start,validate:done-opened,pack:performance.now()-done});}
   return {samples,sourceBytes:bytes.length};
  }finally{a.close();}
 },base64);
 const median=key=>metrics.samples.map(x=>x[key]).sort((a,b)=>a-b)[2];
 console.log("DEV_E_DRAFT_PERF "+JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,browser:info.project.name,...metrics,medianOpen:median("open"),medianValidate:median("validate"),medianPack:median("pack")}));
 for(const key of ["open","validate","pack"])expect(median(key)).toBeLessThanOrEqual(2000);
});
test("E hash route guard rejects accidental draft navigation",async({page})=>{
 await page.goto("./#/studio/00000000-0000-4000-8000-000000000001");
 const result=await page.evaluate(async()=>{const {registerStudioLeaveGuard}=await import(new URL("src/app/studio-router.ts",document.baseURI).href);window.scRelease=registerStudioLeaveGuard(()=>false);return location.hash;});
 await page.evaluate(()=>{location.hash="#/characters";});await expect.poll(()=>page.evaluate(()=>location.hash)).toBe(result);
 await page.evaluate(()=>{window.scRelease();location.hash="#/characters";});await expect.poll(()=>page.evaluate(()=>location.hash)).toBe("#/characters");
});

test("E approved revision ledger rejects changed bytes across restore and deletion",async({page})=>{
 await page.goto("./");const result=await page.evaluate(async()=>{
  const {openDraftStore}=await import(new URL("src/data/draft-store.ts",document.baseURI).href);const a=await openDraftStore();try{
   const first=await a.create("blank","Approval ledger"),backup=await a.exportBackup(),file=b=>new File([b],"backup.zip");
   const p=await a.approve(first.id,first.version,first.digest);
   const again=await a.approve(first.id,first.version,first.digest);
   const ledgerBackup=await a.exportBackup();
   await a.restoreBackup(file(backup));const restored=await a.get(first.id);
   const changed=await a.save(restored.id,restored.version,[{kind:"replace",path:"chapters/start.md",bytes:new TextEncoder().encode("# Start {#start}\\n\\nDifferent valid content.".replaceAll("\\n","\n"))}]);
   let denied=false;try{await a.approve(changed.id,changed.version,changed.digest);}catch(e){denied=e.diagnostic?.code==="STUDIO_REVISION_CONFLICT";}
   await a.remove(changed.id,changed.version);await a.restoreBackup(file(ledgerBackup));const reloaded=await a.get(first.id);
   const same=await a.approve(reloaded.id,reloaded.version,reloaded.digest);
   return {denied,repeat:again.digest===p.digest,restored:same.digest===p.digest};
  }finally{a.close();}
 });expect(result).toEqual({denied:true,repeat:true,restored:true});
});
