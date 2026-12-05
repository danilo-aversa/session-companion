import test from "node:test";import assert from "node:assert/strict";import {readFile} from "node:fs/promises";
import {validatePackageBytes} from "../../src/domain/adventure/package.ts";
import {importCharacterBytes} from "../../src/domain/character/importer.ts";
import {initialCharacterSession} from "../../src/domain/character/session.ts";
import {playerSheet} from "../../src/domain/character/player.ts";
const url=new URL(process.env.QA_D_SUPABASE_URL);assert.ok(url.protocol==="http:"&&["127.0.0.1","localhost","[::1]"].includes(url.hostname));
const key=process.env.QA_D_PUBLIC_KEY;assert.ok(key&&!key.startsWith("sb_secret_"));
async function request(path,{token,method="POST",body,bytes}={}){const response=await fetch(url.origin+path,{method,headers:{apikey:key,...(token?{authorization:"Bearer "+token}:{}),...(bytes?{"content-type":"application/octet-stream","x-upsert":"false"}:body===undefined?{}:{"content-type":"application/json"})},body:bytes??(body===undefined?undefined:JSON.stringify(body)),redirect:"error",signal:AbortSignal.timeout(20000)});const raw=new Uint8Array(await response.arrayBuffer());let value;try{value=JSON.parse(new TextDecoder().decode(raw));}catch{value=null;}return {ok:response.ok,status:response.status,value,raw};}
const rpc=(token,name,body={})=>request("/rest/v1/rpc/"+name,{token,body});
const ok=(r,kind)=>{assert.ok(r.ok,"RPC HTTP "+r.status);if(kind)assert.equal(r.value?.kind,kind);return r.value;};
const denied=r=>assert.ok(!r.ok||r.value?.kind==="denied"||r.value===null,"Unauthorized call returned data");
async function login(owner=false){const r=await request(owner?"/auth/v1/token?grant_type=password":"/auth/v1/signup",{body:owner?{email:process.env.QA_D_OWNER_EMAIL,password:process.env.QA_D_OWNER_PASSWORD}:{data:{}}});const code=["email_provider_disabled","invalid_credentials","email_not_confirmed","signup_disabled","anonymous_provider_disabled","over_request_rate_limit","unexpected_failure"].includes(r.value?.error_code)?r.value.error_code:"unclassified";
assert.ok(r.ok&&r.value?.access_token&&r.value?.user?.is_anonymous===!owner,"Real "+(owner?"permanent":"anonymous")+" Auth HTTP "+r.status+" code "+code+"; tokenPresent="+Boolean(r.value?.access_token));return r.value.access_token;}
test("D real isolated Auth/Postgres/Storage, approval, CAS, receipt and privacy",async()=>{
 const dm=await login(true),player=await login(),reader=await login(),projection=await login(),other=await login();
 const bytes=new Uint8Array(await readFile("fixtures/iteration-b/meridian-observatory.scadventure")),pkg=await validatePackageBytes(bytes),record=await importCharacterBytes(new Uint8Array(await readFile("fixtures/iteration-c/martial.json")));
 const sheet=playerSheet(record,initialCharacterSession(record,{id:record.source.id,revision:record.source.revision,sessionId:"live-test"}));
 const seed={title:"Synthetic D qualification",adventure:{id:pkg.adventure.manifest.id,revision:pkg.adventure.manifest.revision,digest:pkg.digest,bytes:bytes.length},characters:[sheet]};
 denied(await rpc(player,"sc_create",{p_seed:seed}));
 // A verified durable account is not an authorized Director without the trusted app_metadata marker.
 const nonOwnerLogin=await request("/auth/v1/token?grant_type=password",{body:{email:process.env.QA_D_NONOWNER_EMAIL,password:process.env.QA_D_NONOWNER_PASSWORD}});assert.ok(nonOwnerLogin.ok&&nonOwnerLogin.value?.access_token&&nonOwnerLogin.value.user.is_anonymous===false,"Real unapproved durable login required");
 const unauthorized=nonOwnerLogin.value.access_token;denied(await rpc(unauthorized,"sc_create",{p_seed:seed}));assert.deepEqual(ok(await rpc(unauthorized,"sc_list")),[]);const created=ok(await rpc(dm,"sc_create",{p_seed:seed}),"snapshot").snapshot,id=created.id;
 const snapshot=async token=>ok(await rpc(token,"sc_snapshot",{p_session:id,p_since:null}),"snapshot").snapshot;
 const command=async(token,version,action,requestId=crypto.randomUUID())=>rpc(token,"sc_command",{p_command:{schemaVersion:1,sessionId:id,requestId,expectedVersion:version,action}});
 const join=async(token,capability)=>{const i=ok(await rpc(dm,"sc_invite",{p_session:id,p_capability:capability}));const p=ok(await rpc(token,"sc_pair",{p_secret:i.nonce,p_capability:capability,p_name:"Synthetic "+capability}));assert.equal(p.status,"pending");denied(await rpc(token,"sc_snapshot",{p_session:id,p_since:null}));ok(await command(dm,(await snapshot(dm)).version,{kind:"approve",memberId:p.memberId}),"applied");return p.memberId;};
 denied(await rpc(undefined,"sc_snapshot",{p_session:id,p_since:null}));denied(await rpc(other,"sc_snapshot",{p_session:id,p_since:null}));
 const member=await join(player,"player");await join(reader,"reader");await join(projection,"projection");
 const char=(await snapshot(dm)).characters[0];ok(await command(dm,(await snapshot(dm)).version,{kind:"assign",memberId:member,characterId:char.id}),"applied");const p=await snapshot(player);assert.equal(p.character.id,char.id);assert.ok(!JSON.stringify(p).includes("PRIVATE FIXTURE"));
 const expected=p.version,req=crypto.randomUUID(),action={kind:"hp",characterId:char.id,current:20,temp:0};
 const results=await Promise.all([command(player,expected,action,req),command(player,expected,{...action,current:21})]);assert.equal(results.filter(x=>x.value?.kind==="applied").length,1);assert.equal(results.filter(x=>x.value?.kind==="conflict").length,1);
 if(results[0].value.kind==="applied")ok(await command(player,expected,action,req),"duplicate");
 denied(await command(reader,(await snapshot(dm)).version,action));denied(await command(projection,(await snapshot(dm)).version,action));
 const path="/storage/v1/object/sc-adventures/"+id+"/adventure.scadventure",download="/storage/v1/object/authenticated/sc-adventures/"+id+"/adventure.scadventure";
 denied(await request(download,{token:player,method:"GET"}));const upload=await request(path,{token:dm,bytes});assert.ok(upload.ok,"Actual private upload HTTP "+upload.status);
 ok(await command(dm,(await snapshot(dm)).version,{kind:"package-ready"}),"applied");const got=await request(download,{token:reader,method:"GET"});assert.ok(got.ok&&Buffer.from(got.raw).equals(Buffer.from(bytes)),"Reader exact package bytes differ");
 denied(await request(download,{token:projection,method:"GET"}));denied(await request("/storage/v1/object/sign/sc-adventures/"+id+"/adventure.scadventure",{token:reader,body:{expiresIn:60}}));
 const v=(await snapshot(dm)).version;ok(await command(dm,v,{kind:"revoke",memberId:member}),"applied");denied(await rpc(player,"sc_snapshot",{p_session:id,p_since:null}));denied(await command(player,v,action,req));
 ok(await command(dm,(await snapshot(dm)).version,{kind:"end"}),"applied");denied(await rpc(reader,"sc_snapshot",{p_session:id,p_since:null}));denied(await request(download,{token:reader,method:"GET"}));assert.equal((await snapshot(dm)).status,"ended");
});
