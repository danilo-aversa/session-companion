// Real native directory chooser on an isolated Linux headed Chromium runner.
// No monkeypatch of showDirectoryPicker, no CDP fake FileSystem handle, no OPFS fallback.
// A test-only user-gesture button invokes the actual Development repository API.
// This is an automated real OS directory proof, not a physical Windows/Edge UI signoff.
import {test,expect} from "@playwright/test";
import assert from "node:assert/strict";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
import {mkdtemp,mkdir,readFile,writeFile,readdir,rm,chmod} from "node:fs/promises";
import {tmpdir} from "node:os";
import {basename,join} from "node:path";
import {createHash} from "node:crypto";
import {towerBytes} from "./multifloor-fixture.mjs";
import {nativeCharacter} from "../iteration-c/character-fixtures.mjs";
const exec=promisify(execFile),hash=x=>createHash("sha256").update(x).digest("hex");
const rootName="SessionCompanion-v1";
async function os(...args){return (await exec("xdotool",args,{timeout:5000})).stdout.trim();}
async function selectFolder(page,path){
 await page.bringToFront();
 await expect(page.getByRole("navigation",{name:"Main navigation"})).toBeVisible();
 const gate=page.getByRole("main",{name:"Master data directory"});
 if(await gate.isVisible()){
  await expect(gate.getByRole("button",{name:"Choose data folder",exact:true})).toBeEnabled();
 }else{
  await page.getByRole("navigation",{name:"Main navigation"}).getByRole("button",{name:"Preferences",exact:true}).click();
  await page.getByRole("navigation",{name:"Preference categories"}).getByRole("button",{name:"Storage",exact:true}).click();
 }
 const mod=await page.evaluate(async()=>{window.__qaDirectoryModule=await import(new URL("src/data/directory-repository.ts",document.baseURI).href);return window.__qaDirectoryModule.supportsDirectory()});
 assert.equal(mod,true,"Actual secure native picker capability required");
 const changed=page.getByRole("button",{name:"Change data folder",exact:true});
 const click=await changed.isVisible()?changed:page.getByRole("button",{name:"Choose data folder",exact:true});
 if(await changed.isVisible()){await changed.click();await page.getByRole("dialog",{name:"Change data folder?"}).getByRole("button",{name:"Choose folder",exact:true}).click();}
 else await click.click();
 await completeNativePicker(path,()=>page.evaluate(async name=>{const s=await window.__qaDirectoryModule.directoryStatus();return s.state==="ready"&&s.name===name},basename(path)));
 const picked=await page.evaluate(async()=>{window.repo=await window.__qaDirectoryModule.reopenDirectory();return {state:"ready",name:repo.name}});
 assert.deepEqual(picked,{state:"ready",name:basename(path)},"Native chooser must return a real authorized folder");
 await page.getByRole("navigation",{name:"Main navigation"}).getByRole("button",{name:"Library",exact:true}).click();
 await expect(page.getByLabel("Adventure package (.scadventure)",{exact:true})).toBeEnabled({timeout:30000});
}
async function completeNativePicker(path,done){
 // Enumerate visible X11 windows in the dedicated runner display. Never type
 // into a page or unrelated window; select an actual native folder dialog.
 let chooserTitle="",chooserId="",observed=[];
 try{
  await expect.poll(async()=>{
   const ids=(await os("search","--onlyvisible","--name",".").catch(()=>"")).split(/\s+/).filter(Boolean);
   observed=[];for(const id of ids){const title=await os("getwindowname",id).catch(()=>"");observed.push({id,title});if(/select.*(?:folder|directory)|choose.*(?:folder|directory)|open.*(?:folder|directory)|^Open$|^Select$|^Choose$/i.test(title)){chooserTitle=title;chooserId=id;return true;}}
   return false;
  },{timeout:15000}).toBe(true);
 }catch(e){console.log("QA_NATIVE_PICKER_WINDOWS "+JSON.stringify(observed));throw e;}
 await os("windowactivate","--sync",chooserId);await os("key","--clearmodifiers","ctrl+l");await os("type","--clearmodifiers","--delay","1",path);await os("key","--clearmodifiers","Return");
 await expect.poll(async()=>{
  if(await done())return true;
  const title=await os("getwindowname",chooserId).catch(()=>"");
  if(title===chooserTitle)await os("key","--clearmodifiers","Return");
  return false;
 },{timeout:18000}).toBe(true);
}
async function inspect(dir){
 const root=join(dir,rootName),names=(await readdir(root,{withFileTypes:true})).filter(x=>x.isDirectory()).map(x=>x.name).sort(),records=[];
 for(const name of names){const base=join(root,name),slots=[];for(const slot of ["a","b"]){try{const m=JSON.parse(await readFile(join(base,"commit-"+slot+".json"),"utf8"));const bytes=await readFile(join(base,"generation-"+m.token+".bin"));assert.equal(m.bytes,bytes.length);assert.equal(m.digest,hash(bytes));slots.push({slot,generation:m.generation,digest:m.digest,bytes:m.bytes});}catch(e){if(e.code!=="ENOENT")throw e;}}assert.ok(slots.length>0,"Namespace missing verified disk generation");records.push({name,slots});}
 return records;
}
test("G1 real selected native directory, canonical files, clean origin reselection and failed writes",async({browser},info)=>{
 test.setTimeout(480000);assert.equal(info.project.name,"chromium");
 const parent=await mkdtemp(join(tmpdir(),"sc-qa-real-folder-")),dir=join(parent,"QA-directory-A"),other=join(parent,"QA-directory-B"),backup=join(parent,"QA-directory-backup"),aggregate=join(parent,"QA-directory-migration");await mkdir(dir);await mkdir(other);await mkdir(backup);await mkdir(aggregate);await writeFile(join(backup,"backup-sentinel.txt"),"unrelated backup file");await writeFile(join(dir,"unrelated.txt"),"QA sentinel unchanged");
 const contexts=[],checks=[],evidence={};
 const start=async()=>{const context=await browser.newContext();contexts.push(context);const p=await context.newPage();await p.goto(info.project.use.baseURL);return p;};
 try{
  const page=await start();await expect(page.getByRole("main",{name:"Master data directory"})).toBeVisible();await expect(page.getByLabel("Adventure package (.scadventure)",{exact:true})).toHaveCount(0);await selectFolder(page,dir);checks.push("actual mounted directory gate and native folder selected via browser UI");
  const p=Array.from(towerBytes()),actor=nativeCharacter("caster");
  // Import through the actual mounted Library, not merely a repository call.
  await page.getByLabel("Adventure package (.scadventure)",{exact:true}).setInputFiles({name:"qa-folder.scadventure",mimeType:"application/zip",buffer:Buffer.from(p)});
  await expect(page.getByRole("region",{name:"Native adventures"}).getByRole("heading",{name:"La campana e la torre di servizio",exact:true})).toBeVisible({timeout:30000});
  const expected=await page.evaluate(async({p,actor})=>{
   const load=x=>import(new URL(x,document.baseURI).href),{openNativeLibrary}=await load("src/data/native-library.ts"),{openCharacterStore}=await load("src/data/character-store.ts"),{openDraftStore}=await load("src/data/draft-store.ts"),{openMapStateStore}=await load("src/data/map-state.ts"),{openSessionTools}=await load("src/data/session-tools.ts"),{writeDirectoryTheme}=await load("src/app/preferences.ts"),{validatePackageArchive}=await load("src/domain/adventure/package.ts");
   window.pkg=await validatePackageArchive(new Uint8Array(p));const a=window.pkg.adventure,scope={id:a.manifest.id,revision:a.manifest.revision},m=a.maps[0];window.mapScope={...scope,mapId:m.id,sessionId:"qa-folder"};window.characterScope={id:actor.id,revision:actor.revision,sessionId:"qa-folder"};window.toolContext={adventure:a,sourceDigest:window.pkg.digest,sessionId:"qa-folder"};
   const lib=await openNativeLibrary(repo);if(!(await lib.list()).some(x=>x.digest===window.pkg.digest))throw Error("Mounted import not persisted in chosen directory");await lib.setPosition(scope,{chapterId:"repair",sectionId:"loft"});await lib.toggleBookmark(scope,{chapterId:"repair",sectionId:"loft"});lib.close();
   const c=await openCharacterStore(repo);await c.importCharacter(new File([JSON.stringify(actor)],"qa-character.json"));const s=await c.openSession(characterScope);await c.apply(characterScope,s.version,{kind:"hp",current:22,max:35,temp:4});c.close();
   const d=await openDraftStore(repo),draft=await d.importSource(new File([window.pkg.bytes],"qa-tower.zip"));window.draftId=draft.id;await d.save(draft.id,draft.version,[],{brief:"QA selected folder draft",plan:"",review:""});d.close();
   const maps=await openMapStateStore(repo),before=await maps.get(mapScope,m);await maps.apply(mapScope,m,before.version,{kind:"reveal",floorId:"loft",regionId:"signal-room"});maps.close();
   const tools=await openSessionTools(toolContext,undefined,repo);const cmd={schemaVersion:1,requestId:"qa-folder-clock",expectedVersion:0,action:{kind:"clock-step",id:"tide",delta:1}};await tools.apply(cmd);tools.close();
   await writeDirectoryTheme(repo,"dark",await repo.read("settings"));return {scope,mapScope,characterScope,draftId,cmd,digest:window.pkg.digest};
  },{p,actor});evidence.first=await inspect(dir);assert.ok(evidence.first.length>=6,"All canonical domains must have disk files");
  assert.equal(await readFile(join(dir,"unrelated.txt"),"utf8"),"QA sentinel unchanged");checks.push("native package/Reader, character, Studio, map, F receipt and theme committed on actual OS disk");
  // A completely separate browser context has a new origin store. The old
  // directory must recover without the prior handle or browser index.
  await page.context().close();const reopened=await start();await expect(reopened.getByRole("main",{name:"Master data directory"})).toBeVisible();await reopened.evaluate(async()=>{const m=await import(new URL("src/data/directory-repository.ts",document.baseURI).href);if((await m.directoryStatus()).state!=="unselected")throw Error("Clean context unexpectedly has cached handle");});
  await selectFolder(reopened,dir);
  const actual=await reopened.evaluate(async({expected,p})=>{
   const load=x=>import(new URL(x,document.baseURI).href),{openNativeLibrary}=await load("src/data/native-library.ts"),{openCharacterStore}=await load("src/data/character-store.ts"),{openDraftStore}=await load("src/data/draft-store.ts"),{openMapStateStore}=await load("src/data/map-state.ts"),{openSessionTools}=await load("src/data/session-tools.ts"),{readDirectoryTheme}=await load("src/app/preferences.ts"),{validatePackageArchive}=await load("src/domain/adventure/package.ts");
   const pkg=await validatePackageArchive(new Uint8Array(p));const lib=await openNativeLibrary(repo),reader=await lib.getReaderState(expected.scope),exact=await lib.exportPackage(expected.scope);lib.close();
   const c=await openCharacterStore(repo),character=await c.getSession(expected.characterScope);c.close();
   const d=await openDraftStore(repo),draft=await d.get(expected.draftId);d.close();const maps=await openMapStateStore(repo),map=await maps.get(expected.mapScope,pkg.adventure.maps[0]);maps.close();
   const tools=await openSessionTools({adventure:pkg.adventure,sourceDigest:pkg.digest,sessionId:"qa-folder"},undefined,repo),duplicate=await tools.apply(expected.cmd),state=await tools.get();tools.close();const theme=await readDirectoryTheme(repo);
   return {reader:reader.position,bookmark:reader.bookmarks.length,exact:exact.length===p.length&&exact.every((v,i)=>v===p[i]),hp:character.hp.current,draft:draft.metadata.brief,reveal:map.revealed.length,clock:state.tools.find(t=>t.id==="tide").value,duplicate:duplicate.kind,theme:theme.theme};
  },{expected,p});
  assert.deepEqual(actual,{reader:{chapterId:"repair",sectionId:"loft"},bookmark:1,exact:true,hp:22,draft:"QA selected folder draft",reveal:1,clock:1,duplicate:"duplicate",theme:"dark"});checks.push("fresh origin context selected same directory and recovered exact state and receipt");
  // Normal selected-folder Master, no rendezvous configured in this test server.
  // Local launch must work through the actual Library UI with the saved HP,
  // not a reinitialized actor or a simulated connection.
  await expect(reopened.getByText("Local start available · guest invitations not configured",{exact:true})).toBeVisible();
  await reopened.getByRole("button",{name:"Choose characters · 0",exact:true}).click();
  const choices=reopened.getByRole("region",{name:"Live character selection"});
  await choices.getByLabel("Character source").selectOption("qa-folder");
  const savedChoice=choices.getByRole("button",{name:actor.name+" · "+actor.revision+" · HP 22",exact:true});
  await savedChoice.click();await expect(savedChoice).toHaveAttribute("aria-pressed","true");
  await reopened.getByRole("button",{name:"Start live session",exact:true}).click();
  await expect(reopened).toHaveURL(/#\/live\/session\//,{timeout:30000});
  const localHash=new URL(reopened.url()).hash;
  await expect(reopened.getByRole("heading",{name:"La campana e la torre di servizio",exact:true})).toBeVisible();
  await expect(reopened.getByRole("button",{name:"Create invitation",exact:true})).toBeDisabled();
  await expect(reopened.getByText(/Local session active\. Guest invitations are unavailable/)).toBeVisible();
  const readHost=async page=>page.evaluate(async()=>{
   const mod=await import(new URL("src/data/browser-host.ts",document.baseURI).href),host=mod.currentBrowserHost();
   if(!host)throw Error("Actual browser host missing");
   const id=location.hash.split("/").at(-1),result=await host.snapshot(id);
   if(result.kind!=="snapshot"||result.snapshot.capability!=="owner")throw Error("Owner snapshot unavailable");
   const s=result.snapshot;return {id:s.id,packageReady:s.packageReady,characters:s.characters.map(c=>({name:c.sheet.name,hp:c.sheet.hp.current})),blackout:s.projection.blackout,members:s.members.length};
  });
  const launched=await readHost(reopened);
  assert.deepEqual(launched,{id:localHash.split("/").at(-1),packageReady:true,characters:[{name:actor.name,hp:22}],blackout:true,members:0});
  await reopened.getByRole("navigation",{name:"Main navigation"}).getByRole("button",{name:"Live session",exact:true}).click();
  await reopened.getByRole("button",{name:"Stop browser host",exact:true}).click();
  await expect(reopened.getByRole("button",{name:"Start browser host",exact:true})).toBeEnabled();
  checks.push("actual one-click Library start without rendezvous, exact saved party HP and no guest invitation; host stopped before backup");
  // Back up before the deliberately noncanonical qa-cas test namespace exists.
  // Actual Preferences action + OS picker, with a new clean browser origin.
  const sourceBeforeCopy=await inspect(dir);
  await reopened.getByRole("navigation",{name:"Main navigation"}).getByRole("button",{name:"Preferences",exact:true}).click();
  await reopened.getByRole("navigation",{name:"Preference categories"}).getByRole("button",{name:"Storage",exact:true}).click();
  const copyButton=reopened.getByRole("button",{name:"Back up entire directory",exact:true});
  await expect(copyButton).toBeEnabled();await copyButton.click();
  const copyNotice=reopened.getByText(/namespaces verified in QA-directory-backup\. The current directory is unchanged/);
  await completeNativePicker(backup,()=>copyNotice.isVisible());await expect(copyNotice).toBeVisible();
  evidence.backup=await inspect(backup);
  const latest=rows=>rows.map(({name,slots})=>{const m=[...slots].sort((a,b)=>b.generation-a.generation)[0];return {name,generation:m.generation,digest:m.digest,bytes:m.bytes}});
  assert.deepEqual(latest(evidence.backup),latest(sourceBeforeCopy),"Every current canonical namespace is copied with exact verified bytes");
  assert.deepEqual(await inspect(dir),sourceBeforeCopy,"Backup must not modify source");
  assert.equal(await readFile(join(backup,"backup-sentinel.txt"),"utf8"),"unrelated backup file");
  assert.equal(await reopened.evaluate(async()=> (await window.__qaDirectoryModule.directoryStatus()).name),"QA-directory-A");
  const restored=await start();await selectFolder(restored,backup);
  const recoveredBackup=await restored.evaluate(async()=>{
   const entries=await Promise.all(["adventures","characters","drafts","settings"].map(k=>repo.read(k)));
   return {all:entries.every(x=>x.generation>0&&!x.recovered&&x.bytes?.length>0),theme:new TextDecoder().decode(entries[3].bytes)};
  });assert.deepEqual(recoveredBackup,{all:true,theme:"dark"});
  await expect(restored.getByRole("region",{name:"Native adventures"}).getByRole("heading",{name:"La campana e la torre di servizio",exact:true})).toBeVisible();
  // Resume the copied actual host session in the fresh browser context.
  await restored.evaluate(h=>{location.hash=h},localHash);
  await restored.getByRole("button",{name:"Resume host",exact:true}).click();
  await expect(restored.getByRole("heading",{name:"La campana e la torre di servizio",exact:true})).toBeVisible({timeout:30000});
  assert.deepEqual(await readHost(restored),launched,"Restored physical backup must reopen the actual authoritative session and saved party");
  await restored.evaluate(async()=>{const mod=await import(new URL("src/data/browser-host.ts",document.baseURI).href);await mod.stopBrowserHost()});
  await restored.context().close();await reopened.bringToFront();
  checks.push("actual mounted complete directory backup, exact latest generation hashes, source and sentinel unchanged, clean context selects copy");
  const cas=await reopened.evaluate(async()=>{const m=window.__qaDirectoryModule,b=await m.reopenDirectory(),enc=new TextEncoder(),one=await repo.commit("qa-cas",await repo.read("qa-cas"),enc.encode("first"));const both=await Promise.allSettled([repo.commit("qa-cas",one,enc.encode("second-a")),b.commit("qa-cas",one,enc.encode("second-b"))]);b.close();return {applied:both.filter(x=>x.status==="fulfilled").length,rejected:both.filter(x=>x.status==="rejected").length,generation:(await repo.read("qa-cas")).generation};});assert.deepEqual(cas,{applied:1,rejected:1,generation:2});
  const previousPreimage=await reopened.evaluate(()=>repo.read("qa-cas").then(({generation,token,recovered})=>({generation,token,recovered})));const ns=join(dir,rootName,"qa-cas"),slots=(await inspect(dir)).find(x=>x.name==="qa-cas").slots.sort((a,b)=>b.generation-a.generation),newest=join(ns,"commit-"+slots[0].slot+".json");await writeFile(newest,"{");
  const recovery=await reopened.evaluate(async()=>{const current=await repo.read("qa-cas"),blocked=await repo.commit("qa-cas",current,new TextEncoder().encode("unreviewed")).then(()=>false,()=>true),saved=await repo.recover("qa-cas",current);return {recovered:current.recovered,blocked,previous:new TextDecoder().decode(current.bytes),saved:new TextDecoder().decode(saved.bytes),clean:!saved.recovered};});assert.deepEqual(recovery,{recovered:true,blocked:true,previous:"first",saved:"first",clean:true});const staleToken=await reopened.evaluate(async old=>repo.commit("qa-cas",old,new TextEncoder().encode("stale generation token")).then(()=>false,()=>true),previousPreimage);assert.equal(staleToken,true,"Same generation number with old token cannot overwrite recovered commit");checks.push("real external corruption, explicit previous-generation recovery, exact token CAS");
  // Remove OS write permission on the synthetic namespace only; no fabricated
  // browser error. A rejected write must preserve the prior on-disk generation.
  await chmod(ns,0o555);let denied;try{denied=await reopened.evaluate(async()=>{const s=await repo.read("qa-cas");return repo.commit("qa-cas",s,new TextEncoder().encode("cannot-write")).then(()=>false,()=>true);});}finally{await chmod(ns,0o755);}
  assert.equal(denied,true,"Actual write error must not acknowledge cache-only success");
  assert.equal(await reopened.evaluate(async()=>new TextDecoder().decode((await repo.read("qa-cas")).bytes)),"first");checks.push("actual filesystem write denial preserves last good state");
  // A distinct tab in the same context holds a repository opened before the
  // real selection change. Its prior preimage must not authorize old-folder writes.
  const stale=await reopened.context().newPage();await stale.goto(info.project.use.baseURL);
  await stale.evaluate(async()=>{const m=await import(new URL("src/data/directory-repository.ts",document.baseURI).href);window.oldRepo=await m.reopenDirectory();window.oldPreimage=await oldRepo.read("qa-cas");});
  const oldFolderBefore=await inspect(dir);await reopened.bringToFront();
  await selectFolder(reopened,other);const empty=await reopened.evaluate(async()=> (await repo.read("adventures")).generation);assert.equal(empty,0);assert.equal(await readFile(join(dir,"unrelated.txt"),"utf8"),"QA sentinel unchanged");evidence.after=await inspect(dir);checks.push("explicit directory switch, no silent merge or sentinel modification");
  const fenced=await stale.evaluate(async()=>({read:await oldRepo.read("qa-cas").then(()=>false,()=>true),write:await oldRepo.commit("qa-cas",oldPreimage,new TextEncoder().encode("stale tab")).then(()=>false,()=>true)}));
  assert.deepEqual(fenced,{read:true,write:true});assert.deepEqual(await inspect(dir),oldFolderBefore);await stale.close();
  checks.push("real selected-folder cross-tab fencing rejects stale reads and writes with unchanged old disk generations");
  // Seed the explicit legacy browser archive independently, then migrate through
  // the mounted Preferences action. Never claim implicit migration.
  const seeded=await reopened.evaluate(async p=>{const {openNativeLibrary}=await import(new URL("src/data/native-library.ts",document.baseURI).href);const legacy=await openNativeLibrary();try{await legacy.importPackage(new File([new Uint8Array(p)],"qa-legacy.scadventure"));return (await legacy.list()).map(r=>r.digest)}finally{legacy.close()}},p);
  assert.deepEqual(seeded,[expected.digest]);
  await reopened.getByRole("navigation",{name:"Main navigation"}).getByRole("button",{name:"Preferences",exact:true}).click();
  await reopened.getByRole("navigation",{name:"Preference categories"}).getByRole("button",{name:"Storage",exact:true}).click();
  await reopened.getByRole("button",{name:"Migrate native browser archive",exact:true}).click();
  await reopened.getByRole("dialog",{name:"Migrate native adventure archive?"}).getByRole("button",{name:"Migrate native archive",exact:true}).click();
  await expect(reopened.getByText(/1 native adventure revisions migrated and read back from disk/)).toBeVisible({timeout:30000});
  const migration=await reopened.evaluate(async p=>{const {openNativeLibrary}=await import(new URL("src/data/native-library.ts",document.baseURI).href),legacy=await openNativeLibrary(),disk=await openNativeLibrary(repo);try{const rows=await disk.list(),before=await legacy.list(),bytes=await disk.exportPackage({id:rows[0].id,revision:rows[0].revision});return {count:rows.length,digest:rows[0].digest,legacy:before.map(r=>r.digest),exact:bytes.length===p.length&&bytes.every((x,i)=>x===p[i])}}finally{legacy.close();disk.close()}},p);
  assert.deepEqual(migration,{count:1,digest:expected.digest,legacy:[expected.digest],exact:true});evidence.migration=await inspect(other);assert.deepEqual(await inspect(dir),evidence.after);checks.push("explicit mounted migration to second real directory, exact bytes and legacy/previous folder preserved");
  // Populate the historical browser stores independently, keeping the already
  // imported native source. The aggregate UI must copy all domains, not only A.
  const legacyState=await reopened.evaluate(async({p,actor})=>{
   const load=x=>import(new URL(x,document.baseURI).href),{validatePackageArchive}=await load("src/domain/adventure/package.ts"),{openCharacterStore}=await load("src/data/character-store.ts"),{openDraftStore}=await load("src/data/draft-store.ts"),{openMapStateStore}=await load("src/data/map-state.ts"),{openSessionTools}=await load("src/data/session-tools.ts");
   const pkg=await validatePackageArchive(new Uint8Array(p)),a=pkg.adventure,map=a.maps[0],scope={id:a.manifest.id,revision:a.manifest.revision,mapId:map.id,sessionId:"qa-legacy-migration"},cs={id:actor.id,revision:actor.revision,sessionId:"qa-legacy-migration"},tc={adventure:a,sourceDigest:pkg.digest,sessionId:"qa-legacy-migration"};
   const c=await openCharacterStore(),d=await openDraftStore(),m=await openMapStateStore(),t=await openSessionTools(tc);
   try{
    await c.importCharacter(new File([JSON.stringify(actor)],"qa-legacy-actor.json"));const s=await c.openSession(cs);await c.apply(cs,s.version,{kind:"hp",current:21,max:s.hp.max,temp:1});
    const draft=await d.create("interactive","QA aggregate migration");const before=await m.get(scope,map);await m.apply(scope,map,before.version,{kind:"reveal",floorId:"loft",regionId:"signal-room"});
    const command={schemaVersion:1,requestId:"qa-aggregate-receipt",expectedVersion:0,action:{kind:"clock-step",id:"tide",delta:1}};await t.apply(command);
    localStorage.setItem("session-companion:theme:v1","dark");
    return {cs,scope,draftId:draft.id,draftDigest:draft.digest,command};
   }finally{c.close();d.close();m.close();t.close()}
  },{p,actor});
  const aggregateButton=reopened.getByRole("button",{name:"Migrate browser archives to new folder",exact:true});
  await expect(aggregateButton).toBeEnabled();await aggregateButton.click();
  const aggregateNotice=reopened.getByText(/namespaces verified in QA-directory-migration\. The current directory is unchanged/);
  await completeNativePicker(aggregate,()=>aggregateNotice.isVisible());await expect(aggregateNotice).toBeVisible();
  evidence.aggregate=await inspect(aggregate);assert.ok(evidence.aggregate.length>=6);
  assert.deepEqual(await inspect(other),evidence.migration,"Aggregate migration does not overwrite current directory");
  assert.equal(await reopened.evaluate(async()=> (await window.__qaDirectoryModule.directoryStatus()).name),"QA-directory-B");
  const sourceHP=await reopened.evaluate(async cs=>{const {openCharacterStore}=await import(new URL("src/data/character-store.ts",document.baseURI).href),c=await openCharacterStore();try{return (await c.getSession(cs)).hp.current}finally{c.close()}},legacyState.cs);assert.equal(sourceHP,21);
  const migrated=await start();await selectFolder(migrated,aggregate);
  const restoredAggregate=await migrated.evaluate(async({p,legacyState})=>{
   const load=x=>import(new URL(x,document.baseURI).href),{validatePackageArchive}=await load("src/domain/adventure/package.ts"),{openNativeLibrary}=await load("src/data/native-library.ts"),{openCharacterStore}=await load("src/data/character-store.ts"),{openDraftStore}=await load("src/data/draft-store.ts"),{openMapStateStore}=await load("src/data/map-state.ts"),{openSessionTools}=await load("src/data/session-tools.ts");
   const pkg=await validatePackageArchive(new Uint8Array(p)),a=pkg.adventure,scope={id:a.manifest.id,revision:a.manifest.revision},tc={adventure:a,sourceDigest:pkg.digest,sessionId:"qa-legacy-migration"};
   const n=await openNativeLibrary(repo),c=await openCharacterStore(repo),d=await openDraftStore(repo),m=await openMapStateStore(repo),t=await openSessionTools(tc,undefined,repo);
   try{const bytes=await n.exportPackage(scope);return {exact:bytes.length===p.length&&bytes.every((x,i)=>x===p[i]),hp:(await c.getSession(legacyState.cs)).hp.current,draft:(await d.get(legacyState.draftId)).digest===legacyState.draftDigest,reveal:(await m.get(legacyState.scope,a.maps[0])).revealed.length,receipt:(await t.apply(legacyState.command)).kind,theme:new TextDecoder().decode((await repo.read("settings")).bytes)}}finally{n.close();c.close();d.close();m.close();t.close()}
  },{p,legacyState});assert.deepEqual(restoredAggregate,{exact:true,hp:21,draft:true,reveal:1,receipt:"duplicate",theme:"dark"});
  checks.push("actual aggregate migration via mounted Preferences native chooser: native/character/Studio/map/F receipt/theme, original browser and selected directory preserved");

 }finally{
  const safe=join("test-results","qa-directory-safe");await mkdir(safe,{recursive:true});await writeFile(join(safe,"selected-directory.json"),JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,checks,evidence,scope:"actual headed Chrome mounted directory gate and import, native chooser on synthetic Linux runner folder; physical Windows/Edge separate"},null,2));
  await Promise.allSettled(contexts.map(c=>c.close()));await rm(parent,{recursive:true,force:true});
 }
});
