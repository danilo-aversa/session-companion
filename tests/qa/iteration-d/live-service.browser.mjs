import {test} from "@playwright/test";import assert from "node:assert/strict";import {randomUUID} from "node:crypto";import {config,owner,noLeak,roleSnapshot,percentile} from "./local-env.mjs";import {profiles,fixture} from "./live-fixtures.mjs";
const cfg=config(),creds=owner();
const invoke=(p,method,...args)=>p.evaluate(async({method,args})=>{
 try{const value=await window.__qaLive[method](...args.map((x,i)=>((method==="uploadPackage"&&i===1)||(method==="restoreBackup"&&i<2))?Uint8Array.from(x):x));return {ok:true,value:value instanceof Uint8Array?Array.from(value):value};}
 catch{return {ok:false};} // Never log auth errors, tokens, secrets, or raw server responses.
},{method,args});
const call=async(p,m,...a)=>{const r=await invoke(p,m,...a);assert.ok(r.ok,"Live service operation failed: "+m);return r.value;};
const denied=async(p,m,...a)=>{const r=await invoke(p,m,...a);assert.ok(!r.ok||r.value===null||r.value?.kind==="denied","Unauthorized operation succeeded: "+m);};
async function setup(browser,base,profile){const context=await browser.newContext({viewport:profile.viewport,serviceWorkers:"block"});const page=await context.newPage();await page.goto(base);await page.evaluate(async cfg=>{const m=await import(new URL("src/data/live-service.ts",document.baseURI).href);window.__qaLive=m.openLiveService(cfg);},cfg);return {context,page,profile};}
const snap=async(p,id,role)=>{const v=await call(p,"snapshot",id);assert.equal(v.kind,"snapshot");return roleSnapshot(v.snapshot,role);};
const envelope=(id,version,action,requestId=randomUUID())=>({schemaVersion:1,sessionId:id,requestId,expectedVersion:version,action});
const command=(p,e)=>call(p,"command",e);
const applied=async(p,id,action)=>{const s=await snap(p,id,"owner"),r=await command(p,envelope(id,s.version,action));assert.equal(r.kind,"applied");return r;};
test("D real service six isolated browser contexts: pairing, scoped reads, CAS, revoke, reconnect and restore",async({browser},info)=>{
 const base=info.project.use.baseURL,devices=[],checks=[],confirm=[],converge=[],reconnect=[];
 let id;const add=x=>checks.push(x);
 try{
  for(const p of profiles)devices.push(await setup(browser,base,p));
  const [dm,reader,projection,a,b,c]=devices.map(x=>x.page),players=[a,b,c];
  const identities=[await call(dm,"signIn",creds.email,creds.password)];
  for(const p of [reader,projection,...players])identities.push(await call(p,"signInGuest"));
  assert.equal(new Set(identities.map(x=>x.uid)).size,6);assert.equal(identities[0].anonymous,false);assert.ok(identities.slice(1).every(x=>x.anonymous));add("six distinct actual authenticated identities");
  const f=fixture(),seed=await dm.evaluate(async f=>{
   const {importCharacterBytes}=await import(new URL("src/domain/character/importer.ts",document.baseURI).href);
   const {initialCharacterSession}=await import(new URL("src/domain/character/session.ts",document.baseURI).href);
   const {playerSheet}=await import(new URL("src/domain/character/player.ts",document.baseURI).href);
   const characters=[];for(const s of f.sources){const r=await importCharacterBytes(new TextEncoder().encode(JSON.stringify(s)));characters.push(playerSheet(r,initialCharacterSession(r,{id:s.id,revision:s.revision,sessionId:"qa-live"})));}
   return {title:"QA six clients",adventure:f.adventure,characters};
  },f);noLeak(seed.characters);
  const created=roleSnapshot(await call(dm,"create",seed),"owner");id=created.id;assert.equal(created.characters.length,3);assert.equal(created.projection.blackout,true);
  await denied(a,"create",seed);await denied(a,"snapshot",id);await denied(a,"downloadPackage",id,f.adventure);
  await call(dm,"uploadPackage",id,f.bytes);
  let s=await snap(dm,id,"owner");if(!s.packageReady)await applied(dm,id,{kind:"package-ready"});
  const members=[];
  for(const [index,p] of [reader,projection,...players].entries()){
   const role=profiles[index+1].capability,invite=await call(dm,"invite",id,role);
   assert.ok(invite.nonce.length>=32);const pair=await call(p,"pair",invite.nonce,role,profiles[index+1].name);
   assert.equal(pair.status,"pending");assert.equal(pair.sessionId,id);members.push(pair.memberId);
   await denied(p,"snapshot",id);await denied(p,"downloadPackage",id,f.adventure);
   await applied(dm,id,{kind:"approve",memberId:pair.memberId});
   assert.equal((await call(p,"pairing",pair.memberId)).status,"approved");
   await denied(p,"pair",invite.nonce,role,"Replay");
  }add("approved least privilege and one-use pairing");
  const ownerState=await snap(dm,id,"owner");
  for(let i=0;i<3;i++)await applied(dm,id,{kind:"assign",memberId:members[i+2],characterId:ownerState.characters.find(x=>x.sheet.name===seed.characters[i].name).id});
  const rs=await snap(reader,id,"reader"),ps=await snap(projection,id,"projection");assert.equal(ps.projection.blackout,true);
  assert.deepEqual(await call(reader,"downloadPackage",id,rs.adventure),f.bytes);
  for(const p of [projection,...players])await denied(p,"downloadPackage",id,f.adventure);
  const playerStates=[];for(let i=0;i<3;i++){const st=await snap(players[i],id,"player");assert.equal(st.character.id,ownerState.characters.find(x=>x.sheet.name===seed.characters[i].name).id);noLeak(st,seed.characters.filter((_,j)=>i!==j).map(x=>x.name));playerStates.push(st);}
  const charId=playerStates[0].character.id,otherId=playerStates[1].character.id;
  for(const p of [reader,projection,b,c]){const r=await command(p,envelope(id,(await snap(dm,id,"owner")).version,{kind:"hp",characterId:charId,current:20,temp:0}));assert.equal(r.kind,"denied");}
  assert.equal((await command(a,envelope(id,(await snap(dm,id,"owner")).version,{kind:"assign",memberId:members[2],characterId:otherId}))).kind,"denied");
  add("scope / IDOR / role mutation denial");
  let v=(await snap(dm,id,"owner")).version;
  const e=envelope(id,v,{kind:"hp",characterId:charId,current:20,temp:3});
  const ownerRace=envelope(id,v,{kind:"hp",characterId:charId,current:21,temp:2});
  const race=await Promise.all([command(a,e),command(dm,ownerRace)]);
  assert.equal(race.filter(x=>x.kind==="applied").length,1);assert.equal(race.filter(x=>x.kind==="conflict").length,1);
  const winningActor=race[0].kind==="applied"?a:dm;
  const winning=race[0].kind==="applied"?e:ownerRace;
  assert.equal((await command(winningActor,winning)).kind,"duplicate");assert.notEqual((await command(winningActor,{...winning,action:{...winning.action,current:19}})).kind,"applied");
  const bad=await command(a,envelope(id,(await snap(dm,id,"owner")).version,{kind:"hp",characterId:charId,current:999999,temp:0}));assert.equal(bad.kind,"invalid");
  add("atomic CAS conflict and invalid HP");
  // 50 real server commits. Respect server rate limits through normal connection pacing.
  for(let i=0;i<50;i++){
   const current=await snap(a,id,"player"),hp=i%2?20:19,t=performance.now();
   const r=await command(a,envelope(id,current.version,{kind:"hp",characterId:charId,current:hp,temp:0}));
   assert.equal(r.kind,"applied");confirm.push(performance.now()-t);
   const after=await snap(dm,id,"owner");assert.equal(after.characters.find(x=>x.id===charId).sheet.hp.current,hp);converge.push(performance.now()-t);
   await new Promise(resolve=>setTimeout(resolve,250));
  }
  assert.ok(percentile(confirm,.95)<=300,"Local confirmation budget");assert.ok(percentile(converge,.95)<=1000,"Local fetch convergence budget");
  // Reconnect through actual service after browser reload, never replay stale commands.
  for(let i=0;i<5;i++){const block=route=>route.abort("internetdisconnected");await a.route(cfg.url+"/**",block);await denied(a,"snapshot",id);await a.unroute(cfg.url+"/**",block);const t=performance.now();await a.reload();await a.evaluate(async cfg=>{const m=await import(new URL("src/data/live-service.ts",document.baseURI).href);window.__qaLive=m.openLiveService(cfg);},cfg);assert.equal((await call(a,"identity")).uid,identities[3].uid);await snap(a,id,"player");reconnect.push(performance.now()-t);}
  assert.ok(percentile(reconnect,.5)<=3000,"Local reconnect budget");add("retained identity reconnect x5");
  // A real old connection must never be able to submit under a newly signed-in identity.
  const cBefore=await snap(c,id,"player"),oldC=identities[5].uid;
  await c.evaluate(async id=>{
   const {createLiveConnection}=await import(new URL("src/data/live-connection.ts",document.baseURI).href);
   window.__qaConnection=createLiveConnection(window.__qaLive,id);window.__qaConnection.start();
  },id);
  await c.waitForFunction(()=>window.__qaConnection.getState().status==="confirmed");
  await call(c,"signOut");const fresh=await call(c,"signInGuest");
  assert.notEqual(fresh.uid,oldC);assert.equal(fresh.anonymous,true);
  const oldBound=await invoke(c,"snapshot",id,null,oldC);
  assert.ok(oldBound.ok&&oldBound.value.kind==="denied","Old identity binding not rejected");
  const oldAttempt=await c.evaluate(async characterId=>{
   try{return (await window.__qaConnection.send({kind:"hp",characterId,current:1,temp:0})).kind;}catch{return "rejected";}finally{window.__qaConnection.close();}
  },cBefore.character.id);
  assert.ok(["rejected","denied"].includes(oldAttempt),"Old connection submitted after identity change");
  assert.deepEqual((await snap(dm,id,"owner")).characters.find(x=>x.id===cBefore.character.id).sheet.hp,cBefore.character.sheet.hp);
  assert.equal((await call(c,"snapshot",id)).kind,"denied");
  await applied(dm,id,{kind:"revoke",memberId:members[4]});
  const freshInvite=await call(dm,"invite",id,"player"),freshPair=await call(c,"pair",freshInvite.nonce,"player","Replacement Player C");
  assert.equal(freshPair.status,"pending");assert.equal((await call(c,"snapshot",id)).kind,"denied");
  await applied(dm,id,{kind:"approve",memberId:freshPair.memberId});await applied(dm,id,{kind:"assign",memberId:freshPair.memberId,characterId:cBefore.character.id});
  assert.equal((await snap(c,id,"player")).character.id,cBefore.character.id);
  add("real identity replacement denies old connection; new pairing and reassignment required");
  await applied(dm,id,{kind:"revoke",memberId:members[2]});await denied(a,"snapshot",id);await denied(a,"command",envelope(id,(await snap(dm,id,"owner")).version,{kind:"hp",characterId:charId,current:1,temp:0}));
  await applied(dm,id,{kind:"revoke",memberId:members[1]});await denied(projection,"snapshot",id);
  const backup=await call(dm,"exportBackup",id);noLeak(Buffer.from(backup).toString("utf8"));
  await applied(dm,id,{kind:"end"});await denied(reader,"snapshot",id);
  const restored=roleSnapshot(await call(dm,"restoreBackup",backup,f.bytes),"owner");assert.notEqual(restored.id,id);assert.equal(restored.members.length,0);assert.ok(restored.characters.every(x=>x.assignedMemberId===null));assert.equal(restored.projection.blackout,true);await denied(b,"snapshot",restored.id);add("revoke/end/restore fresh identity");
  await applied(dm,restored.id,{kind:"end"});
 }finally{await info.attach("safe-live-metrics.json",{body:JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,browser:info.project.name,checks,confirm,converge,reconnect,method:"real service calls from six isolated browser contexts; convergence direct authorized fetch, UI transport measured separately"},null,2),contentType:"application/json"});for(const d of devices)await d.context.close();}
});
