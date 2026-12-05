// Independent G.1 native transport + authority exercise. Actual browser APIs,
 // real rendezvous and real durable repository; no fabricated receipts.
import {test,expect} from "@playwright/test";
import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {towerBytes,privateMarkers} from "./multifloor-fixture.mjs";
import {nativeCharacter} from "../iteration-c/character-fixtures.mjs";
import {secret as journalSecret,publicHandout} from "./playable-fixture.mjs";
const roles=["reader","projection","player","player","player"];
const actors=["QA host scholar","QA host guard","QA host scout"];
const origin="http://127.0.0.1:4189",signal="http://127.0.0.1:4190";
const p95=a=>[...a].sort((a,b)=>a-b)[Math.ceil(a.length*.95)-1];
const characterPrivate=["QA_C_DM_ONLY_906","QA_C_PRIVATE_SOURCE_901","QA_C_UNSUPPORTED_905","QA_C_PRIVATE_NOTE_902"];
const noLeak=(value,markers=[...privateMarkers,...characterPrivate])=>{const s=JSON.stringify(value);for(const m of markers)assert.ok(!s.includes(m),"Unauthorized synthetic private marker");};
test("G1 browser-host actual automatic rendezvous, tower, role privacy, durable receipt, recovery",async({browser},info)=>{
 test.setTimeout(240000);const devices=[],traffic=[],violations=[],paths=[],checks=[],confirm=[],converge=[];
 const script=fileURLToPath(new URL("../../../scripts/lan-signal-server.mjs",import.meta.url));
 const server=spawn(process.execPath,[script],{cwd:fileURLToPath(new URL("../../..",import.meta.url)),env:{...process.env,SC_SIGNAL_PORT:"4190",SC_SIGNAL_ALLOWED_ORIGIN:origin},stdio:["ignore","ignore","pipe"]});
 let startupError="",exit=null;
 server.on("error",e=>{startupError=e.code??e.name});server.on("exit",(code,signal)=>{exit={code,signal}});
 server.stderr.on("data",b=>{if(startupError.length<2048)startupError+=String(b).slice(0,2048-startupError.length)});
 const useDirectory=info.project.name==="chromium"; // OPFS diagnostic only; selected OS folder separate.
 try{
  await expect.poll(async()=>{if(exit) return "server-exited";try{return (await fetch(signal+"/health")).ok?"ready":"http-error"}catch{return "unreachable"}},{timeout:10000}).toBe("ready");
  for(let i=0;i<6;i++){
   const context=await browser.newContext({viewport:i===0?{width:1440,height:900}:i===1?{width:820,height:1180}:{width:390,height:844}}),page=await context.newPage();devices.push({context,page});
   context.on("request",r=>{
    const u=new URL(r.url());if(u.origin===origin)return;if(u.origin!==signal){if(/^https?:$/.test(u.protocol))violations.push("unexpected origin");return;}
    const method=r.method(),kind=u.pathname==="/rooms"?"rooms":/^\/rooms\/[a-f0-9]{32}(?:\/(offer|answer))?$/.test(u.pathname)?"room":"unknown";
    traffic.push({role:i===0?"host":roles[i-1],method,kind,bytes:r.postDataBuffer()?.length??0});
    if(kind==="unknown"||u.search||u.hash)violations.push("unexpected signaling path");const raw=r.postData();if(!raw)return;
    try{const b=JSON.parse(raw),keys=Object.keys(b).sort().join(",");if(method==="POST"&&(keys!=="expires,guestHash,offer,room"||!/^[A-Za-z0-9_-]+$/.test(b.offer)))violations.push("unexpected room payload");if(method==="PUT"&&(keys!=="answer"||!/^[A-Za-z0-9_-]+$/.test(b.answer)))violations.push("unexpected answer payload");noLeak(b,[...privateMarkers,...characterPrivate,...actors,publicHandout]);}catch{violations.push("uninspectable or private signaling body");}
   });
   await page.goto(origin+"/session-companion/");await expect(page.locator("main")).toBeAttached();
  }
  const [dm,...guests]=devices.map(d=>d.page);const seeds=actors.map((name,i)=>({...nativeCharacter(i===0?"caster":"martial"),id:"qa-lan-actor-"+i,name}));
  const pkg=Array.from(towerBytes());
  const setup=await dm.evaluate(async({pkg,seeds,useDirectory})=>{
   const load=p=>import(new URL(p,document.baseURI).href);const {openLanHostService}=await load("src/data/lan-service.ts");
   const denied=await openLanHostService().then(h=>{void h.shutdown();return false},()=>true);
   const {openDirectoryRepository}=await load("src/data/directory-repository.ts"),{validatePackageArchive}=await load("src/domain/adventure/package.ts"),{importCharacterBytes}=await load("src/domain/character/importer.ts"),{initialCharacterSession}=await load("src/domain/character/session.ts"),{playerSheet}=await load("src/domain/character/player.ts");
   const {projectMap}=await load("src/domain/map/projection.ts"),{initialMapState,reduceMapState}=await load("src/domain/map/state.ts");
   window.pkg=await validatePackageArchive(new Uint8Array(pkg));window.repo=useDirectory?await openDirectoryRepository(await navigator.storage.getDirectory(),true):null;
   window.host=await openLanHostService(repo?{repository:repo}:{diagnosticIndexedDb:true});
   const exclusive=await openLanHostService(repo?{repository:repo}:{diagnosticIndexedDb:true}).then(h=>{void h.shutdown();return false},()=>true);
   const sheets=await Promise.all(seeds.map(async a=>{const r=await importCharacterBytes(new TextEncoder().encode(JSON.stringify(a)));return playerSheet(r,initialCharacterSession(r,{id:r.source.id,revision:r.source.revision,sessionId:"qa-lan-seed"}));}));
   const a=window.pkg.adventure,m=a.maps[0],k={id:a.manifest.id,revision:a.manifest.revision,mapId:m.id,sessionId:"qa-lan-map"};
   let map=initialMapState(k,m);for(const action of [{kind:"reveal",floorId:"ground",regionId:"pump"},{kind:"reveal",floorId:"loft",regionId:"signal-room"},{kind:"send",floorId:"loft",camera:null},{kind:"blackout",value:false}])map=reduceMapState(map,m,action);
   window.publicMap=projectMap(m,map);const seed={title:"QA actual tower host",adventure:{id:a.manifest.id,revision:a.manifest.revision,digest:window.pkg.digest,bytes:window.pkg.bytes.length},characters:sheets};
   window.session=await host.createWithPackage(seed,window.pkg.bytes);window.sid=session.id;
   return {denied,exclusive,projection:window.publicMap,identity:seed.adventure};
  },{pkg,seeds,useDirectory});
  assert.equal(setup.denied,true,"Host without repository must not silently fall back");assert.equal(setup.exclusive,true,"Second host cannot acquire authority");
  assert.equal(setup.projection.blackout,false);assert.ok(setup.projection.shapes.some(s=>s.kind==="room"&&s.shape.holes.length===1));noLeak(setup.projection);
  const own=()=>dm.evaluate(async()=>{const r=await host.snapshot(sid);if(r.kind!=="snapshot")throw Error("Owner snapshot unavailable");return r.snapshot;});
  const ownerCommand=action=>dm.evaluate(async action=>{const s=(await host.snapshot(sid)).snapshot;return host.command({schemaVersion:1,sessionId:sid,requestId:crypto.randomUUID(),expectedVersion:s.version,action})},action);
  const members=[];
  for(let i=0;i<guests.length;i++){
   const token=await dm.evaluate(async({role,signal})=>{const {createOnlineLanInvite}=await import(new URL("src/data/lan-signaling.ts",document.baseURI).href);window.invite=await createOnlineLanInvite(host,sid,role,signal);return invite.token;},{role:roles[i],signal});
   assert.ok(/^[a-f0-9]{64}$/.test(token),"Opaque invitation expected");
   const member=await guests[i].evaluate(async({token,name,signal})=>{const {joinOnlineLanInvitation}=await import(new URL("src/data/lan-signaling.ts",document.baseURI).href);window.guest=await joinOnlineLanInvitation(token,name,signal);return guest.ready;},{token,name:"QA "+roles[i]+" "+i,signal});
   const pending=await dm.evaluate(()=>invite.ready);assert.ok(member.memberId===pending.memberId&&member.status==="pending");members.push(member.memberId);
   assert.equal((await guests[i].evaluate(()=>guest.service.snapshot(guest.sessionId))).kind,"denied");
   const premature=await guests[i].evaluate(async()=>{try{await guest.service.downloadPackage(guest.sessionId,{id:"qa",revision:"r1",digest:"0".repeat(64),bytes:1});return false}catch{return true}});assert.equal(premature,true);
   assert.equal((await ownerCommand({kind:"approve",memberId:member.memberId})).kind,"applied");
   let ice;await expect.poll(async()=>{ice=await dm.evaluate(mid=>host.icePath(mid),member.memberId);return !!ice;},{timeout:20000}).toBe(true);assert.ok(["host","prflx"].includes(ice.local)&&["host","prflx"].includes(ice.remote));paths.push(ice);
   // Real replay of already claimed room; no second approved identity.
   const reused=await guests[i].evaluate(async({token,signal})=>{const {joinOnlineLanInvitation}=await import(new URL("src/data/lan-signaling.ts",document.baseURI).href);try{const second=await joinOnlineLanInvitation(token,"QA duplicate",signal);second.close();return false}catch{return true}},{token,signal});
   assert.equal(reused,true,"Claimed invitation cannot be reused");
  }
  const initial=await own();for(let i=0;i<3;i++)assert.equal((await ownerCommand({kind:"assign",memberId:members[i+2],characterId:initial.characters[i].id})).kind,"applied");
  const guestSnapshot=p=>p.evaluate(async()=>{const r=await guest.service.snapshot(guest.sessionId);if(r.kind!=="snapshot")throw Error("Approved snapshot required");return r.snapshot;});
  const reader=await guestSnapshot(guests[0]);assert.equal(reader.capability,"reader");assert.ok(!Object.hasOwn(reader,"characters")&&!Object.hasOwn(reader,"members"));
  const packageExact=await guests[0].evaluate(async identity=>{const bytes=await guest.service.downloadPackage(guest.sessionId,identity);const {digestBytes}=await import(new URL("src/domain/adventure/zip.ts",document.baseURI).href);return {digest:await digestBytes(bytes),length:bytes.length} },setup.identity);
  assert.deepEqual(packageExact,{digest:setup.identity.digest,length:setup.identity.bytes});
  for(let i=1;i<guests.length;i++){const denied=await guests[i].evaluate(async identity=>{try{await guest.service.downloadPackage(guest.sessionId,identity);return false}catch{return true}},setup.identity);assert.equal(denied,true);const s=await guestSnapshot(guests[i]);noLeak(s,i===1?[...privateMarkers,...characterPrivate,...actors]:[...privateMarkers,...characterPrivate,...actors.filter((_,j)=>j!==i-2)]);}
  assert.equal((await ownerCommand({kind:"publish",projection:setup.projection})).kind,"applied");
  const projection=await guestSnapshot(guests[1]);assert.equal(projection.capability,"projection");assert.equal(projection.projection.blackout,false);assert.ok(projection.projection.shapes.some(s=>s.kind==="room"&&s.shape.holes.length===1));noLeak(projection,[...privateMarkers,...characterPrivate,...actors]);
  checks.push("real five approved DataChannels, claimed invitation replay denied, exact Reader package, nonblackout loft projection, isolated role DTOs");
  const a=guests[2],b=guests[3];const hpBefore=(await guestSnapshot(a)).character.sheet.hp.current;
  const hp=await a.evaluate(async hpBefore=>{const s=(await guest.service.snapshot(guest.sessionId)).snapshot;window.lastCommand={schemaVersion:1,sessionId:s.id,requestId:crypto.randomUUID(),expectedVersion:s.version,action:{kind:"hp",characterId:s.character.id,current:hpBefore-1,temp:s.character.sheet.hp.temp}};const first=await guest.service.command(lastCommand);const duplicate=await guest.service.command(lastCommand);const changed=await guest.service.command({...lastCommand,action:{...lastCommand.action,current:0}});const stale=await guest.service.command({...lastCommand,requestId:crypto.randomUUID()});return [first.kind,duplicate.kind,changed.kind,stale.kind];},hpBefore);
  assert.deepEqual(hp,["applied","duplicate","invalid","conflict"]);
  const cross=await b.evaluate(async id=>{const s=(await guest.service.snapshot(guest.sessionId)).snapshot;return guest.service.command({schemaVersion:1,sessionId:s.id,requestId:crypto.randomUUID(),expectedVersion:s.version,action:{kind:"hp",characterId:id,current:0,temp:0}})},initial.characters[0].id);assert.equal(cross.kind,"denied");
  if(useDirectory){const disk=await dm.evaluate(async()=>{const snapshot=await repo.read("live-authority");const rows=JSON.parse(new TextDecoder().decode(snapshot.bytes));const r=rows.find(x=>x.id===sid);return {generation:snapshot.generation,version:r.snapshot.version,hp:r.snapshot.characters[0].sheet.hp.current,receipts:r.receipts.length};});assert.ok(disk.generation>0&&disk.receipts>0);assert.equal(disk.hp,hpBefore-1);assert.equal(disk.version,(await own()).version);}
  // Actual remote guest mutation to durable host receipt and passive readback. API
  // timings are kept separate from the unchanged UI paint/convergence gate.
  for(let i=0;i<50;i++){
   const target=i%2?hpBefore-1:hpBefore;
   const t=performance.now();const result=await a.evaluate(async target=>{const s=(await guest.service.snapshot(guest.sessionId)).snapshot;return guest.service.command({schemaVersion:1,sessionId:s.id,requestId:crypto.randomUUID(),expectedVersion:s.version,action:{kind:"hp",characterId:s.character.id,current:target,temp:s.character.sheet.hp.temp}})},target);
   assert.equal(result.kind,"applied");confirm.push(performance.now()-t);
   assert.equal((await own()).characters[0].sheet.hp.current,target);converge.push(performance.now()-t);
  }
  checks.push("real D CAS/exact duplicate/altered replay/cross-character denial; 50 actual guest writes confirmed");
  const toolResult=await dm.evaluate(async marker=>{
   const {openRemoteSessionTools}=await import(new URL("src/data/remote-session-tools.ts",document.baseURI).href);window.tools=await openRemoteSessionTools(host,{adventure:window.pkg.adventure,sourceDigest:window.pkg.digest,sessionId:sid});
   const run=async(action,id=crypto.randomUUID())=>{const s=await tools.get();return tools.apply({schemaVersion:1,requestId:id,expectedVersion:s.version,action})};
   const failed=await run({kind:"trigger",actionId:"signal",override:false});if(failed.kind!=="condition-failed")throw Error("Expected condition denial");
   for(const actionId of ["prime","prime","unlock","bypass","restore","signal"])if((await run({kind:"trigger",actionId,override:false})).kind!=="applied")throw Error("Tool command not applied");
   await run({kind:"journal-add",id:"log",entryId:"qa-private",text:marker,context:{kind:"section",position:{chapterId:"repair",sectionId:"loft"}}});const before=await tools.get();const cmd={schemaVersion:1,requestId:"qa-lan-clock",expectedVersion:before.version,action:{kind:"clock-step",id:"tide",delta:1}};const first=await tools.apply(cmd),duplicate=await tools.apply(cmd);
   return {signal:before.values["signal-sent"],kind:first.kind,duplicate:duplicate.kind};
  },journalSecret);assert.deepEqual(toolResult,{signal:true,kind:"applied",duplicate:"duplicate"});
  const disclose=p=>p.evaluate(async()=>{const {readRemoteDisclosure}=await import(new URL("src/data/remote-session-tools.ts",document.baseURI).href);return readRemoteDisclosure(guest.service,guest.sessionId,guest.memberId)});
  for(const g of guests)assert.deepEqual(await disclose(g),{handouts:[],clocks:[]});
  const asset=p=>p.evaluate(async()=>{try{const bytes=await guest.service.tools.asset(guest.sessionId,"notice-image",guest.memberId);return {ok:true,length:bytes.length}}catch{return {ok:false,length:0}}});
  assert.equal((await asset(a)).ok,false);
  await dm.evaluate(async()=>{const s=await tools.get();const r=await tools.apply({schemaVersion:1,requestId:crypto.randomUUID(),expectedVersion:s.version,action:{kind:"handout-publish",handoutId:"evacuation",assetIds:["notice-image"]}});if(r.kind!=="applied")throw Error("Handout not published");});
  for(const g of guests){const d=await disclose(g);assert.equal(d.handouts[0].text,publicHandout);assert.deepEqual(d.handouts[0].assetIds,["notice-image"]);noLeak(d);}
  assert.ok((await asset(a)).length>0);assert.equal(await a.evaluate(async()=>{try{await guest.service.tools.asset(guest.sessionId,"gauge",guest.memberId);return false}catch{return true}}),true);
  assert.equal((await ownerCommand({kind:"revoke",memberId:members[2]})).kind,"applied");assert.equal((await a.evaluate(()=>guest.service.snapshot(guest.sessionId))).kind,"denied");assert.equal((await asset(a)).ok,false);
  await guests[1].evaluate(async()=>{const {createLiveConnection}=await import(new URL("src/data/live-connection.ts",document.baseURI).href);window.connection=createLiveConnection(guest.service,guest.sessionId);connection.start();});await expect.poll(()=>guests[1].evaluate(()=>connection.getState().status),{timeout:10000}).toBe("confirmed");
  const recovered=await dm.evaluate(async()=>{const backup=await host.exportBackup(sid),toolBackup=await tools.exportBackup();tools.close();await host.shutdown();const {openLanHostService}=await import(new URL("src/data/lan-service.ts",document.baseURI).href),{openRemoteSessionTools,restoreRemoteSessionTools}=await import(new URL("src/data/remote-session-tools.ts",document.baseURI).href);if(repo){repo.close();const {openDirectoryRepository}=await import(new URL("src/data/directory-repository.ts",document.baseURI).href);window.repo=await openDirectoryRepository(await navigator.storage.getDirectory());}window.host=await openLanHostService(repo?{repository:repo}:{diagnosticIndexedDb:true});const snap=(await host.snapshot(sid)).snapshot;const t=await openRemoteSessionTools(host,{adventure:window.pkg.adventure,sourceDigest:window.pkg.digest,sessionId:sid}),state=await t.get();t.close();const fresh=await host.restoreBackup(backup,window.pkg.bytes),restored=await restoreRemoteSessionTools(host,{adventure:window.pkg.adventure,sourceDigest:window.pkg.digest,sessionId:fresh.id},toolBackup);return {hp:snap.characters[0].sheet.hp.current,oldApproved:snap.members.some(m=>m.status==="approved"),projection:snap.projection.blackout,fresh:fresh.id!==sid,newMembers:fresh.members.length,signal:state.values["signal-sent"],restoredSignal:restored.values["signal-sent"],journal:restored.tools.find(x=>x.id==="log").entries.length};});
  assert.deepEqual(recovered,{hp:hpBefore-1,oldApproved:false,projection:true,fresh:true,newMembers:0,signal:true,restoredSignal:true,journal:1});
  assert.equal(await b.evaluate(async()=>{try{const r=await guest.service.snapshot(guest.sessionId);return r.kind==="denied"}catch{return true}}),true);
  await expect.poll(()=>guests[1].evaluate(()=>{const s=connection.getState();return (s.status==="stale"||s.status==="denied")&&s.snapshot===null;}),{timeout:10000}).toBe(true);
  assert.deepEqual(violations,[]);checks.push("explicit text+asset disclosure, revocation, actual restart, fresh backup restore, journal and F state preserved");
 }finally{
  const dir=join("test-results","qa-host-safe",info.project.name);await mkdir(dir,{recursive:true});await writeFile(join(dir,"authority.json"),JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,browser:info.project.name,repository:useDirectory?"OPFS diagnostic":"explicit IDB diagnostic",startup:{exit,error:startupError},checks,paths,traffic,violations,confirm,converge,confirmP95:confirm.length?p95(confirm):null,convergeP95:converge.length?p95(converge):null,scope:"actual browser-host API transport; no mounted QR UI or physical device/picker claim"},null,2));
  await Promise.allSettled(devices.map(d=>d.context.close()));server.kill();
 }
});
