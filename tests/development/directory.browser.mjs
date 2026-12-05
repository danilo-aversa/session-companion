import {test,expect} from "@playwright/test";
import {readFile} from "node:fs/promises";
test("Directory actual FileSystemDirectoryHandle generation recovery and NativeStore import/edit/reopen (OPFS diagnostic, not native picker)",async({page},info)=>{
 test.skip(info.project.name!=="chromium","DM directory engine diagnostic is Chromium; guest cross-browser tested separately");
 await page.goto("./");const result=await page.evaluate(async()=>{
 const load=p=>import(new URL(p,document.baseURI).href);const {openDirectoryRepository}=await load("src/data/directory-repository.ts"),{openNativeLibrary}=await load("src/data/native-library.ts"),{interactionExample}=await load("src/domain/session-tools/example.ts"),{writeZip}=await load("src/domain/adventure/zip.ts"),{validatePackageArchive}=await load("src/domain/adventure/package.ts");
 const handle=await navigator.storage.getDirectory();const unrelated=await handle.getFileHandle("unrelated.txt",{create:true}),writer=await unrelated.createWritable();await writer.write("leave untouched");await writer.close();
 const a=await openDirectoryRepository(handle,true),b=await openDirectoryRepository(handle),store=await openNativeLibrary(a),pkg=await validatePackageArchive(writeZip(interactionExample())),key={id:pkg.adventure.manifest.id,revision:pkg.adventure.manifest.revision};
 const imported=await store.importPackage(new File([pkg.bytes],"test.scadventure")),pos={chapterId:"session",sectionId:"intake"};await store.setPosition(key,pos);await store.toggleBookmark(key,pos);const before=await a.read("adventures");store.close();a.close();
 const reopened=await openNativeLibrary(b),state=await reopened.getReaderState(key),exact=await reopened.exportPackage(key);const stale=await b.commit("adventures",{...before,generation:before.generation-1},before.bytes).then(()=>false,()=>true);
 const dir=await (await handle.getDirectoryHandle("SessionCompanion-v1")).getDirectoryHandle("adventures");const slot=before.generation%2===1?"a":"b";const bad=await (await dir.getFileHandle("commit-"+slot+".json")).createWritable();await bad.write("{");await bad.close();
 const damaged=await b.read("adventures"),blocked=await b.commit("adventures",damaged,damaged.bytes).then(()=>false,()=>true),recovered=await b.recover("adventures",damaged);
 const abaBlocked=await b.commit("adventures",before,before.bytes).then(()=>false,()=>true);const after=await reopened.getReaderState(key);reopened.close();b.close();return {imported:imported.status,exact:exact.length===pkg.bytes.length&&exact.every((v,i)=>v===pkg.bytes[i]),position:state.position,bookmark:state.bookmarks.length,stale,abaBlocked,damaged:damaged.recovered,blocked,recovered:!recovered.recovered,after:after.position,unrelated:await (await unrelated.getFile()).text()};
 });expect(result).toEqual({imported:"imported",exact:true,position:{chapterId:"session",sectionId:"intake"},bookmark:1,stale:true,abaBlocked:true,damaged:true,blocked:true,recovered:true,after:{chapterId:"session",sectionId:"intake"},unrelated:"leave untouched"});
});

test("Directory actual consumer roundtrip: Character, Studio, map state, F and settings (OPFS diagnostic)",async({page},info)=>{
 test.skip(info.project.name!=="chromium","DM directory engine diagnostic");await page.goto("./");const fixture=await readFile("fixtures/iteration-c/martial.json","utf8");
 const result=await page.evaluate(async fixture=>{
 const load=p=>import(new URL(p,document.baseURI).href);const {openDirectoryRepository}=await load("src/data/directory-repository.ts"),{openCharacterStore}=await load("src/data/character-store.ts"),{openDraftStore}=await load("src/data/draft-store.ts"),{openMapStateStore}=await load("src/data/map-state.ts"),{openSessionTools}=await load("src/data/session-tools.ts"),{readDirectoryTheme,writeDirectoryTheme}=await load("src/app/preferences.ts"),{interactionExample}=await load("src/domain/session-tools/example.ts"),{validatePackageArchive}=await load("src/domain/adventure/package.ts"),{writeZip}=await load("src/domain/adventure/zip.ts");
 const handle=await navigator.storage.getDirectory(),repo=await openDirectoryRepository(handle,true),pkg=await validatePackageArchive(writeZip(interactionExample())),map=pkg.adventure.maps[0],scope={id:pkg.adventure.manifest.id,revision:pkg.adventure.manifest.revision,mapId:map.id,sessionId:"directory-session"},toolContext={adventure:pkg.adventure,sourceDigest:pkg.digest,sessionId:scope.sessionId};
 const c=await openCharacterStore(repo),imported=await c.importCharacter(new File([fixture],"character.json")),key={id:imported.record.source.id,revision:imported.record.source.revision,sessionId:"directory-session"},initial=await c.openSession(key),hp=await c.apply(key,initial.version,{kind:"hp",current:22,max:49,temp:0});const charBackup=await c.exportBackup();c.close();
 const d=await openDraftStore(repo),draft=await d.create("interactive","Directory draft"),saved=await d.save(draft.id,draft.version,[],{brief:"Saved brief",plan:"Plan",review:"Review"});const draftBackup=await d.exportBackup();d.close();
 const m=await openMapStateStore(repo),initialMap=await m.get(scope,map),changed=await m.apply(scope,map,initialMap.version,{kind:"reveal",floorId:"ground",regionId:"intake"});m.close();
 const t=await openSessionTools(toolContext,undefined,repo);const cmd={schemaVersion:1,requestId:"directory-clock",expectedVersion:0,action:{kind:"clock-step",id:"rising-water",delta:1}};const receipt=await t.apply(cmd);t.close();await writeDirectoryTheme(repo,"dark",(await readDirectoryTheme(repo)).preimage);repo.close();
 const again=await openDirectoryRepository(handle),c2=await openCharacterStore(again),d2=await openDraftStore(again),m2=await openMapStateStore(again),t2=await openSessionTools(toolContext,undefined,again);const oldHp=await c2.getSession(key),oldDraft=await d2.get(saved.id),oldMap=await m2.get(scope,map),oldTools=await t2.get(),duplicate=await t2.apply(cmd),theme=await readDirectoryTheme(again);
 const stale=await c2.apply(key,initial.version,{kind:"hp",current:1,max:49,temp:0}).then(()=>false,()=>true);await c2.restoreBackup(new File([charBackup],"characters.json"));await d2.restoreBackup(new File([draftBackup],"drafts.zip"));const restoredHp=await c2.getSession(key),restoredDraft=await d2.get(saved.id);
 c2.close();d2.close();m2.close();t2.close();again.close();return {hp:oldHp.hp.current,version:oldHp.version===hp.version,brief:oldDraft.metadata.brief,map:oldMap.version===changed.version,tools:oldTools.version===receipt.state.version,duplicate:duplicate.kind,theme:theme.theme,stale,restoredHp:restoredHp.hp.current,restoredVersion:restoredHp.version>oldHp.version,restoredDraft:restoredDraft.version>oldDraft.version};
 },fixture);expect(result).toEqual({hp:22,version:true,brief:"Saved brief",map:true,tools:true,duplicate:"duplicate",theme:"dark",stale:true,restoredHp:22,restoredVersion:true,restoredDraft:true});
});

test("Whole directory backup copies verified current namespaces to a fresh folder without replacing either source or unrelated files",async({page},info)=>{
 test.skip(info.project.name!=="chromium","OPFS diagnostic directory handles");
 await page.goto(info.project.use.baseURL);
 const result=await page.evaluate(async()=>{
 const {openDirectoryRepository,copyDirectoryRepository}=await import(new URL("src/data/directory-repository.ts",document.baseURI).href);
 const root=await navigator.storage.getDirectory(),source=await root.getDirectoryHandle("source",{create:true}),dest=await root.getDirectoryHandle("backup",{create:true}),encode=s=>new TextEncoder().encode(s),decode=b=>new TextDecoder().decode(b);
 const a=await openDirectoryRepository(source,true);
 const unrelated=await dest.getFileHandle("keep.txt",{create:true}),w=await unrelated.createWritable();await w.write("keep");await w.close();
 const ns=["settings","adventures","characters","drafts","live-authority","map-"+"a".repeat(64),"tools-"+"b".repeat(64),"package-"+"c".repeat(64)];
 for(const key of ns){const initial=await a.read(key);await a.commit(key,initial,encode(key+"-one"));const next=await a.read(key);await a.commit(key,next,encode(key+"-two"))}
 const copy=await copyDirectoryRepository(a,dest);
 const b=await openDirectoryRepository(dest);const values=await Promise.all(ns.map(async key=>decode((await b.read(key)).bytes)));
 const blocked=await copyDirectoryRepository(a,dest).then(()=>false,()=>true);
 const original=decode((await a.read("settings")).bytes),before=await b.read("settings");await b.commit("settings",before,encode("backup edited"));const after=decode((await a.read("settings")).bytes);
 a.close();b.close();
 return {namespaces:copy.namespaces,values,blocked,original,after,unrelated:await(await unrelated.getFile()).text()};
 });
 expect(result).toEqual({namespaces:8,values:["settings","adventures","characters","drafts","live-authority","map-"+"a".repeat(64),"tools-"+"b".repeat(64),"package-"+"c".repeat(64)].map(key=>key+"-two"),blocked:true,original:"settings-two",after:"settings-two",unrelated:"keep"});
});

test("Changing Master folder in a second tab fences the first tab's selected repository and restores the original folder intact",async({context},info)=>{
 test.skip(info.project.name!=="chromium","OPFS diagnostic directory handles");
 await context.addInitScript(()=>{Object.defineProperty(window,"showDirectoryPicker",{configurable:true,value:async()=>{const root=await navigator.storage.getDirectory();return root.getDirectoryHandle(window.testDirectory||"first",{create:true})}});Object.defineProperty(FileSystemDirectoryHandle.prototype,"queryPermission",{configurable:true,value:async()=>"granted"});Object.defineProperty(FileSystemDirectoryHandle.prototype,"requestPermission",{configurable:true,value:async()=>"granted"})});
 const first=await context.newPage(),second=await context.newPage();await first.goto(info.project.use.baseURL);await second.goto(info.project.use.baseURL);
 await first.evaluate(async()=>{window.testDirectory="first";const m=await import(new URL("src/data/directory-repository.ts",document.baseURI).href);window.oldRepo=await m.chooseDirectory();const before=await oldRepo.read("settings");await oldRepo.commit("settings",before,new TextEncoder().encode("light"));window.oldPreimage=await oldRepo.read("settings")});
 await second.evaluate(async()=>{window.testDirectory="second";const m=await import(new URL("src/data/directory-repository.ts",document.baseURI).href);const repo=await m.chooseDirectory();const before=await repo.read("settings");await repo.commit("settings",before,new TextEncoder().encode("dark"));repo.close()});
 const result=await first.evaluate(async()=>{const m=await import(new URL("src/data/directory-repository.ts",document.baseURI).href);const stale=await oldRepo.commit("settings",oldPreimage,new TextEncoder().encode("bad")).then(()=>false,()=>true);const current=await m.reopenDirectory(),currentValue=new TextDecoder().decode((await current.read("settings")).bytes);current.close();const root=await navigator.storage.getDirectory(),original=await m.openDirectoryRepository(await root.getDirectoryHandle("first")),originalValue=new TextDecoder().decode((await original.read("settings")).bytes);original.close();return {stale,currentValue,originalValue}});
 expect(result).toEqual({stale:true,currentValue:"dark",originalValue:"light"});
});
