import {test,expect} from "@playwright/test";
import {archive,sourceEntries,hash,identity,originalMap} from "./original-adventure.mjs";
import {nativeCharacter} from "../iteration-c/character-fixtures.mjs";
const payload={raw:archive(sourceEntries()).toString("base64"),baseDigest:hash(archive(sourceEntries())),identity,map:originalMap(),character:nativeCharacter("caster")};
test("E actual IndexedDB: draft CAS, invalid source recovery, patch approval, rollback and A/B/C isolation",async({page},info)=>{
 await page.goto("./");
 const result=await page.evaluate(async p=>{
  const load=path=>import(new URL(path,document.baseURI).href);
  const [{openDraftStore},{openNativeLibrary},{openMapStateStore},{openCharacterStore}]=await Promise.all([load("src/data/draft-store.ts"),load("src/data/native-library.ts"),load("src/data/map-state.ts"),load("src/data/character-store.ts")]);
  const a=await openDraftStore(),b=await openDraftStore(),lib=await openNativeLibrary(),maps=await openMapStateStore(),chars=await openCharacterStore();
  const raw=Uint8Array.from(atob(p.raw),c=>c.charCodeAt(0)),file=x=>new File([x],"qa-source"),encode=s=>new TextEncoder().encode(s),decode=x=>new TextDecoder().decode(x);
  const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");
  const ok=(v,m)=>{if(!v)throw Error(m);},same=(x,y,m)=>ok(JSON.stringify(x)===JSON.stringify(y),m);
  async function reject(fn,code){try{await fn();}catch(e){if(code)ok(e.diagnostic?.code===code,"Expected "+code+" got "+(e.diagnostic?.code??e.name));return;}throw Error("Expected rejection "+code);}
  const checks=[],key=p.identity,mapScope={...key,mapId:p.map.id,sessionId:"qa-e-old-map"},characterKey={id:p.character.id,revision:p.character.revision},characterScope={...characterKey,sessionId:"qa-e-old-character"};
  try{
   await lib.importPackage(file(raw));await lib.setPosition(key,{chapterId:"repair",sectionId:"filter"});await lib.toggleBookmark(key,{chapterId:"arrival",sectionId:"pump"});
   const oldReader=await lib.getReaderState(key);let oldMap=await maps.get(mapScope,p.map);oldMap=await maps.apply(mapScope,p.map,oldMap.version,{kind:"reveal",floorId:"ground",regionId:"pump"});
   await chars.importCharacter(file(JSON.stringify(p.character)));let oldCharacter=await chars.openSession(characterScope);oldCharacter=await chars.apply(characterScope,oldCharacter.version,{kind:"notes",text:"QA pre-existing session"});
   const d=await a.fork(file(raw),"r2");ok(d.base.digest===p.baseDigest,"fork exact base");ok(d.version>0,"persistent version");ok((await a.list()).length===1,"one draft");
   const metadata={brief:"Original adventure",plan:"Two rooms",review:"Pending"};
   const race=await Promise.allSettled([a.save(d.id,d.version,[],metadata),b.save(d.id,d.version,[],{...metadata,review:"Other tab"})]);
   ok(race.filter(x=>x.status==="fulfilled").length===1,"One CAS winner");ok(race.find(x=>x.status==="rejected").reason.diagnostic?.code==="STUDIO_CONFLICT","CAS diagnostic");
   let current=await a.get(d.id);const version=current.version;ok(version>d.version,"Monotonic version");
   const good=current.files.get("chapters/repair.md");current=await a.save(d.id,current.version,[{kind:"replace",path:"chapters/repair.md",bytes:encode("# invalid interim")}]);
   const invalid=await a.validate(d.id);ok(!invalid.ok&&invalid.digest===current.digest,"Invalid draft survives but fails validation");
   await reject(()=>a.approve(d.id,current.version,current.digest));
   await reject(()=>b.save(d.id,version,[]),"STUDIO_CONFLICT");
   current=await a.save(d.id,current.version,[{kind:"replace",path:"chapters/repair.md",bytes:good}]);
   let v=await a.validate(d.id);ok(v.ok,"Repaired exact draft");
   const replacement=(path,data)=>({op:"replace",path,expectedSha256:"",payload:{encoding:"utf8",data}});
   const m=JSON.parse(decode(current.files.get("manifest.json")));m.revision="r3";
   const manifest=replacement("manifest.json",JSON.stringify(m)),chapter=replacement("chapters/repair.md",decode(good).replace("Un esito incerto costa tempo","Un esito incerto costa sette minuti"));
   for(const op of [manifest,chapter])op.expectedSha256=await hash(current.files.get(op.path));
   const patch={schemaVersion:1,adventureId:current.adventureId,baseRevision:current.base.revision,baseDigest:current.base.digest,expectedDraftDigest:current.digest,targetRevision:"r3",operations:[manifest,chapter]};
   const reviewed=await a.reviewPatch(d.id,file(JSON.stringify(patch)));ok(reviewed.files.length===2,"Review exact changed paths");
   const stale=await b.save(d.id,current.version,[],{...current.metadata,review:"Changed after dry-run"});await reject(()=>a.applyPatch(d.id,stale.version,file(JSON.stringify(patch)),reviewed),"PATCH_STALE");
   await reject(()=>a.approve(d.id,v.version,v.digest),"STUDIO_CONFLICT");
   patch.expectedDraftDigest=stale.digest;const review2=await a.reviewPatch(d.id,file(JSON.stringify(patch)));
   const before=await a.get(d.id);current=await a.applyPatch(d.id,before.version,file(JSON.stringify(patch)),review2);ok(current.digest===review2.candidateDigest,"Applied reviewed bytes");
   for(const [path,data] of before.files)if(![manifest.path,chapter.path].includes(path))ok(await hash(data)===await hash(current.files.get(path)),"Unrelated source changed: "+path);
   v=await a.validate(d.id);ok(v.ok,"Validated revision");const approved=await a.approve(d.id,current.version,current.digest);
   ok(approved.adventure.manifest.revision==="r3","Approved target");ok((await lib.list()).length===1,"Implicit import occurred");
   await lib.importPackage(file(approved.bytes));ok((await lib.list()).length===2,"Explicit new revision");
   const backup=await a.exportBackup(),beforeBackup=await a.get(d.id);
   await reject(()=>a.restoreBackup(file(new Uint8Array([0,1,2]))));same(await a.get(d.id),beforeBackup,"Corrupt restore changed draft");
   const nativePut=IDBObjectStore.prototype.put;let reached=false;
   IDBObjectStore.prototype.put=function(...args){if(this.name==="drafts"){reached=true;throw new DOMException("QA injected failure","QuotaExceededError");}return nativePut.apply(this,args);};
   try{await reject(()=>a.restoreBackup(file(backup)));}finally{IDBObjectStore.prototype.put=nativePut;}
   ok(reached,"Restore fault not exercised");same(await a.get(d.id),beforeBackup,"Restore transaction did not roll back");
   await a.restoreBackup(file(backup));const restored=await b.get(d.id);ok(restored.version>beforeBackup.version&&restored.digest===beforeBackup.digest,"Restore needs new token and same data");
   await reject(()=>b.remove(d.id,beforeBackup.version),"STUDIO_CONFLICT");
   same(await lib.getReaderState(key),oldReader,"A reader state mutated");same(await maps.get(mapScope,p.map),oldMap,"B map state mutated");same(await chars.getSession(characterScope),oldCharacter,"C character session mutated");ok(await hash(await lib.exportPackage(key))===p.baseDigest,"Base source bytes changed");
   checks.push("real CAS and stale approval","invalid draft recovery","patch and explicit import","restore rollback and fresh CAS","A/B/C immutable source and state");
   return {id:d.id,digest:restored.digest,version:restored.version,checks};
  }finally{a.close();b.close();lib.close();maps.close();chars.close();}
 },payload);
 await page.reload();const restored=await page.evaluate(async id=>{const {openDraftStore}=await import(new URL("src/data/draft-store.ts",document.baseURI).href),s=await openDraftStore();try{const d=await s.get(id);return {id:d.id,digest:d.digest,version:d.version};}finally{s.close();}},result.id);
 expect(restored).toEqual({id:result.id,digest:result.digest,version:result.version});
 await info.attach("safe-e-storage.json",{body:JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,browser:info.project.name,checks:result.checks}),contentType:"application/json"});
});
