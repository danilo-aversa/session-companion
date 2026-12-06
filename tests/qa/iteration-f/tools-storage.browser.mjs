import {test,expect} from "@playwright/test";
import {packageBytes,key,secret,hash,forbidden} from "./playable-fixture.mjs";
import {nativeCharacter} from "../iteration-c/character-fixtures.mjs";
const payload={raw:packageBytes().toString("base64"),other:packageBytes("r2").toString("base64"),digest:hash(packageBytes()),character:nativeCharacter("caster"),key,secret,forbidden};
test("F actual stores: playable journey, CAS/idempotence, durable timer, archive/restore and immutable A/B/C/E state",async({page},info)=>{
 await page.goto("./");
 const result=await page.evaluate(async p=>{
  const load=path=>import(new URL(path,document.baseURI).href);
  const [{openSessionTools},{validatePackageArchive},{disclosureView,timerRemaining},{openNativeLibrary},{openMapStateStore},{openCharacterStore},{openDraftStore}]=await Promise.all([load("src/data/session-tools.ts"),load("src/domain/adventure/package.ts"),load("src/domain/session-tools/engine.ts"),load("src/data/native-library.ts"),load("src/data/map-state.ts"),load("src/data/character-store.ts"),load("src/data/draft-store.ts")]);
  const decode=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0)),raw=decode(p.raw),file=x=>new File([x],"qa-source"),encode=s=>new TextEncoder().encode(s);
  const valid=await validatePackageArchive(raw),v2=await validatePackageArchive(decode(p.other)),context={adventure:valid.adventure,sourceDigest:valid.digest,sessionId:"qa-f-persist"};
  const a=await openSessionTools(context),b=await openSessionTools(context),other=await openSessionTools({...context,sessionId:"other"}),rev=await openSessionTools({...context,adventure:v2.adventure,sourceDigest:v2.digest}),lib=await openNativeLibrary(),maps=await openMapStateStore(),chars=await openCharacterStore(),drafts=await openDraftStore();
  const ok=(x,m)=>{if(!x)throw Error(m);},same=(x,y,m)=>ok(JSON.stringify(x)===JSON.stringify(y),m),tool=(s,id)=>s.tools.find(t=>t.id===id);
  const command=(s,action,requestId=crypto.randomUUID())=>({schemaVersion:1,expectedVersion:s.version,requestId,action});
  const trigger=(actionId,override=false)=>({kind:"trigger",actionId,override});
  const checks=[];let s=await a.get();
  async function apply(action){const r=await a.apply(command(s,action));ok(r.kind==="applied","Expected applied "+action.kind+" got "+r.kind);s=r.state;return r;}
  async function reject(fn){try{await fn();}catch(e){ok(e.diagnostic?.code==="F_VALIDATION"||e.name==="QuotaExceededError"||e.name==="PackageError","Unexpected error "+e.name);return;}throw Error("Expected rejection");}
  const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");
  try{
   // Native archive, existing Reader, map state, character and draft all independently persisted.
   await lib.importPackage(file(raw));await lib.setPosition(p.key,{chapterId:"arrival",sectionId:"pump"});const beforeReader=await lib.getReaderState(p.key);
   const map=valid.adventure.maps[0],scope={...p.key,mapId:map.id,sessionId:context.sessionId};let m=await maps.get(scope,map);
   m=await maps.apply(scope,map,m.version,{kind:"reveal",floorId:"ground",regionId:"pump"});
   const ck={id:p.character.id,revision:p.character.revision},cs={...ck,sessionId:context.sessionId};await chars.importCharacter(file(JSON.stringify(p.character)));const charBefore=await chars.openSession(cs);
   const draft=await drafts.fork(file(raw),"r2"),draftBefore=await drafts.get(draft.id);
   const initial=structuredClone(s);
   const failed=await a.apply(command(s,trigger("unlock")));ok(failed.kind==="condition-failed"&&failed.reasons.length,"Locked gate");same(await a.get(),initial,"Failed predicate mutated state");
   await reject(()=>a.apply(command(s,trigger("atomic-overflow",true))));same(await a.get(),initial,"Invalid override partially applied");
   const prime=command(s,trigger("prime"));const race=await Promise.all([a.apply(prime),b.apply(command(s,trigger("prime")))]);ok(race.filter(r=>r.kind==="applied").length===1&&race.filter(r=>r.kind==="conflict").length===1,"Real CAS race");
   s=await a.get();ok(s.values.pressure===1,"No duplicate increments");
   const accepted=race[0].kind==="applied";
   if(accepted){const dup=await b.apply(prime);ok(dup.kind==="duplicate","Exact request replay");same(dup.state,s,"Replay mutated state");await reject(()=>b.apply({...prime,action:trigger("unlock",true)}));}
   // Force a deterministic replay test even if the second connection won.
   const second=command(s,trigger("prime"));const result=await a.apply(second);s=result.state;ok(result.kind==="applied"&&s.values.pressure===2,"Second pump");
   ok((await b.apply(second)).kind==="duplicate","Exact idempotence");await reject(()=>b.apply({...second,action:trigger("unlock",true)}));
   await apply(trigger("unlock"));ok(s.values["gate-open"],"Gate open");same(await maps.get(scope,map),m,"Gate implicitly changed map");
   await apply({kind:"initiative-set",id:"rescue",entries:[{id:"b",label:"Player B",initiative:12,notes:""},{id:"a",label:"Player A",initiative:12,notes:"",character:ck}]});await apply({kind:"initiative-step",id:"rescue",direction:1});await apply({kind:"initiative-step",id:"rescue",direction:1});ok(tool(s,"rescue").round===2,"Round counter");
   await apply({kind:"clock-step",id:"tide",delta:2});await apply({kind:"timer-start",id:"breath"});
   await apply({kind:"journal-add",id:"log",entryId:"note",text:p.secret});await apply(trigger("bypass"));await apply(trigger("restore"));ok(s.values.flow==="restored","Actual complete repair");
   same(disclosureView(valid.adventure,s),{handouts:[],clocks:[]},"Implicit publication");await reject(()=>a.apply(command(s,{kind:"handout-publish",handoutId:"private-orders"})));await reject(()=>a.apply(command(s,{kind:"handout-publish",handoutId:"evacuation",assetIds:["gauge"]})));
   await apply({kind:"handout-publish",handoutId:"evacuation",assetIds:["notice-image"]});await apply({kind:"clock-publish",id:"tide"});
   const dto=disclosureView(valid.adventure,s),serialized=JSON.stringify(dto);for(const x of p.forbidden)ok(!serialized.includes(x),"Private leak");
   ok(dto.handouts.length===1&&dto.clocks[0].value===2,"Explicit disclosure");await apply({kind:"handout-revoke",handoutId:"evacuation"});await apply({kind:"clock-revoke",id:"tide"});
   const snapshot=structuredClone(s),backup=await a.exportBackup();
   // Rollback actual storage fault on a real write, then corrupt backup.
   const put=IDBObjectStore.prototype.put;let reached=false;IDBObjectStore.prototype.put=function(...args){if(this.name==="sessions"&&args[0]?.state?.sourceDigest===valid.digest){reached=true;throw new DOMException("QA fault","QuotaExceededError");}return put.apply(this,args);};
   try{await reject(()=>a.apply(command(s,{kind:"clock-step",id:"tide",delta:1})));}finally{IDBObjectStore.prototype.put=put;}
   ok(reached,"Fault did not reach actual session write");same(await a.get(),snapshot,"Transaction rollback");
   await reject(()=>a.restoreBackup(file(encode("{}")),s.version));same(await a.get(),snapshot,"Corrupt restore changed state");
   await reject(()=>other.restoreBackup(file(backup),0));await reject(()=>rev.restoreBackup(file(backup),0));
   let archived=await a.archive(s.version);ok(archived.archived&&archived.version>s.version,"Archive monotonic");await reject(()=>a.apply(command(archived,{kind:"clock-step",id:"tide",delta:1})));
   const reopened=await b.reopen(archived.version);ok(!reopened.archived&&reopened.version>archived.version,"Reopen");
   await reject(()=>a.restoreBackup(file(backup),s.version));const restored=await a.restoreBackup(file(backup),reopened.version);
   ok(restored.version>reopened.version,"Fresh version on restore");same({...restored,version:0},{...snapshot,version:0},"Exact gameplay restored");
   ok((await b.apply(second)).kind==="duplicate","Retained replay receipt across restore");
   ok((await b.apply(command(snapshot,{kind:"clock-step",id:"tide",delta:1}))).kind==="conflict","Stale writer after restore");
   same((await other.get()).values,initial.values,"Other session changed");same((await rev.get()).values,initial.values,"Other revision changed");
   same(await lib.getReaderState(p.key),beforeReader,"Reader position changed");same(await maps.get(scope,map),m,"Map changed");same(await chars.getSession(cs),charBefore,"Character state changed");
   const afterDraft=await drafts.get(draft.id);ok(afterDraft.digest===draftBefore.digest&&afterDraft.version===draftBefore.version,"Studio draft changed");
   ok(await hash(await lib.exportPackage(p.key))===p.digest,"Native source bytes changed");
   const clock=tool(restored,"breath");ok(clock.deadline!==null&&timerRemaining(clock,clock.deadline+1)===0,"Durable deadline");
   checks.push("real CAS and replay","atomic invalid override","complete encounter/repair","private DTO, explicit publication and revoke","rollback, archive, restore, scope isolation","A/B/C/E immutable states");
   return {id:context.sessionId,version:restored.version,values:restored.values,deadline:clock.deadline,checks};
  }finally{a.close();b.close();other.close();rev.close();lib.close();maps.close();chars.close();drafts.close();}
 },payload);
 await page.reload();
 const persisted=await page.evaluate(async({raw,id})=>{const {validatePackageArchive}=await import(new URL("src/domain/adventure/package.ts",document.baseURI).href),{openSessionTools}=await import(new URL("src/data/session-tools.ts",document.baseURI).href);
  const p=await validatePackageArchive(Uint8Array.from(atob(raw),c=>c.charCodeAt(0))),s=await openSessionTools({adventure:p.adventure,sourceDigest:p.digest,sessionId:id});try{const x=await s.get();return {version:x.version,values:x.values,deadline:x.tools.find(t=>t.id==="breath").deadline};}finally{s.close();}
 },{raw:payload.raw,id:result.id});
 expect(persisted).toEqual({version:result.version,values:result.values,deadline:result.deadline});
 await info.attach("safe-f-storage.json",{body:JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,browser:info.project.name,checks:result.checks}),contentType:"application/json"});
});
test("F true separate tabs CAS and bounded session count",async({page,context})=>{
 await page.goto("./");const second=await context.newPage();await second.goto("./");
 const act=(p,sessionId,requestId)=>p.evaluate(async({raw,sessionId,requestId})=>{
  const {validatePackageArchive}=await import(new URL("src/domain/adventure/package.ts",document.baseURI).href),{openSessionTools}=await import(new URL("src/data/session-tools.ts",document.baseURI).href),v=await validatePackageArchive(Uint8Array.from(atob(raw),c=>c.charCodeAt(0))),s=await openSessionTools({adventure:v.adventure,sourceDigest:v.digest,sessionId});
  try{const r=await s.apply({schemaVersion:1,requestId,expectedVersion:0,action:{kind:"trigger",actionId:"prime",override:false}});return {kind:r.kind,version:r.state.version,pressure:r.state.values.pressure};}catch(e){return {kind:"rejected",code:e.diagnostic?.code};}finally{s.close();}
 },{raw:payload.raw,sessionId,requestId});
 const race=await Promise.all([act(page,"tab-race","first"),act(second,"tab-race","second")]);expect(race.map(r=>r.kind).sort()).toEqual(["applied","conflict"]);expect(race.every(r=>r.pressure===1)).toBe(true);
 for(let i=0;i<31;i++)expect((await act(page,"quota-"+i,"prime")).kind).toBe("applied");
 expect((await act(page,"quota-overflow","prime")).kind).toBe("rejected");await second.close();
});
