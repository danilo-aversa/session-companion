import {test,expect} from "@playwright/test";
import assert from "node:assert/strict";
import {config,owner,noLeak} from "./local-env.mjs";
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
async function capture(p,info,name){
 await expect(p.getByLabel("Active invitation",{exact:true})).toHaveCount(0);
 await expect(p.locator("input[type=password]")).toHaveCount(0);
 const box=await p.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
 assert.ok(box.scroll<=box.width+2,"Horizontal viewport overflow");
 await info.attach(name,{body:await p.screenshot({animations:"disabled",mask:[p.locator("input[type=password]"),p.getByLabel("Active invitation",{exact:true})]}),contentType:"image/png"});
}
test("D production six device journey over actual local service",async({browser},info)=>{
 const base=info.project.use.baseURL,f=fixture(),devices=[],checks=[];
 const bad=[];
 try{
  for(const profile of profiles){
   const context=await browser.newContext({viewport:profile.viewport,acceptDownloads:true});
   const page=await context.newPage();page.on("pageerror",()=>bad.push(profile.name));devices.push({page,context});
  }
  const [dm,reader,projection,a,b,c]=devices.map(x=>x.page);
  const guests=[reader,projection,a,b,c];
  // Use real production import UI rather than injecting fabricated IndexedDB state.
  await dm.goto(base+"#/adventures");
  await dm.getByLabel("Adventure package (.scadventure)",{exact:true}).setInputFiles({name:"qa.scadventure",mimeType:"application/zip",buffer:Buffer.from(f.bytes)});
  await expect(dm.getByText("QA Observatory",{exact:true}).first()).toBeVisible({timeout:30000});
  await dm.goto(base+"#/characters");
  for(let i=0;i<f.sources.length;i++){
   const input=dm.getByLabel("Character JSON",{exact:true});
   if(i>0)await button(dm,"Import character").click();
   await input.setInputFiles({name:"qa-character-"+i+".json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(f.sources[i]))});
   await expect(dm.getByText(f.sources[i].name,{exact:true}).first()).toBeVisible({timeout:30000});
  }
  checks.push("real local imports");
  await configure(dm,base,"#/live");
  await dm.getByLabel("Email",{exact:true}).fill(creds.email);await dm.getByLabel("Password",{exact:true}).fill(creds.password);await button(dm,"Sign in").click();
  await button(dm,"New session").click();
  await dm.getByLabel("Session title",{exact:true}).fill("QA Live Production");
  await dm.getByLabel("Adventure revision",{exact:true}).selectOption({label:"QA Observatory · r1"});
  for(const s of f.sources)await button(dm,s.name+" · "+s.revision).click();
  await button(dm,"Create and upload").click();await confirm(dm,"Create and upload");
  await expect(heading(dm,"QA Live Production")).toBeVisible({timeout:30000});await connected(dm);
  const sessionUrl=dm.url();
  for(let i=0;i<guests.length;i++){
   const guest=guests[i],profile=profiles[i+1];
   await configure(guest,base,"#/live/join");
   await dm.getByLabel("Device role",{exact:true}).selectOption(profile.capability);
   await button(dm,"Create invitation").click();
   const code=await dm.locator(".sc-d-invite-code").textContent();
   assert.ok(/^[a-f0-9]{10}$/.test(code??""),"Invitation format");
   await guest.getByLabel("Device role",{exact:true}).selectOption(profile.capability);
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
   await dm.getByLabel("Character for "+profile.name,{exact:true}).selectOption({label:f.sources[i].name});
   await button(member(dm,profile.name),"Apply assignment").click();
   await expect(heading(p,f.sources[i].name)).toBeVisible({timeout:20000});
   noLeak(await p.locator("body").innerText(),[...privateMap,...f.sources.filter((_,j)=>i!==j).map(s=>s.name)]);
  }
  checks.push("six browser contexts paired, Reader private package, isolated assignments");
  await capture(dm,info,"director-participants");await capture(reader,info,"reader-tablet");await capture(a,info,"player-phone");
  await button(dm,"Projection").click();
  await button(dm,"Public Hall").click();
  await black(projection);
  await button(dm,"Send to projection").click();await confirm(dm,"Send projection");
  await expect(projection.getByRole("img",{name:"Projected map"})).toBeVisible({timeout:20000});
  noLeak(await projection.locator("body").innerText(),privateMap);
  await capture(projection,info,"projection-landscape");
  await devices[2].context.setOffline(true);await black(projection);
  await devices[2].context.setOffline(false);
  await expect(projection.getByRole("img",{name:"Projected map"})).toBeVisible({timeout:20000});
  await button(dm,"Blackout").click();await black(projection);
  await capture(projection,info,"projection-blackout");
  checks.push("explicit disclosure, fail-closed projection and reconnect");
  const hp=a.getByLabel("HP",{exact:true}),old=Number(await hp.inputValue());
  assert.ok(old>0,"Synthetic HP fixture must be positive");
  await button(a,"Decrease HP").click();await expect(hp).toHaveValue(String(old-1),{timeout:20000});
  await button(dm,"Characters").click();await dm.getByLabel("Shared character",{exact:true}).selectOption({label:f.sources[0].name});
  await expect(dm.getByLabel("HP",{exact:true})).toHaveValue(String(old-1),{timeout:20000});
  await devices[3].context.setOffline(true);await expect(button(a,"Decrease HP")).toBeDisabled({timeout:15000});
  await devices[3].context.setOffline(false);await connected(a);await a.reload();await expect(heading(a,f.sources[0].name)).toBeVisible({timeout:20000});await expect(hp).toHaveValue(String(old-1));
  await dm.reload();await expect(heading(dm,"QA Live Production")).toBeVisible({timeout:20000});assert.equal(dm.url(),sessionUrl);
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
  checks.push("export and end");
  assert.deepEqual(bad,[],"Uncaught browser runtime errors");
 }finally{
  await info.attach("safe-production-checks.json",{body:JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,browser:info.project.name,checks},null,2),contentType:"application/json"});
  for(const d of devices)await d.context.close();
 }
});
