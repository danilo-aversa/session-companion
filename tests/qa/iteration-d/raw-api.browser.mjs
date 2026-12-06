import {test} from "@playwright/test";import assert from "node:assert/strict";import {randomUUID} from "node:crypto";import {authenticate,http,rpc,success,reject,assertNoAuthMaterial} from "./raw-http.mjs";import {noLeak,roleSnapshot} from "./local-env.mjs";import {fixture,black} from "./live-fixtures.mjs";import {expireInvite,expireSession,sql} from "./local-db.mjs";
const command=(actor,id,v,action,requestId=randomUUID())=>rpc(actor,"sc_command",{p_command:{schemaVersion:1,sessionId:id,requestId,expectedVersion:v,action}});
const snapshot=(actor,id,since=null)=>rpc(actor,"sc_snapshot",{p_session:id,p_since:since});
const get=async(actor,id,role)=>{const x=success(await snapshot(actor,id),"snapshot");assert.equal(x.kind,"snapshot");assertNoAuthMaterial(x);return roleSnapshot(x.snapshot,role);};
const apply=async(dm,id,action)=>{const v=(await get(dm,id,"owner")).version;const x=success(await command(dm,id,v,action),"owner command");assert.equal(x.kind,"applied");return x;};
const invite=async(dm,id,role)=>success(await rpc(dm,"sc_invite",{p_session:id,p_capability:role}),"invite");
const pair=(guest,secret,role,name)=>rpc(guest,"sc_pair",{p_secret:secret,p_capability:role,p_name:name});
const objectPath=id=>"/storage/v1/object/sc-adventures/"+id+"/adventure.scadventure";
const download=(actor,id)=>http("/storage/v1/object/authenticated/sc-adventures/"+id+"/adventure.scadventure",{token:actor?.token});
test("D real raw HTTP Auth/RPC/Storage negative authorization matrix",async({page},info)=>{
 const checks=[];let session,second;const f=fixture();
 // Production C DTOs, derived from independent source fixtures rather than copied service fixtures.
 await page.goto("./");const sheets=await page.evaluate(async sources=>{
 const {importCharacterBytes}=await import(new URL("src/domain/character/importer.ts",document.baseURI).href);const {initialCharacterSession}=await import(new URL("src/domain/character/session.ts",document.baseURI).href);const {playerSheet}=await import(new URL("src/domain/character/player.ts",document.baseURI).href);
 const out=[];for(const s of sources){const r=await importCharacterBytes(new TextEncoder().encode(JSON.stringify(s)));out.push(playerSheet(r,initialCharacterSession(r,{id:s.id,revision:s.revision,sessionId:"qa-raw"})));}return out;
 },f.sources);noLeak(sheets);
 const dm=await authenticate(true),reader=await authenticate(),projection=await authenticate(),a=await authenticate(),b=await authenticate(),outsider=await authenticate();
 assert.equal(new Set([dm,reader,projection,a,b,outsider].map(x=>x.uid)).size,6);
 const seed={title:"QA raw authority",adventure:f.adventure,characters:sheets};
 try{
  const c=success(await rpc(dm,"sc_create",{p_seed:seed}),"create");assert.equal(c.kind,"snapshot");session=c.snapshot.id;
  const c2=success(await rpc(dm,"sc_create",{p_seed:{...seed,title:"QA_D_OTHER_SESSION_02"}}),"second session");second=c2.snapshot.id;
  for(const actor of [undefined,reader,projection,a,b,outsider]){
   reject(await snapshot(actor,session),"unapproved snapshot");reject(await rpc(actor,"sc_create",{p_seed:seed}),"nonowner create");
   reject(await download(actor,session),"unapproved storage read");
  }
  for(const actor of [undefined,dm,reader,outsider])for(const table of ["sessions","members","characters","invites","receipts","rate"]){
   reject(await http("/rest/v1/"+table+"?select=*",{token:actor?.token,headers:{"accept-profile":"sc_private"}}),"private schema direct read");
   reject(await http("/rest/v1/"+table,{token:actor?.token,method:"POST",headers:{"content-profile":"sc_private"},json:{}}),"private schema direct write");
  }
  // Real user-editable metadata must not confer capability.
  const forged=await http("/auth/v1/user",{token:outsider.token,method:"PUT",json:{data:{role:"owner",capability:"owner",session_id:session}}});
  assert.ok(forged.ok,"user metadata update failed");
  reject(await snapshot(outsider,session),"forged metadata");
  checks.push("anon / pending / unrelated / direct private RLS / metadata");
  const ip=await invite(dm,session,"reader");
  reject(await pair(outsider,ip.nonce,"projection","Wrong capability"),"capability mismatch");
  const race=await Promise.all([pair(reader,ip.nonce,"reader","Reader"),pair(outsider,ip.nonce,"reader","Racer")]);
  assert.equal(race.filter(x=>x.ok&&x.value?.status==="pending").length,1,"one pending invite claimant");
  const winner=race[0].value?.status==="pending"?reader:outsider,loser=winner===reader?outsider:reader;
  const pending=race.find(x=>x.value?.status==="pending").value;reject(await snapshot(winner,session),"pending reader snapshot");
  reject(await rpc(loser,"sc_pairing",{p_member:pending.memberId}),"IDOR pairing status");
  await apply(dm,session,{kind:"approve",memberId:pending.memberId});reject(await pair(loser,ip.nonce,"reader","Replay"),"consumed nonce replay");
  const members=[];for(const [actor,role] of [[projection,"projection"],[a,"player"],[b,"player"]]){
   const i=await invite(dm,session,role),p=success(await pair(actor,i.code,role,"QA "+role),"short code pair");assert.equal(p.status,"pending");await apply(dm,session,{kind:"approve",memberId:p.memberId});members.push(p.memberId);
  }
  const ownerState=await get(dm,session,"owner");const [ca,cb]=ownerState.characters;
  await apply(dm,session,{kind:"assign",memberId:members[1],characterId:ca.id});
  const collision=await command(dm,session,(await get(dm,session,"owner")).version,{kind:"assign",memberId:members[2],characterId:ca.id});
  assert.notEqual(collision.value?.kind,"applied","occupied character silently reassigned");
  await apply(dm,session,{kind:"assign",memberId:members[2],characterId:cb.id});
  for(const [actor,role] of [[winner,"reader"],[projection,"projection"],[a,"player"],[b,"player"]]){
   await get(actor,session,role);reject(await snapshot(actor,second),"cross-session IDOR");reject(await download(actor,second),"cross-session object IDOR");
  }
  checks.push("invite race/replay, assignment collision, cross-session IDOR");
  // Only authenticated owner upload. Client-side checks are bypassed deliberately.
  const raw=Uint8Array.from(f.bytes);
  for(const actor of [undefined,winner,projection,a,b,loser])reject(await http(objectPath(session),{token:actor?.token,method:"POST",body:raw,headers:{"content-type":"application/octet-stream"}}),"guest upload");
  const up=await http(objectPath(session),{token:dm.token,method:"POST",body:raw,headers:{"content-type":"application/octet-stream"}});
  assert.ok(up.ok,"owner actual storage upload");
  reject(await download(winner,session),"reader before ready");
  await apply(dm,session,{kind:"package-ready"});
  const bytes=await download(winner,session);assert.ok(bytes.ok);assert.deepEqual(bytes.bytes,raw);
  for(const actor of [undefined,projection,a,b,loser])reject(await download(actor,session),"private package role");
  reject(await http("/storage/v1/object/sign/sc-adventures/"+session+"/adventure.scadventure",{token:winner.token,method:"POST",json:{expiresIn:60}}),"unscoped signed URL");
  reject(await http("/storage/v1/object/list/sc-adventures",{token:a.token,method:"POST",json:{prefix:""}}),"storage list");
  reject(await http(objectPath(session),{token:dm.token,method:"POST",body:raw,headers:{"content-type":"application/octet-stream","x-upsert":"true"}}),"ready package overwrite");
  checks.push("private storage and exact reader bytes");
  for(const actor of [winner,projection,b,loser,undefined])reject(await command(actor,session,(await get(dm,session,"owner")).version,{kind:"hp",characterId:ca.id,current:17,temp:0}),"cross-role/character mutation");
  const v=(await get(dm,session,"owner")).version,requestId=randomUUID();
  const result=success(await command(a,session,v,{kind:"hp",characterId:ca.id,current:17,temp:0},requestId),"player write");assert.equal(result.kind,"applied");
  const dup=success(await command(a,session,v,{kind:"hp",characterId:ca.id,current:17,temp:0},requestId),"same request retry");assert.equal(dup.kind,"duplicate");
  reject(await command(a,session,v,{kind:"hp",characterId:ca.id,current:18,temp:0},requestId),"request id changed payload");
  const after=(await get(dm,session,"owner"));assert.equal(after.characters.find(x=>x.id===ca.id).sheet.hp.current,17);
  reject(await command(a,session,after.version,{kind:"hp",characterId:ca.id,current:-1,temp:0}),"negative HP");
  reject(await command(a,session,after.version,{kind:"hp",characterId:ca.id,current:1,temp:0,max:9999}),"unknown command field");
  reject(await command(dm,session,after.version,{kind:"publish",projection:{...black,privateSource:"QA_D_PRIVATE_ADVENTURE_01"}}),"extra projection data");
  reject(await command(dm,session,after.version,{kind:"publish",projection:{...black,blackout:false,bounds:{x:0,y:0,width:10,height:10},shapes:[{kind:"room",layer:"architecture",material:null,shape:{closed:true,outer:[{x:0,y:0},{x:10,y:0},{x:10,y:10},{x:0,y:10}],holes:[],bounds:{x:0,y:0,width:10,height:10}}}]}}),"null material must reject");
  await apply(dm,session,{kind:"revoke",memberId:members[1]});reject(await snapshot(a,session),"revoked JWT");reject(await command(a,session,(await get(dm,session,"owner")).version,{kind:"hp",characterId:ca.id,current:1,temp:0}),"revoked writer");
  await apply(dm,session,{kind:"revoke",memberId:pending.memberId});reject(await download(winner,session),"revoked reader storage");
  checks.push("idempotency, invalid payloads, projection structural rejection, immediate revoke");
  // Move only test-created timestamps; all assertions use unmodified actual Auth/RPC.
  const exp=await invite(dm,session,"player");expireInvite(exp.id);
  const expActor=await authenticate();
  reject(await pair(expActor,exp.nonce,"player","Expired invitation"),"expired invite");
  const pendingInvite=await invite(dm,session,"player"),pendingExpired=success(await pair(expActor,pendingInvite.nonce,"player","Expiry pending"),"pending before expiry");
  assert.equal(pendingExpired.status,"pending");expireInvite(pendingInvite.id);
  assert.equal(success(await rpc(expActor,"sc_pairing",{p_member:pendingExpired.memberId}),"expired pair status").status,"expired");
  reject(await command(dm,session,(await get(dm,session,"owner")).version,{kind:"approve",memberId:pendingExpired.memberId}),"approve expired request");
  reject(await snapshot(expActor,session),"expired pending snapshot");
  const denyInvite=await invite(dm,session,"player"),denyActor=await authenticate(),deniedPair=success(await pair(denyActor,denyInvite.nonce,"player","Explicit denial"),"pair for denial");
  await apply(dm,session,{kind:"deny",memberId:deniedPair.memberId});
  assert.equal(success(await rpc(denyActor,"sc_pairing",{p_member:deniedPair.memberId}),"denied pair status").status,"denied");
  reject(await pair(denyActor,denyInvite.nonce,"player","Denied replay"),"denied invite replay");
  reject(await snapshot(denyActor,session),"denied snapshot");
  const secondInvite=await invite(dm,second,"reader"),secondGuest=await authenticate(),secondPair=success(await pair(secondGuest,secondInvite.nonce,"reader","Session expiry"),"pair second");
  await apply(dm,second,{kind:"approve",memberId:secondPair.memberId});
  await get(secondGuest,second,"reader");expireSession(second);
  reject(await snapshot(secondGuest,second),"expired session snapshot");
  assert.equal(success(await rpc(secondGuest,"sc_pairing",{p_member:secondPair.memberId}),"expired session pairing").status,"expired");
  reject(await download(secondGuest,second),"expired session storage");
  reject(await command(dm,second,(await get(dm,second,"owner")).version,{kind:"blackout"}),"expired owner mutation");
  // Expiry is distinct from throttling: test a fresh actor's exact rate boundary.
  const limitedActor=await authenticate();
  // Use actual DB wall-clock bucket; avoid crossing a natural minute boundary, never reset rate rows.
  const seconds=Number(sql("select mod(extract(epoch from clock_timestamp())::numeric,60);"));
  assert.ok(Number.isFinite(seconds)&&seconds>=0&&seconds<60,"Invalid actual DB clock");
  if(seconds>45)await new Promise(r=>setTimeout(r,Math.ceil((60-seconds+0.25)*1000)));
  const bucket=sql("select floor(extract(epoch from clock_timestamp())/60)::bigint;");
  for(let n=0;n<8;n++){const result=await pair(limitedActor,"0000000000","reader","Rate fixture");assert.equal(result.value?.kind,"denied");}
  const limitedResult=await pair(limitedActor,"0000000000","reader","Rate fixture");
  assert.equal(sql("select floor(extract(epoch from clock_timestamp())/60)::bigint;"),bucket,"Rate probe crossed actual minute boundary; retest required");
  assert.equal(limitedResult.value?.kind,"rate-limited");
  checks.push("actual invitation/session expiry, explicit denial, replay, and pair rate boundary");
 }finally{if(session)try{await apply(dm,session,{kind:"end"});}catch{}if(second)try{await apply(dm,second,{kind:"end"});}catch{}await info.attach("safe-raw-matrix.json",{body:JSON.stringify({checks,candidate:process.env.QA_CANDIDATE_SHA},null,2),contentType:"application/json"});}
});
