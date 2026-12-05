import {test,expect} from "@playwright/test";
import {readFile} from "node:fs/promises";
test("LAN actual direct WebRTC authority, six independent contexts, D/F and restart",async({browser},info)=>{
 const contexts=[],pages=[];const fixture=await readFile("fixtures/iteration-c/martial.json","utf8");
 try{
 for(let i=0;i<6;i++){const c=await browser.newContext();contexts.push(c);const p=await c.newPage();pages.push(p);await p.goto(info.project.use.baseURL)}
 const [dm,...guests]=pages;const useDirectory=info.project.name==="chromium";
 await dm.evaluate(async ({fixture,useDirectory})=>{
 const load=p=>import(new URL(p,document.baseURI).href);const {openLanHostService}=await load("src/data/lan-service.ts"),{interactionExample}=await load("src/domain/session-tools/example.ts"),{validatePackageArchive}=await load("src/domain/adventure/package.ts"),{writeZip}=await load("src/domain/adventure/zip.ts"),{importCharacterBytes}=await load("src/domain/character/importer.ts"),{initialCharacterSession}=await load("src/domain/character/session.ts"),{playerSheet}=await load("src/domain/character/player.ts");
 const files=interactionExample(),m=JSON.parse(new TextDecoder().decode(files.get("manifest.json")));m.assets.push({id:"lan-image",path:"assets/lan.png",mediaType:"image/png",visibility:"public"});files.set("manifest.json",new TextEncoder().encode(JSON.stringify(m)));const canvas=document.createElement("canvas");canvas.width=1;canvas.height=1;canvas.getContext("2d").fillRect(0,0,1,1);const image=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));files.set("assets/lan.png",new Uint8Array(await image.arrayBuffer()));
 const pkg=await validatePackageArchive(writeZip(files)),record=await importCharacterBytes(new TextEncoder().encode(fixture)),sheet=playerSheet(record,initialCharacterSession(record,{id:record.source.id,revision:record.source.revision,sessionId:"lan-fixture"}));
 const {openDirectoryRepository}=await load("src/data/directory-repository.ts");window.directory=useDirectory?await openDirectoryRepository(await navigator.storage.getDirectory(),true):null;window.host=await openLanHostService(directory?{repository:directory}:{diagnosticIndexedDb:true});window.pkg=pkg;const s=await host.create({title:"LAN synthetic",adventure:{id:pkg.adventure.manifest.id,revision:pkg.adventure.manifest.revision,digest:pkg.digest,bytes:pkg.bytes.length},characters:[sheet,{...sheet,name:"Other player"},{...sheet,name:"Third player"}]});await host.uploadPackage(s.id,pkg.bytes);window.sid=s.id;return s.id
 },{fixture,useDirectory});
 const roles=["reader","projection","player","player","player"],members=[];
 const command=(action)=>dm.evaluate(async action=>{const s=(await host.snapshot(sid)).snapshot;return host.command({schemaVersion:1,sessionId:sid,requestId:crypto.randomUUID(),expectedVersion:s.version,action})},action);
 for(let i=0;i<5;i++){
 const offer=await dm.evaluate(async role=>{const {createOnlineLanInvite}=await import(new URL("src/data/lan-signaling.ts",document.baseURI).href);window.invitation=await createOnlineLanInvite(host,sid,role,"http://127.0.0.1:4184");return {token:invitation.token,inviteId:invitation.inviteId}},roles[i]);
 await guests[i].evaluate(async({token,i})=>{const {joinOnlineLanInvitation}=await import(new URL("src/data/lan-signaling.ts",document.baseURI).href);window.guest=await joinOnlineLanInvitation(token,"Guest "+i,"http://127.0.0.1:4184")},{token:offer.token,i});
 const paired=await dm.evaluate(()=>invitation.ready);members.push(paired.memberId);
 expect(await guests[i].evaluate(()=>guest.ready)).toEqual(paired);
 expect((await guests[i].evaluate(()=>guest.service.snapshot(guest.sessionId))).kind).toBe("denied");
 expect((await command({kind:"approve",memberId:paired.memberId})).kind).toBe("applied");
 const path=await dm.evaluate(mid=>host.icePath(mid),paired.memberId);expect(path).not.toBeNull();expect(path.local).not.toBe("relay");expect(path.remote).not.toBe("relay");console.log("LAN ICE",info.project.name,path);
 }
 const owner=await dm.evaluate(async()=>{return (await host.snapshot(sid)).snapshot});
 for(let i=0;i<3;i++)expect((await command({kind:"assign",memberId:members[i+2],characterId:owner.characters[i].id})).kind).toBe("applied");
 expect(await guests[0].evaluate(async()=>{const s=(await guest.service.snapshot(guest.sessionId)).snapshot;return (await guest.service.downloadPackage(s.id,s.adventure)).length})).toBe(owner.adventure.bytes);
 expect(await guests[1].evaluate(async identity=>{try{await guest.service.downloadPackage(guest.sessionId,identity);return false}catch{return true}},owner.adventure)).toBe(true);
 const hp=await guests[2].evaluate(async()=>{const s=(await guest.service.snapshot(guest.sessionId)).snapshot;const cmd={schemaVersion:1,sessionId:s.id,requestId:crypto.randomUUID(),expectedVersion:s.version,action:{kind:"hp",characterId:s.character.id,current:23,temp:0}};window.last=cmd;return [await guest.service.command(cmd),await guest.service.command(cmd),await guest.service.command({...cmd,requestId:crypto.randomUUID()}),await guest.service.command({...cmd,action:{...cmd.action,current:1}})]});
 expect(hp.map(r=>r.kind)).toEqual(["applied","duplicate","conflict","invalid"]);
 expect((await guests[3].evaluate(async()=>{const s=(await guest.service.snapshot(guest.sessionId)).snapshot;return s.character.sheet.hp.current}))).toBe(32);
 expect((await guests[3].evaluate(async cid=>{const s=(await guest.service.snapshot(guest.sessionId)).snapshot;return guest.service.command({schemaVersion:1,sessionId:s.id,requestId:crypto.randomUUID(),expectedVersion:s.version,action:{kind:"hp",characterId:cid,current:1,temp:0}})},owner.characters[0].id)).kind).toBe("denied");
 const projection=await dm.evaluate(async()=>{const {initialMapState,reduceMapState}=await import(new URL("src/domain/map/state.ts",document.baseURI).href),{projectMap}=await import(new URL("src/domain/map/projection.ts",document.baseURI).href);const map=pkg.adventure.maps[0],floor=map.floors[0],scope={id:pkg.adventure.manifest.id,revision:pkg.adventure.manifest.revision,mapId:map.id,sessionId:sid};let state=initialMapState(scope,map);state=reduceMapState(state,map,{kind:"reveal",floorId:floor.id,regionId:floor.regions[0].id});state=reduceMapState(state,map,{kind:"send",floorId:floor.id,camera:{bounds:floor.bounds}});return projectMap(map,reduceMapState(state,map,{kind:"blackout",value:false}))});
 expect(projection.blackout).toBe(false);expect(projection.shapes.length).toBeGreaterThan(0);
 expect((await command({kind:"publish",projection})).kind).toBe("applied");
 const received=await guests[1].evaluate(async()=> (await guest.service.snapshot(guest.sessionId)).snapshot.projection);expect(received.blackout).toBe(false);expect(received.shapes).toEqual(projection.shapes);expect((await guests[3].evaluate(async()=> (await guest.service.snapshot(guest.sessionId)).snapshot)).projection).toBeUndefined();
 const f=await dm.evaluate(async()=>{const {openRemoteSessionTools}=await import(new URL("src/data/remote-session-tools.ts",document.baseURI).href);window.tools=await openRemoteSessionTools(host,{adventure:pkg.adventure,sourceDigest:pkg.digest,sessionId:sid});let state=await tools.get();const r=await tools.apply({schemaVersion:1,requestId:"lan-clock",expectedVersion:state.version,action:{kind:"clock-step",id:"rising-water",delta:1}});state=r.state;const pub=await tools.apply({schemaVersion:1,requestId:"lan-publish",expectedVersion:state.version,action:{kind:"handout-publish",handoutId:"bypass-card",assetIds:["lan-image"]}});return pub.kind});
 expect(f).toBe("applied");
 const disclosure=await guests[2].evaluate(async()=>{const {readRemoteDisclosure}=await import(new URL("src/data/remote-session-tools.ts",document.baseURI).href);const d=await readRemoteDisclosure(guest.service,guest.sessionId,guest.memberId);const b=await guest.service.tools.asset(guest.sessionId,"lan-image",guest.memberId);return {d,bytes:b.length}});
 expect(disclosure.d.handouts[0].assetIds).toEqual(["lan-image"]);expect(disclosure.bytes).toBeGreaterThan(0);
 expect((await command({kind:"revoke",memberId:members[2]})).kind).toBe("applied");
 expect((await guests[2].evaluate(()=>guest.service.snapshot(guest.sessionId))).kind).toBe("denied");
 const denied=await guests[2].evaluate(async()=>{try{await guest.service.tools.asset(guest.sessionId,"lan-image",guest.memberId);return false}catch{return true}});expect(denied).toBe(true);
 const recovered=await dm.evaluate(async()=>{const backup=await host.exportBackup(sid);const toolBackup=await tools.exportBackup();tools.close();await host.shutdown();const {openLanHostService}=await import(new URL("src/data/lan-service.ts",document.baseURI).href);const {openRemoteSessionTools,restoreRemoteSessionTools}=await import(new URL("src/data/remote-session-tools.ts",document.baseURI).href);if(directory){directory.close();const {openDirectoryRepository}=await import(new URL("src/data/directory-repository.ts",document.baseURI).href);window.directory=await openDirectoryRepository(await navigator.storage.getDirectory())}window.host=await openLanHostService(directory?{repository:directory}:{diagnosticIndexedDb:true});const s=(await host.snapshot(sid)).snapshot;const existing=await openRemoteSessionTools(host,{adventure:pkg.adventure,sourceDigest:pkg.digest,sessionId:sid});const f=await existing.get();existing.close();const fresh=await host.restoreBackup(backup,pkg.bytes);const restored=await restoreRemoteSessionTools(host,{adventure:pkg.adventure,sourceDigest:pkg.digest,sessionId:fresh.id},toolBackup);return {hp:s.characters[0].sheet.hp.current,assigned:s.characters.some(c=>c.assignedMemberId!==null),approved:s.members.some(m=>m.status==="approved"),projection:s.projection.blackout,f:f.version,restored:restored.version,fresh:fresh.id!==sid,backupHp:fresh.characters[0].sheet.hp.current}});
 expect(recovered).toEqual({hp:23,assigned:false,approved:false,projection:true,f:2,restored:2,fresh:true,backupHp:23});
 await dm.evaluate(async()=>{await host.shutdown();directory?.close()});
 }finally{for(const c of contexts)await c.close()}
});

// Targeted manual regression: recover an exact lost end receipt from disk, never re-open the session.
test("Local authority exact end receipt survives reopen without permitting another write",async({page},info)=>{
 test.skip(info.project.name!=="chromium","Actual OPFS directory diagnostic");
 await page.goto(info.project.use.baseURL);
 const result=await page.evaluate(async()=>{
  const load=p=>import(new URL(p,document.baseURI).href);
  const {openDirectoryRepository}=await load("src/data/directory-repository.ts"),{openLanHostService}=await load("src/data/lan-service.ts"),{interactionExample}=await load("src/domain/session-tools/example.ts"),{writeZip}=await load("src/domain/adventure/zip.ts"),{validatePackageArchive}=await load("src/domain/adventure/package.ts");
  const handle=await navigator.storage.getDirectory(),pkg=await validatePackageArchive(writeZip(interactionExample()));let repo=await openDirectoryRepository(handle,true),host=await openLanHostService({repository:repo});
  const session=await host.createWithPackage({title:"QA ended receipt",adventure:{id:pkg.adventure.manifest.id,revision:pkg.adventure.manifest.revision,digest:pkg.digest,bytes:pkg.bytes.length},characters:[]},pkg.bytes);
  const cmd={schemaVersion:1,sessionId:session.id,requestId:crypto.randomUUID(),expectedVersion:session.version,action:{kind:"end"}},first=await host.command(cmd);
  await host.shutdown();repo.close();repo=await openDirectoryRepository(handle);host=await openLanHostService({repository:repo});
  try{const exact=await host.command(cmd),altered=await host.command({...cmd,action:{kind:"blackout"}}),fresh=await host.command({...cmd,requestId:crypto.randomUUID(),action:{kind:"blackout"}}),state=(await host.snapshot(session.id)).snapshot;return {first:first.kind,exact:exact.kind,sameVersion:exact.version===first.version,altered:altered.kind,fresh:fresh.kind,status:state.status}}finally{await host.shutdown();repo.close()}
 });expect(result).toEqual({first:"applied",exact:"duplicate",sameVersion:true,altered:"invalid",fresh:"denied",status:"ended"});
});
