// Independent real Auth/Postgres/Storage authority; only disposable loopback stack.
import test from "node:test";
import assert from "node:assert/strict";
import {authenticate,http,rpc,success,reject,assertNoAuthMaterial} from "../iteration-d/raw-http.mjs";
import {roleSnapshot,noLeak} from "../iteration-d/local-env.mjs";
import {packageBytes,key,title,secret,publicHandout,forbidden} from "./playable-fixture.mjs";
import {validatePackageArchive} from "../../../src/domain/adventure/package.ts";
import {remoteToolSource,validateRemoteDisclosure} from "../../../src/data/remote-session-tools.ts";
import {initialToolSession,validateState,validateCommand,transition} from "../../../src/domain/session-tools/engine.ts";
const clean=v=>{noLeak(v,forbidden);assertNoAuthMaterial(v);};
const deny=(response,label)=>{clean(response.value);reject(response,label);};
const sameKind=(response,kind,label)=>{assert.equal(response.status,200,label+" HTTP");assert.equal(response.value?.kind,kind,label);return response.value;};
const f=(actor,sid,name,args={})=>rpc(actor,"sc_f_"+name,{p_session:sid,...args});
const d=async(actor,sid,action)=>{const snapshot=sameKind(await rpc(actor,"sc_snapshot",{p_session:sid,p_since:null}),"snapshot","D snapshot").snapshot;const result=sameKind(await rpc(actor,"sc_command",{p_command:{schemaVersion:1,sessionId:sid,requestId:crypto.randomUUID(),expectedVersion:snapshot.version,action}}),"applied","D command");return result;};
const trigger=(actionId,override=false)=>({kind:"trigger",actionId,override});
test("F independent real six-identity authorization, conditional gameplay, explicit disclosure and fresh restore",async()=>{
 const p=await validatePackageArchive(packageBytes()),dm=await authenticate(true),guests=await Promise.all(Array.from({length:5},()=>authenticate())),outsider=await authenticate(),sessions=[];
 assert.equal(new Set([dm,...guests,outsider].map(x=>x.uid)).size,7);
 const seed={title,adventure:{...key,digest:p.digest,bytes:p.bytes.length},characters:[]};
 async function create(){const s=sameKind(await rpc(dm,"sc_create",{p_seed:seed}),"snapshot","D create").snapshot;const sid=s.id;sessions.push(sid);
  const up=await http("/storage/v1/object/sc-adventures/"+sid+"/adventure.scadventure",{token:dm.token,method:"POST",body:p.bytes,headers:{"content-type":"application/octet-stream","x-upsert":"false"}});assert.ok(up.ok,"Real archive upload HTTP "+up.status);
  await d(dm,sid,{kind:"package-ready"});return sid;}
 try{
  const sid=await create(),ctx={adventure:p.adventure,sourceDigest:p.digest,sessionId:sid},src=remoteToolSource(ctx),roles=["reader","projection","player","player","player"];
  const snap=(actor,id=sid)=>f(actor,id,"snapshot"),getOwner=async()=>validateState(sameKind(await snap(dm),"owner","Owner state").state,ctx);
  const cmd=(s,action,requestId=crypto.randomUUID())=>({schemaVersion:1,requestId,expectedVersion:s.version,action});
  const run=(actor,command)=>f(actor,sid,"command",{p_command:command});
  const init=initialToolSession(ctx);
  const dVersion=async(id=sid)=>sameKind(await rpc(dm,"sc_snapshot",{p_session:id,p_since:null}),"snapshot","D version authority").snapshot.version;
  const beforeInit=await dVersion();
  for(const actor of [undefined,...guests,outsider]){deny(await snap(actor),"Unpaired F snapshot");deny(await f(actor,sid,"init",{p_source:src}),"Unpaired initialization");deny(await f(actor,sid,"backup"),"Unpaired backup");}
  sameKind(await f(dm,sid,"init",{p_source:{...src,sourceDigest:"0".repeat(64)}}),"invalid","Wrong source");
  assert.deepEqual(validateState(sameKind(await f(dm,sid,"init",{p_source:src}),"owner","F initialization").state,ctx),init);
  assert.equal(await dVersion(),beforeInit,"F initialization must not mutate the D snapshot version");
  const altered=structuredClone(src);altered.definition.variables[1].initial=1;sameKind(await f(dm,sid,"init",{p_source:altered}),"invalid","Source cannot be replaced after init");
  const members=[];
  for(let i=0;i<guests.length;i++){
   const invite=success(await rpc(dm,"sc_invite",{p_session:sid,p_capability:roles[i]}),"D invite"),g=guests[i];
   const pair=success(await rpc(g,"sc_pair",{p_secret:invite.nonce,p_capability:roles[i],p_name:"QA F "+i}),"D pair");members.push(pair.memberId);
   deny(await snap(g),"Pending F disclosure");await d(dm,sid,{kind:"approve",memberId:pair.memberId});
   const guest=sameKind(await snap(g),"guest","Approved guest");assert.deepEqual(Object.keys(guest).sort(),["disclosure","kind"]);assert.deepEqual(guest.disclosure,{handouts:[],clocks:[]});clean(guest);
   deny(await run(g,cmd(init,trigger("unlock",true))),"Guest trigger");deny(await f(g,sid,"backup"),"Guest backup");deny(await f(g,sid,"restore",{p_source:src,p_events:[]}),"Guest restore");deny(await f(g,sid,"init",{p_source:src}),"Guest init");
   deny(await http("/rest/v1/session_tools?select=*",{token:g.token,headers:{"accept-profile":"sc_private"}}),"Direct private schema read");
   const ds=sameKind(await rpc(g,"sc_snapshot",{p_session:sid,p_since:null}),"snapshot","D role DTO").snapshot;roleSnapshot(ds,roles[i]);assert.ok(!Object.hasOwn(ds,"interactions")&&!Object.hasOwn(ds,"tools"));
   if(roles[i]!=="reader")deny(await http("/storage/v1/object/authenticated/sc-adventures/"+sid+"/adventure.scadventure",{token:g.token}),"Private package for untrusted role");
  }
  let state=await getOwner(),undo=null;const beforeTools=await dVersion();
  const apply=async(action)=>{const old=state,c=cmd(state,action),out=sameKind(await run(dm,c),"applied","F "+action.kind);state=validateState(out.state,ctx);const local=transition(ctx,old,validateCommand(c,p.adventure),undo,state.history.at(-1).at);assert.equal(local.kind,"applied");assert.deepEqual(state,local.state);undo=local.undo;return c;};
  const empty=async()=>{for(const g of guests){const dto=sameKind(await snap(g),"guest","Guest snapshot");clean(dto);assert.deepEqual(validateRemoteDisclosure(dto.disclosure),{handouts:[],clocks:[]});}};
  const denied= sameKind(await run(dm,cmd(state,trigger("unlock"))),"condition-failed","Locked gate");assert.ok(denied.reasons.length);assert.deepEqual(await getOwner(),state);
  sameKind(await run(dm,cmd(state,trigger("atomic-overflow",true))),"invalid","Atomic overflow");assert.deepEqual(await getOwner(),state);
  await apply(trigger("unlock",true));await apply({kind:"undo"});assert.equal(state.values["gate-open"],false);
  const race=[cmd(state,trigger("prime")),cmd(state,trigger("prime"))],results=await Promise.all(race.map(c=>run(dm,c)));
  assert.deepEqual(results.map(x=>x.value.kind).sort(),["applied","conflict"]);
  const won=results.findIndex(x=>x.value.kind==="applied");const local=transition(ctx,state,validateCommand(race[won],p.adventure),undo,results[won].value.state.history.at(-1).at);state=validateState(results[won].value.state,ctx);assert.deepEqual(state,local.state);undo=local.undo;
  sameKind(await run(dm,race[won]),"duplicate","Replay");sameKind(await run(dm,{...race[won],action:trigger("unlock",true)}),"invalid","Mismatched replay");
  await apply(trigger("prime"));await apply(trigger("unlock"));assert.equal(state.values["gate-open"],true);await empty();
  const projection=sameKind(await rpc(guests[1],"sc_snapshot",{p_session:sid,p_since:null}),"snapshot","Projection snapshot").snapshot;assert.equal(projection.projection.blackout,true);
  await apply({kind:"initiative-set",id:"rescue",entries:[{id:"b",label:"Player B",initiative:12,notes:""},{id:"a",label:"Player A",initiative:12,notes:""}]});await apply({kind:"initiative-step",id:"rescue",direction:1});await apply({kind:"initiative-step",id:"rescue",direction:1});assert.equal(state.tools.find(t=>t.id==="rescue").round,2);
  await apply({kind:"timer-start",id:"breath"});await apply({kind:"timer-pause",id:"breath"});await apply({kind:"clock-step",id:"tide",delta:2});await apply({kind:"journal-add",id:"log",entryId:"note",text:secret});
  await apply(trigger("bypass"));await apply(trigger("restore"));assert.equal(state.values.flow,"restored");assert.deepEqual(state.history.at(-1).requests,["evacuation"]);await empty();
  for(const action of [{kind:"handout-publish",handoutId:"private-orders",assetIds:[]},{kind:"handout-publish",handoutId:"evacuation",assetIds:["notice-image"]},{kind:"handout-publish",handoutId:"evacuation",assetIds:["gauge"]},{kind:"clock-step",id:"tide",delta:100}])sameKind(await run(dm,cmd(state,action)),"invalid","Disallowed effect or publication");
  assert.deepEqual(await getOwner(),state);await apply({kind:"handout-publish",handoutId:"evacuation",assetIds:[]});await apply({kind:"clock-publish",id:"tide"});
  assert.equal(await dVersion(),beforeTools,"F commands/publication must not cause unrelated D CAS conflicts");
  const disclosed={handouts:[{id:"evacuation",title:"Avviso del pontile",text:publicHandout,assetIds:[]}],clocks:[{id:"tide",label:"Rising tide",value:2,segments:6}]};
  for(const g of guests){const dto=sameKind(await snap(g),"guest","Explicit publication");clean(dto);assert.deepEqual(validateRemoteDisclosure(dto.disclosure),disclosed);}
  deny(await snap(outsider),"Foreign identity after publication");
  await d(dm,sid,{kind:"revoke",memberId:members[4]});assert.ok(await dVersion()>beforeTools,"Real D command must still advance D version");const afterD=await dVersion();deny(await snap(guests[4]),"Revoked published disclosure");
  await apply({kind:"handout-revoke",handoutId:"evacuation"});await apply({kind:"clock-revoke",id:"tide"});for(const g of guests.slice(0,4)){const dto=sameKind(await snap(g),"guest","Revoked publication");assert.deepEqual(dto.disclosure,{handouts:[],clocks:[]});}
  assert.equal(await dVersion(),afterD,"F revocation remains in its own version domain");
  const backup=sameKind(await f(dm,sid,"backup"),"backup","Owner backup");assert.equal(backup.sourceDigest,p.digest);assert.ok(backup.events.length>0);
  const newId=await create(),beforeRestore=await dVersion(newId);const restore=sameKind(await f(dm,newId,"restore",{p_source:src,p_events:backup.events}),"owner","Fresh restore");assert.deepEqual(validateState(restore.state,{...ctx,sessionId:newId}),{...state,scope:{...state.scope,sessionId:newId}});
  assert.equal(await dVersion(newId),beforeRestore,"F restore must not mutate D version");
  sameKind(await f(dm,newId,"restore",{p_source:src,p_events:backup.events}),"invalid","Existing target restore");
  for(const actor of [...guests,outsider])deny(await snap(actor,newId),"Old identities cannot read restored session");
  await d(dm,sid,{kind:"end"});for(const g of guests)deny(await snap(g),"Ended session");
 }finally{for(const sid of sessions)try{await d(dm,sid,{kind:"end"});}catch{/* disposable stack cleanup */}}
});
