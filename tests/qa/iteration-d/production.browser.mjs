import {test,expect} from "@playwright/test";
import assert from "node:assert/strict";
import {mkdirSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {config,owner,noLeak,percentile,roleSnapshot} from "./local-env.mjs";
import {profiles,fixture} from "./live-fixtures.mjs";
const cfg=config(),creds=owner();
const privateMap=["QA_B_HIDDEN_ROOM_801","QA_B_PRIVATE_LABEL_802","QA_B_PRIVATE_ENTITY_803","QA_B_HIDDEN_DOOR_804","QA_B_HIDDEN_FLOOR_805","QA_B_PRIVATE_METADATA_806"];
const button=(p,name)=>p.getByRole("button",{name,exact:true});
const heading=(p,name)=>p.getByRole("heading",{name,exact:true});
const connected=p=>expect(p.locator(".sc-d-connection")).toHaveAttribute("data-state","online",{timeout:20000});
const black=p=>expect(p.getByText("Projection blacked out",{exact:true})).toBeAttached({timeout:15000});
const member=(dm,name)=>dm.locator(".sc-d-member").filter({has:dm.getByText(name,{exact:true})});
const confirm=async(p,name)=>button(p.getByRole("dialog"),name).click();
async function configure(p,base,hash){
 await p.goto(base+hash);await p.getByLabel("Service URL",{exact:true}).fill(cfg.url);await p.getByLabel("Publishable key",{exact:true}).fill(cfg.publishableKey);await button(p,"Connect service").click();
}
function evidence(info,name,body){
 const dir=join(process.cwd(),"test-results","qa-d-safe",info.project.name);mkdirSync(dir,{recursive:true});writeFileSync(join(dir,name),body);
}
async function capture(p,info,name){
 await expect(p.getByLabel("Active invitation",{exact:true})).toHaveCount(0);
 await expect(p.locator("input[type=password]")).toHaveCount(0);
 const box=await p.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
 assert.ok(box.scroll<=box.width+2,"Horizontal viewport overflow");
 const body=await p.screenshot({animations:"disabled",mask:[p.locator("input[type=password]"),p.getByLabel("Active invitation",{exact:true})]});
 evidence(info,name+".png",body);await info.attach(name,{body,contentType:"image/png"});
}
test("D production six device journey over actual local service",async({browser},info)=>{
 const base=info.project.use.baseURL+"?storage=browser-diagnostic&transport=supabase-diagnostic",f=fixture(),devices=[],checks=[];
 const bad=[],networkFailures=[],responseTasks=[],pageTasks=new Map(),traffic={requests:0,requestBytes:0,responses:0,responseBytes:0,aborted:0,inspected:{owner:0,reader:0,projection:0,player:0}},confirmMs=[],convergeMs=[];const trafficStarted=performance.now();
 try{
  for(const profile of profiles){
   const context=await browser.newContext({viewport:profile.viewport,acceptDownloads:true});
   const page=await context.newPage();page.on("pageerror",()=>bad.push(profile.name));devices.push({page,context});
   let navigation=0,sequence=0;const pending=new Set();pageTasks.set(page,pending);page.on("framenavigated",frame=>{if(frame===page.mainFrame())navigation++;});
   // No bodies/URLs/credentials persisted. Inspect real role RPC responses in memory, retain only counts.
   page.on("request",request=>{if(request.url().startsWith(cfg.url+"/rest/v1/")||request.url().startsWith(cfg.url+"/storage/v1/")){traffic.requests++;traffic.requestBytes+=request.postDataBuffer()?.length??0;}});
   page.on("response",response=>{
    if(!response.url().startsWith(cfg.url+"/rest/v1/")&&!response.url().startsWith(cfg.url+"/storage/v1/"))return;
    if(response.request().method()==="OPTIONS")return;
    const receivedAtNavigation=navigation,index=++sequence,pathname=new URL(response.url()).pathname;const rpcName=/^\/rest\/v1\/rpc\/(sc_[a-z_]+)$/.exec(pathname)?.[1]??null;
    const task=(async()=>{
     let stage="body",finished=false;const endpoint=response.url().startsWith(cfg.url+"/rest/v1/")?"rpc":"storage";
     try{
      const completion=await response.finished();if(completion)throw completion;finished=true;
      const data=await response.body();traffic.responses++;traffic.responseBytes+=data.length;traffic.inspected[profile.capability]++;stage="privacy";
      if(profile.capability==="player"||profile.capability==="projection"){
       const other=f.sources.filter(s=>profile.capability==="projection"||s.name!=="QA "+profile.name).map(s=>s.name);
       noLeak(data.toString("utf8"),other);
       if(response.headers()["content-type"]?.includes("json")){
        const value=JSON.parse(data.toString("utf8"));
        if(value?.snapshot)roleSnapshot(value.snapshot,profile.capability);
       }
       if(response.url().includes("/storage/v1/object/")&&response.ok())throw Error("Unauthorized package response");
      }
     }catch(e){
      const failure=response.request().failure();
      // A transport-confirmed aborted request never delivered a complete body. Count separately;
      // missing completed response bytes or any privacy/assertion failure remain hard failures.
      if(stage==="body"&&failure&&/abort|cancel/i.test(failure.errorText)){traffic.aborted++;return;}
      const message=String(e?.message??"");const bodyError=/No resource with given identifier|No data found|body.*unavailable/i.test(message)?"protocol-body-missing":/closed|destroyed|navigation/i.test(message)?"context-lifecycle":/timeout/i.test(message)?"timeout":"other";
      networkFailures.push({role:profile.capability,endpoint,rpcName,index,stage,status:response.status(),finished,receivedAtNavigation,currentNavigation:navigation,transportFailed:!!failure,bodyError:stage==="body"?bodyError:undefined});
     }
    })();responseTasks.push(task);pending.add(task);void task.finally(()=>pending.delete(task));
   });
  }
  // Drain responses already delivered before intentional document replacement;
  // never exclude completed but unreadable bytes or ignore a failed privacy assertion.
  async function drain(p){const pending=pageTasks.get(p);for(let n=0;pending.size&&n<8;n++)await Promise.all([...pending]);assert.equal(pending.size,0,"Response inspection not quiescent before navigation");}
  const [dm,reader,projection,a,b,c]=devices.map(x=>x.page);
  const guests=[reader,projection,a,b,c];
  // Use real production import UI rather than injecting fabricated IndexedDB state.
  await dm.goto(base+"#/adventures");
  const adventureInput=dm.getByLabel("Adventure package (.scadventure)",{exact:true});await expect(adventureInput).toBeEnabled();await adventureInput.setInputFiles({name:"qa.scadventure",mimeType:"application/zip",buffer:Buffer.from(f.bytes)});
  await expect(dm.getByText("QA Observatory",{exact:true}).first()).toBeVisible({timeout:30000});
  await dm.goto(base+"#/characters");
  for(let i=0;i<f.sources.length;i++){
   const input=dm.getByLabel("Character JSON",{exact:true});
   if(i>0)await button(dm,"Import character").click();
   await expect(input).toBeEnabled();await input.setInputFiles({name:"qa-character-"+i+".json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(f.sources[i]))});
   await expect(dm.getByText(f.sources[i].name,{exact:true}).first()).toBeVisible({timeout:30000});
  }
  checks.push("real local imports");
  await configure(dm,base,"#/live");
  await dm.getByLabel("Email",{exact:true}).fill(creds.email);await dm.getByLabel("Password",{exact:true}).fill(creds.password);await button(dm,"Sign in").click();
  await button(dm,"New session").click();
  await dm.getByLabel("Session title",{exact:true}).fill("QA Live Production");
  await dm.getByRole("combobox",{name:"Adventure revision",exact:true}).selectOption({label:"QA Observatory · r1"});
  for(const s of f.sources)await button(dm,s.name+" · "+s.revision).click();
  await button(dm,"Create and upload").click();await confirm(dm,"Create and upload");
  await expect(heading(dm,"QA Live Production")).toBeVisible({timeout:30000});await connected(dm);
  const sessionUrl=dm.url();
  for(let i=0;i<guests.length;i++){
   const guest=guests[i],profile=profiles[i+1];
   await configure(guest,base,"#/live/join");
   await dm.getByRole("combobox",{name:"Device role",exact:true}).selectOption(profile.capability);
   await button(dm,"Create invitation").click();
   const code=await dm.locator(".sc-d-invite-code").textContent();
   assert.ok(/^[a-f0-9]{10}$/.test(code??""),"Invitation format");
   await guest.getByRole("combobox",{name:"Device role",exact:true}).selectOption(profile.capability);
   await guest.getByLabel("Device name",{exact:true}).fill(profile.name);
   await guest.getByLabel("Pairing code",{exact:true}).fill(code);
   await button(guest,"Request pairing").click();
   await expect(heading(guest,"Awaiting approval")).toBeVisible({timeout:20000});
   noLeak(await guest.locator("body").innerText(),privateMap);
   await button(member(dm,profile.name),"Approve").click();await confirm(dm,"Approve device");
   await expect(member(dm,profile.name)).toContainText("approved",{timeout:20000});
  }
  await black(projection);
  await expect(reader.getByText("QA_D_PRIVATE_ADVENTURE_01",{exact:false}).first()).toBeVisible({timeout:30000});
  for(let i=0;i<3;i++){
   const p=[a,b,c][i],profile=profiles[i+3];
   await expect(p.getByText("Approved · waiting for the Director to assign a character.",{exact:true})).toBeVisible({timeout:20000});
   await dm.getByRole("combobox",{name:"Character for "+profile.name,exact:true}).selectOption({label:f.sources[i].name});
   await button(member(dm,profile.name),"Apply assignment").click();
   await expect(heading(p,f.sources[i].name)).toBeVisible({timeout:20000});
   noLeak(await p.locator("body").innerText(),[...privateMap,...f.sources.filter((_,j)=>i!==j).map(s=>s.name)]);
  }
  checks.push("six browser contexts paired, Reader private package, isolated assignments");
  await capture(dm,info,"director-participants");await capture(reader,info,"reader-tablet");await capture(a,info,"player-phone");
  await button(dm,"Projection").click();
  await button(dm,"Public Hall").click();
  await black(projection);
  await button(reader,"Go to next section").click();await expect(heading(reader,"Second section")).toBeVisible();await expect(reader.getByText("QA_D_PRIVATE_READER_SECOND",{exact:true})).toBeVisible();await black(projection);
  await button(dm,"Send to projection").click();await confirm(dm,"Send projection");
  await expect(projection.getByRole("img",{name:"Projected map"})).toBeVisible({timeout:20000});
  noLeak(await projection.locator("body").innerText(),privateMap);
  await capture(projection,info,"projection-landscape");
  await devices[2].context.setOffline(true);await black(projection);
  await devices[2].context.setOffline(false);
  await expect(projection.getByRole("img",{name:"Projected map"})).toBeVisible({timeout:20000});
  await button(reader,"Go to previous section").click();await expect(heading(reader,"Entry")).toBeVisible();await expect(projection.getByRole("img",{name:"Projected map"})).toBeVisible();
  await button(dm,"Blackout").click();await black(projection);
  await capture(projection,info,"projection-blackout");
  checks.push("explicit disclosure, fail-closed projection and reconnect");
  const hp=a.getByLabel("HP",{exact:true}),old=Number(await hp.inputValue());
  assert.ok(old>0,"Synthetic HP fixture must be positive");
  await button(a,"Decrease HP").click();await expect(hp).toHaveValue(String(old-1),{timeout:20000});
  await button(dm,"Characters").click();await dm.getByRole("combobox",{name:"Shared character",exact:true}).selectOption({label:f.sources[0].name});
  await expect(dm.getByLabel("HP",{exact:true})).toHaveValue(String(old-1),{timeout:20000});
  // Measure from real request dispatch to confirmed player UI and passive Director UI convergence.
  for(let i=0;i<50;i++){
   const target=i%2?old-1:old,action=i%2?"Decrease HP":"Increase HP";
   await expect(button(a,action)).toBeEnabled({timeout:20000});
   let started=0;
   const start=req=>{if(req.method()==="POST"&&req.url()===cfg.url+"/rest/v1/rpc/sc_command")started=performance.now();};
   a.on("request",start);
   try{
    const visible=(page,value)=>page.waitForFunction(v=>document.querySelector(".sc-c-hp input")?.value===v,value,{timeout:15000});
    const p=visible(a,String(target)).then(()=>performance.now());
    const d=visible(dm,String(target)).then(()=>performance.now());
    await button(a,action).click();
    const [playerAt,dmAt]=await Promise.all([p,d]);assert.ok(started>0&&playerAt>=started&&dmAt>=started,"Missing actual command dispatch");
    confirmMs.push(playerAt-started);convergeMs.push(dmAt-started);
   }finally{a.off("request",start);}
  }
  assert.ok(percentile(confirmMs,.95)<=300,"Production confirmation p95 exceeds 300ms");
  assert.ok(percentile(convergeMs,.95)<=1000,"Production passive convergence p95 exceeds 1s");
  await devices[3].context.setOffline(true);await expect(button(a,"Decrease HP")).toBeDisabled({timeout:15000});
  await devices[3].context.setOffline(false);await connected(a);await drain(a);await a.reload();await expect(heading(a,f.sources[0].name)).toBeVisible({timeout:20000});await expect(hp).toHaveValue(String(old-1));
  await drain(dm);await dm.reload();await expect(heading(dm,"QA Live Production")).toBeVisible({timeout:20000});assert.equal(dm.url(),sessionUrl);
  await button(dm,"Participants").click();
  await button(member(dm,"Player A"),"Revoke").click();await confirm(dm,"Revoke access");
  await expect(heading(a,"Access revoked")).toBeVisible({timeout:10000});
  await expect(heading(a,f.sources[0].name)).toHaveCount(0);
  checks.push("confirmed player HP, offline lock, restart, revocation");
  const pending=dm.waitForEvent("download");await button(dm,"Export session").click();const download=await pending;
  const stream=await download.createReadStream(),parts=[];for await(const chunk of stream)parts.push(chunk);
  const backup=Buffer.concat(parts);
  noLeak(backup.toString("utf8"),privateMap);
  await button(dm,"End session").click();await confirm(dm,"End session");
  await expect(heading(b,"Access revoked")).toBeVisible({timeout:15000});await black(projection);

  // Restore through real production upload controls and prove old guest identity stays denied.
  await button(dm,"Exit").click();await button(dm,"Restore").click();
  await dm.getByLabel("Live backup",{exact:true}).setInputFiles({name:"qa-live.json",mimeType:"application/json",buffer:backup});
  await dm.getByLabel("Exact adventure package",{exact:true}).setInputFiles({name:"qa.scadventure",mimeType:"application/zip",buffer:Buffer.from(f.bytes)});
  await button(dm,"Restore as new session").click();await confirm(dm,"Restore new session");
  await expect(heading(dm,"QA Live Production")).toBeVisible({timeout:30000});
  assert.notEqual(dm.url(),sessionUrl,"Restore reactivated original session identity");
  await expect(dm.getByText("No pairing requests.",{exact:true})).toBeVisible();
  await drain(b);await b.goto(dm.url());await expect(heading(b,"Access revoked")).toBeVisible({timeout:15000});
  await button(dm,"Characters").click();await dm.getByRole("combobox",{name:"Shared character",exact:true}).selectOption({label:f.sources[0].name});
  await expect(dm.getByLabel("HP",{exact:true})).toHaveValue(String(old-1));
  await button(dm,"End session").click();await confirm(dm,"End session");
  checks.push("export, end, restore fresh identity and preserved confirmed HP");
  for(const p of [dm,...guests])await drain(p);await Promise.all(responseTasks);assert.deepEqual(networkFailures,[],"Unauthorized network data or uninspectable completed response");for(const role of ["owner","reader","projection","player"])assert.ok(traffic.inspected[role]>0,"No actual completed responses inspected for "+role);
  assert.deepEqual(bad,[],"Uncaught browser runtime errors");
 }finally{
  const body=JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,browser:info.project.name,checks,confirmMs,convergeMs,traffic,networkFailures,elapsedMs:performance.now()-trafficStarted,scope:"actual REST/storage body bytes across six contexts; excludes headers, auth and TLS; local, not hosted"},null,2);evidence(info,"safe-production-checks.json",body);await info.attach("safe-production-checks.json",{body,contentType:"application/json"});
  await Promise.allSettled(devices.map(d=>d.context.close()));
 }
});
