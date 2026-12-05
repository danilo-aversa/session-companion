import {test,expect} from "@playwright/test";
import assert from "node:assert/strict";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {config,owner,noLeak,percentile} from "../iteration-d/local-env.mjs";
import {profiles,fixture as dFixture} from "../iteration-d/live-fixtures.mjs";
import {packageBytes,key,title,secret,hiddenHandout,publicHandout,forbidden,source,hash} from "./playable-fixture.mjs";
import {validatePackageArchive} from "../../../src/domain/adventure/package.ts";
const cfg=config(),creds=owner();
const btn=(p,name)=>p.getByRole("button",{name,exact:true});
const heading=(p,name)=>p.getByRole("heading",{name,exact:true});
const field=(p,name)=>p.getByRole("combobox",{name,exact:true});
const dialog=(p,name)=>btn(p.getByRole("dialog"),name).click();
const nav=p=>p.getByRole("navigation",{name:"Director sections"});
const tab=(p,name)=>btn(p.getByRole("navigation",{name:"Session utility sections"}),name);
const published=p=>p.getByRole("region",{name:"Published session tools",exact:true});
const ownerPanel=p=>p.getByRole("region",{name:"Shared session tools",exact:true});
const confirmed=p=>expect(p.getByText("Shared command confirmed.",{exact:true})).toBeVisible({timeout:20000});
const online=p=>expect(p.locator(".sc-d-connection")).toHaveAttribute("data-state","online",{timeout:20000});
const member=(p,name)=>p.locator(".sc-d-member").filter({has:p.getByText(name,{exact:true})});
const current=(p,label,value)=>expect(ownerPanel(p).locator(".sc-f-form .sc-f-row").filter({has:p.getByText(label,{exact:true})}).getByText(String(value),{exact:true})).toBeVisible({timeout:20000});
const black=p=>expect(p.getByText("Projection blacked out",{exact:true})).toBeAttached({timeout:15000});
const expectGuestEmpty=p=>expect(published(p)).toHaveCount(0,{timeout:10000});
const raw=packageBytes();
async function download(p,fn){const wait=p.waitForEvent("download",{timeout:30000});await fn();return readFile(await (await wait).path());}
async function configure(p,base,hash){await p.goto(base+hash);await p.getByLabel("Service URL",{exact:true}).fill(cfg.url);await p.getByLabel("Publishable key",{exact:true}).fill(cfg.publishableKey);await btn(p,"Connect service").click();}
async function openTools(p){await btn(nav(p),"Session tools").click();await expect(ownerPanel(p)).toBeVisible({timeout:15000});const open=btn(ownerPanel(p),"Open shared session tools"),interactions=tab(p,"Interactions");await expect(open.or(interactions)).toBeVisible({timeout:20000});if(await open.isVisible())await open.click();await expect(interactions).toBeVisible({timeout:20000});}
async function showAll(p){await tab(p,"Interactions").click();const all=btn(p,"Show all interactions"),context=btn(p,"Show current context");await expect(all.or(context)).toBeVisible();if(await all.isVisible())await all.click();await expect(context).toBeVisible();}
async function action(p,name){await btn(ownerPanel(p),"Apply "+name).click();await dialog(p,"Confirm action");}
async function capture(p,info,name){await expect(p.locator("input[type=password]")).toHaveCount(0);await expect(p.getByLabel("Active invitation",{exact:true})).toHaveCount(0);const dir=join("test-results","qa-f-live-safe",info.project.name);await mkdir(dir,{recursive:true});await writeFile(join(dir,name+".png"),await p.screenshot({animations:"disabled",mask:[p.locator("input[type=password]"),p.getByLabel("Active invitation",{exact:true})]}));}
test("F actual approved original adventure through Director, trusted Reader, projection and three players; shared consequences, privacy, reload and fresh restore",async({browser},info)=>{
 const base=info.project.use.baseURL+"?storage=browser-diagnostic&transport=supabase-diagnostic",devices=[],checks=[],errors=[],network=[],traffic={responses:0,bytes:0},commands=[],convergence=[],dReceipts=[];
 const sources=dFixture().sources;const noPrivate=v=>noLeak(v,forbidden);
 let approved;
 try{
  for(const profile of profiles){const context=await browser.newContext({viewport:profile.viewport,acceptDownloads:true});const page=await context.newPage();page.on("pageerror",()=>errors.push(profile.capability));devices.push({page,context});
   page.on("response",response=>{if(response.url()!==cfg.url+"/rest/v1/rpc/sc_command"||response.request().method()!=="POST")return;const request=response.request().postDataJSON()?.p_command;network.push((async()=>{try{const dto=await response.json();dReceipts.push({role:profile.capability,action:request?.action?.kind,expectedVersion:request?.expectedVersion,status:response.status(),kind:dto?.kind,version:dto?.version??dto?.snapshot?.version});}catch{dReceipts.push({role:profile.capability,action:request?.action?.kind,status:response.status(),kind:"unreadable"});}})());});
   if(profile.capability!=="owner")page.on("response",response=>{
    if(response.url()!==cfg.url+"/rest/v1/rpc/sc_f_snapshot"||response.request().method()==="OPTIONS")return;
    network.push((async()=>{try{const bytes=await response.body();traffic.responses++;traffic.bytes+=bytes.length;const dto=JSON.parse(bytes.toString("utf8"));noPrivate(dto);if(dto.kind==="guest"){assert.deepEqual(Object.keys(dto).sort(),["disclosure","kind"]);assert.deepEqual(Object.keys(dto.disclosure).sort(),["clocks","handouts"]);for(const h of dto.disclosure.handouts)assert.deepEqual(Object.keys(h).sort(),["assetIds","id","text","title"]);for(const h of dto.disclosure.handouts)assert.deepEqual(h.assetIds,[]);for(const clock of dto.disclosure.clocks)assert.deepEqual(Object.keys(clock).sort(),["id","label","segments","value"]);}}catch{errors.push("F guest payload or unreadable response");}})());
   });
  }
  const [dm,reader,projection,a,b,c]=devices.map(x=>x.page),guests=[reader,projection,a,b,c];
  // Actual Studio production approval; edit a real F utility, not a preseeded Library.
  await dm.goto(base+"#/studio");await btn(dm,"Fork revision").click();await dm.getByLabel("Import declarative source ZIP",{exact:true}).setInputFiles({name:"qa-f-source.zip",mimeType:"application/zip",buffer:raw});
  await expect(dm.getByRole("heading",{name:title,level:1,exact:true})).toBeVisible({timeout:20000});
  const modes=dm.getByRole("navigation",{name:"Draft work modes"});
  await btn(modes,"Interactions").click();await field(dm,"Utility configuration").selectOption("breath");
  await dm.getByLabel("Timer duration (milliseconds)",{exact:true}).fill("120000");
  await btn(dm,"Save changes").click();await expect(dm.getByText("Draft saved.",{exact:true})).toBeVisible();
  await btn(modes,"Validate / review").click();await btn(dm,"Validate draft").click();await expect(dm.getByText("Exact saved snapshot validated.",{exact:true})).toBeVisible({timeout:30000});
  await btn(dm,"Map preview").click();await expect(dm.getByRole("img",{name:"Map plan",exact:true})).toBeVisible();
  approved=await download(dm,async()=>{await btn(dm,"Approve and export").click();await dialog(dm,"Approve and export");});
  const p=await validatePackageArchive(approved);assert.equal(p.adventure.manifest.schemaVersion,3);assert.equal(p.adventure.manifest.id,key.id);assert.equal(p.adventure.interactions.utilities.find(t=>t.id==="breath").durationMs,120000);
  for(const [path,bytes] of source())if(path!=="interactions/session.json")assert.equal(hash(p.files.get(path)),hash(bytes),"Unrelated source modified");
  await btn(dm,"Import approved revision into Library").click();await dialog(dm,"Import revision");await expect(dm.getByText("New approved revision imported into Library.",{exact:true})).toBeVisible();
  checks.push("Studio structured v3 editing, real map preview, approval and immutable unrelated source");
  // Actual C source import, then exact D session creation/upload with the newly approved revision.
  await dm.goto(base+"#/characters");for(let i=0;i<sources.length;i++){if(i)await btn(dm,"Import character").click();const input=dm.getByLabel("Character JSON",{exact:true});await expect(input).toBeEnabled();await input.setInputFiles({name:"qa-f-char-"+i+".json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(sources[i]))});await expect(dm.getByText(sources[i].name,{exact:true}).first()).toBeVisible({timeout:30000});}
  await configure(dm,base,"#/live");await dm.getByLabel("Email",{exact:true}).fill(creds.email);await dm.getByLabel("Password",{exact:true}).fill(creds.password);await btn(dm,"Sign in").click();
  await btn(dm,"New session").click();await dm.getByLabel("Session title",{exact:true}).fill("QA F Shared Journey");
  await field(dm,"Adventure revision").selectOption({label:title+" · r1"});for(const s of sources)await btn(dm,s.name+" · "+s.revision).click();
  await btn(dm,"Create and upload").click();await dialog(dm,"Create and upload");await expect(heading(dm,"QA F Shared Journey")).toBeVisible({timeout:30000});await online(dm);
  const oldUrl=dm.url();
  async function pair(guest,profile){await configure(guest,base,"#/live/join");await field(dm,"Device role").selectOption(profile.capability);await btn(dm,"Create invitation").click();const code=await dm.locator(".sc-d-invite-code").textContent();assert.ok(/^[a-f0-9]{10}$/.test(code??""));
   await field(guest,"Device role").selectOption(profile.capability);await guest.getByLabel("Device name",{exact:true}).fill(profile.name);await guest.getByLabel("Pairing code",{exact:true}).fill(code);await btn(guest,"Request pairing").click();await expect(heading(guest,"Awaiting approval")).toBeVisible({timeout:20000});await expectGuestEmpty(guest);
   await btn(member(dm,profile.name),"Approve").click();await dialog(dm,"Approve device");await expect(member(dm,profile.name)).toContainText("approved",{timeout:20000});}
  for(let i=0;i<guests.length;i++)await pair(guests[i],profiles[i+1]);
  await expect(heading(reader,"La campana muta")).toBeVisible({timeout:30000});await black(projection);
  for(let i=0;i<3;i++){const player=[a,b,c][i],profile=profiles[i+3];await field(dm,"Character for "+profile.name).selectOption({label:sources[i].name});await btn(member(dm,profile.name),"Apply assignment").click();await expect(heading(player,sources[i].name)).toBeVisible({timeout:20000});noPrivate(await player.locator("body").innerText());}
  checks.push("six real browser contexts paired, trusted Reader, exact distinct assigned character sheets");
  await btn(reader,"Go to next section").click();await expect(heading(reader,"Sala pompe")).toBeVisible();
  await openTools(dm);await showAll(dm);await current(dm,"Service gate open",false);
  await action(dm,"Unlock service gate");await expect(dm.getByRole("alert")).toBeVisible();await current(dm,"Service gate open",false);
  const gate=ownerPanel(dm).locator(".sc-f-entry").filter({has:dm.getByText("Unlock service gate",{exact:true})});await btn(gate,"Override condition").click();await dialog(dm,"Override and apply");await confirmed(dm);await current(dm,"Service gate open",true);
  await btn(dm,"Undo latest private transition").click();await confirmed(dm);await current(dm,"Service gate open",false);
  // Definitive semantic rejection must not poison the next valid command or apply partial effects.
  await action(dm,"Unsafe overpressure test");await expect(ownerPanel(dm).getByRole("alert")).toBeVisible();await current(dm,"Service gate open",false);await current(dm,"Pump pressure",0);await expect(btn(ownerPanel(dm),"Apply Prime pump")).toBeEnabled({timeout:20000});await expect(btn(ownerPanel(dm),"Retry exact command")).toHaveCount(0);
  // One real committed mutation with its reply deliberately lost; retry the identical request, not a second mutation.
  const endpoint=cfg.url+"/rest/v1/rpc/sc_f_command";
  // Cross-browser deterministic fault at the real fetch boundary. The actual
  // request reaches Supabase, and its actual committed receipt is observed;
  // only delivery of that one response to the application is interrupted.
  await dm.evaluate(endpoint=>{
   const real=window.fetch;window.__qaDroppedF={stage:"armed",kind:null};window.__qaRestoreF=()=>{window.fetch=real;};
   window.fetch=async function(input,init){
    const url=typeof input==="string"?input:input instanceof URL?input.href:input.url;
    if(url!==endpoint||(init?.method??"GET")!=="POST"||window.__qaDroppedF.stage!=="armed")return real.call(window,input,init);
    window.__qaDroppedF.stage="dispatched";
    try{const response=await real.call(window,input,init);const receipt=await response.clone().json();window.__qaDroppedF={stage:"dropped",kind:receipt.kind,status:response.status};throw new TypeError("QA intentionally lost committed F response");}
    finally{window.fetch=real;}
   };
  },endpoint);
  let lostBody;
  try{
   const first=dm.waitForResponse(r=>r.url()===endpoint&&r.request().method()==="POST",{timeout:20000});
   await action(dm,"Prime pump");const committed=await first;lostBody=committed.request().postData();assert.ok(lostBody);assert.equal((await committed.json()).kind,"applied");
   await expect.poll(()=>dm.evaluate(()=>window.__qaDroppedF),{timeout:20000}).toEqual({stage:"dropped",kind:"applied",status:200});
   await expect(btn(ownerPanel(dm),"Retry exact command")).toBeVisible({timeout:20000});await expect(btn(ownerPanel(dm),"Apply Prime pump")).toBeDisabled();
  }finally{const diagnostic=await dm.evaluate(()=>{const d=window.__qaDroppedF;window.__qaRestoreF?.();return d;});console.log("QA_F_LOST_REPLY "+JSON.stringify(diagnostic));}
  const retryResponse=dm.waitForResponse(r=>r.url()===endpoint&&r.request().method()==="POST",{timeout:20000});await btn(ownerPanel(dm),"Retry exact command").click();
  const recovered=await retryResponse;assert.equal(recovered.request().postData(),lostBody,"Retry must reuse the exact command body");assert.equal((await recovered.json()).kind,"duplicate");await expect(dm.getByText("Prior shared command confirmed.",{exact:true})).toBeVisible({timeout:20000});await current(dm,"Pump pressure",1);
  checks.push("real committed F command lost reply; exact idempotent retry confirmed once");
  await action(dm,"Prime pump");await confirmed(dm);await current(dm,"Pump pressure",2);await action(dm,"Unlock service gate");await confirmed(dm);await current(dm,"Service gate open",true);await black(projection);
  for(const g of guests)await expectGuestEmpty(g);
  // A definitive version conflict is a rejected operation, not a lost
  // response. Exercise the explicit human refresh/review/reconfirm path;
  // at most one retry, never automatically resubmit an ambiguous mutation.
  async function reviewedDCommand(page,role,kind,perform,review){
   for(let attempt=0;attempt<2;attempt++){
    const from=dReceipts.length;await perform();
    const refresh=btn(page,"Refresh confirmed state");
    const notSent=page.getByText(/^(?:A newer snapshot arrived\.|Command not sent\.)/);
    await expect.poll(async()=>dReceipts.slice(from).find(x=>x.role===role&&x.action===kind)?.kind??(await notSent.isVisible()?"not-sent":null),{timeout:20000}).not.toBeNull();
    const receipt=dReceipts.slice(from).find(x=>x.role===role&&x.action===kind);
    if(receipt?.kind==="applied"||receipt?.kind==="duplicate"){await expect(page.getByText("Change confirmed.",{exact:true})).toBeVisible({timeout:20000});return;}
    if(!receipt)await expect(notSent).toBeVisible();else assert.equal(receipt.kind,"conflict","Unexpected D result; no retry of ambiguous/rejected command");
    await expect(refresh).toBeVisible();await expect(btn(page,"Retry same request")).toHaveCount(0);assert.equal(attempt,0,"Repeated definitive conflict after explicit review");
    await refresh.click();await online(page);await review();checks.push("explicit D "+kind+" conflict recovery: refreshed, reviewed, reconfirmed");
   }
  }
  await btn(nav(dm),"Projection").click();await btn(dm,"Sala pompe").click();await black(projection);
  const publish=async()=>{await btn(dm,"Send to projection").click();await dialog(dm,"Send projection");};
  await reviewedDCommand(dm,"owner","publish",publish,async()=>{await expect(btn(dm,"Sala pompe")).toHaveAttribute("aria-pressed","true");await black(projection);});
  await expect(dm.getByText(/^Published map · \d+ shapes$/)).toBeVisible({timeout:20000});const map=projection.getByRole("img",{name:"Projected map"});await expect(map).toBeVisible({timeout:20000});noPrivate(await projection.locator("body").innerText());const priorMap=await map.innerHTML();
  await btn(reader,"Go to next section").click();await expect(heading(reader,"Camera filtri")).toBeVisible();await expect(map).toBeVisible();
  await btn(dm,"Camera filtri").click();await reviewedDCommand(dm,"owner","publish",publish,async()=>{await expect(btn(dm,"Sala pompe")).toHaveAttribute("aria-pressed","true");await expect(btn(dm,"Camera filtri")).toHaveAttribute("aria-pressed","true");});
  await expect.poll(()=>map.innerHTML(),{timeout:20000}).not.toEqual(priorMap);noPrivate(await projection.locator("body").innerText());
  const hp=a.getByRole("textbox",{name:"HP",exact:true}),old=Number(await hp.inputValue());
  await reviewedDCommand(a,"player","hp",()=>btn(a,"Decrease HP").click(),async()=>{await expect(hp).toHaveValue(String(old));});
  await expect(hp).toHaveValue(String(old-1),{timeout:20000});
  await btn(nav(dm),"Party").click();await expect(dm.getByRole("region",{name:"Party overview"}).getByText(sources[0].name,{exact:true})).toBeVisible();await expect(dm.getByRole("region",{name:"Party overview"}).getByText(new RegExp("^"+(old-1)+" / "))).toBeVisible({timeout:20000});
  await openTools(dm);await showAll(dm);await current(dm,"Service gate open",true);await current(dm,"Pump pressure",2);
  checks.push("server-authoritative condition/override/undo, explicit map reveal independent of gate, canonical HP");
  await tab(dm,"Manual rescue order · Initiative").click();for(const name of ["Player B","Player A","Player C"]){await btn(dm,"Add initiative entry").click();await dm.getByLabel("Combatant name",{exact:true}).fill(name);await dm.getByLabel("Manual initiative",{exact:true}).fill(name==="Player C"?"7":"12");await btn(dm,"Save initiative entry").click();await confirmed(dm);}
  await expect(dm.locator(".sc-f-initiative li").first()).toContainText("Player B");for(let i=0;i<3;i++){await btn(dm,"Next turn").click();await confirmed(dm);}await expect(dm.getByText("Round 2",{exact:true})).toBeVisible();
  await tab(dm,"Air reserve · Timer").click();await btn(dm,"Start timer").click();await confirmed(dm);await expect(dm.getByText("Running",{exact:true})).toBeVisible();await btn(dm,"Pause timer").click();await confirmed(dm);
  await tab(dm,"Station log · Journal").click();await dm.getByLabel("New journal entry",{exact:true}).fill(secret);await btn(dm,"Add journal entry").click();await confirmed(dm);
  await tab(dm,"Interactions").click();await action(dm,"Open manual bypass");await confirmed(dm);await action(dm,"Restore flow");await confirmed(dm);await current(dm,"Water flow","restored");
  // Observe the next actual authority response of each guest after confirmed restore: no implicit publication, not just immediate DOM absence.
  await Promise.all(guests.map(async g=>{const response=await g.waitForResponse(r=>r.url()===cfg.url+"/rest/v1/rpc/sc_f_snapshot"&&r.request().method()==="POST"&&r.ok(),{timeout:15000});const dto=await response.json();assert.equal(dto.kind,"guest");assert.deepEqual(dto.disclosure,{handouts:[],clocks:[]});await expectGuestEmpty(g);}));
  await tab(dm,"Public notices · Handouts").click();await field(dm,"Public handout").selectOption("evacuation");await expect(field(dm,"Public handout").locator("option").filter({hasText:hiddenHandout})).toHaveCount(0);await expect(dm.getByText("Online disclosure is text-only. Image assets are not supported.",{exact:true})).toBeVisible();await btn(dm,"Publish handout").click();await dialog(dm,"Publish handout");await confirmed(dm);
  for(const g of guests){await expect(published(g).getByText(publicHandout,{exact:true})).toBeVisible({timeout:10000});noPrivate(await published(g).innerText());}
  await tab(dm,"Rising tide · Clock / counter").click();await btn(dm,"Publish clock").click();await dialog(dm,"Publish clock");await confirmed(dm);for(const g of guests)await expect(published(g).getByText("Rising tide: 0 / 6",{exact:true})).toBeVisible({timeout:10000});
  // Real click-to-confirmation and passive guest UI convergence, not direct RPC timing.
  for(let i=0;i<50;i++){
   const value=i%2?0:1,button=i%2?"Reduce clock":"Advance clock",target="Rising tide: "+value+" / 6";let started=0;
   const start=req=>{if(req.method()==="POST"&&req.url()===cfg.url+"/rest/v1/rpc/sc_f_command")started=performance.now();};dm.on("request",start);
   try{
    const owner=dm.waitForFunction(v=>document.querySelector(".sc-f-clock")?.getAttribute("aria-label")===v,value+" of 6 segments filled",{polling:50,timeout:15000}).then(()=>performance.now());
    const remote=guests.map(g=>g.waitForFunction(v=>document.querySelector('[aria-label="Published session tools"]')?.textContent.includes(v),target,{polling:50,timeout:15000}).then(()=>performance.now()));
    await btn(dm,button).click();const [at,...remoteAt]=await Promise.all([owner,...remote]);assert.ok(started>0&&at>=started&&remoteAt.every(x=>x>=started));commands.push(at-started);convergence.push(Math.max(...remoteAt)-started);
   }finally{dm.off("request",start);}
  }
  await capture(projection,info,"shared-map-clock-handout");await capture(a,info,"shared-player");
  // Offline/reconnect + revoke must clear previously displayed content, no local fallback.
  await devices[2].context.setOffline(true);await black(projection);await expectGuestEmpty(projection);await devices[2].context.setOffline(false);await expect(published(projection).getByText(publicHandout,{exact:true})).toBeVisible({timeout:20000});
  await devices[3].context.setOffline(true);await expectGuestEmpty(a);await expect(btn(a,"Decrease HP")).toBeDisabled({timeout:15000});await devices[3].context.setOffline(false);await expect(published(a).getByText(publicHandout,{exact:true})).toBeVisible({timeout:20000});
  // Browser history return must revalidate a UID-bound disclosure lease, including BFCache if supported.
  await a.goto("about:blank");await a.goBack();await expect(published(a).getByText(publicHandout,{exact:true})).toBeVisible({timeout:20000});
  await dm.reload();await expect(heading(dm,"QA F Shared Journey")).toBeVisible({timeout:20000});await openTools(dm);await showAll(dm);await current(dm,"Water flow","restored");await tab(dm,"Station log · Journal").click();await expect(dm.getByText(secret,{exact:true})).toBeVisible();
  await btn(nav(dm),"Participants").click();await btn(member(dm,"Player C"),"Revoke").click();await dialog(dm,"Revoke access");await expect(heading(c,"Access revoked")).toBeVisible({timeout:10000});await expectGuestEmpty(c);
  await openTools(dm);await tab(dm,"Public notices · Handouts").click();await field(dm,"Public handout").selectOption("evacuation");await btn(dm,"Revoke handout").click();await dialog(dm,"Revoke handout");await confirmed(dm);
  await tab(dm,"Rising tide · Clock / counter").click();await btn(dm,"Revoke clock").click();await confirmed(dm);for(const g of guests)await expectGuestEmpty(g);
  const fBackup=await download(dm,()=>btn(dm,"Export shared tools backup").click()),dBackup=await download(dm,()=>btn(dm,"Export session").click());
  const fb=JSON.parse(fBackup.toString("utf8"));assert.equal(fb.sourceDigest,p.digest);assert.ok(fb.events.some(e=>e.action.kind==="journal-add"&&e.action.text===secret));
  await btn(dm,"End session").click();await dialog(dm,"End session");await black(projection);await expect(heading(b,"Access revoked")).toBeVisible({timeout:15000});
  await btn(dm,"Exit").click();await btn(dm,"Restore").click();await dm.getByLabel("Live backup",{exact:true}).setInputFiles({name:"qa-d.json",mimeType:"application/json",buffer:dBackup});await dm.getByLabel("Exact adventure package",{exact:true}).setInputFiles({name:"qa-f.scadventure",mimeType:"application/zip",buffer:approved});await btn(dm,"Restore as new session").click();await dialog(dm,"Restore new session");
  await expect(heading(dm,"QA F Shared Journey")).toBeVisible({timeout:30000});assert.notEqual(dm.url(),oldUrl);await expect(dm.getByText("No pairing requests.",{exact:true})).toBeVisible();
  await btn(nav(dm),"Session tools").click();await dm.getByLabel("Restore shared tools backup",{exact:true}).setInputFiles({name:"qa-f-backup.json",mimeType:"application/json",buffer:fBackup});await dialog(dm,"Restore shared tools");await expect(tab(dm,"Interactions")).toBeVisible({timeout:20000});await showAll(dm);await current(dm,"Water flow","restored");await tab(dm,"Station log · Journal").click();await expect(dm.getByText(secret,{exact:true})).toBeVisible();
  await b.goto(dm.url());await expect(heading(b,"Access revoked")).toBeVisible({timeout:15000});await expectGuestEmpty(b);
  await btn(nav(dm),"Characters").click();await field(dm,"Shared character").selectOption({label:sources[0].name});await expect(dm.getByLabel("HP",{exact:true})).toHaveValue(String(old-1));
  await btn(dm,"End session").click();await dialog(dm,"End session");
  checks.push("all shared tools, explicit text publication, 50 real UI confirmations/convergence, offline/reconnect, reload, revoke, D+F fresh restore");
  await Promise.all(network);assert.ok(traffic.responses>0,"No actual F guest network responses inspected");assert.deepEqual(errors,[],"Uncaught runtime or private/unreadable payload");
  assert.ok(percentile(commands,.95)<=300,"Shared UI confirmation p95 exceeds 300ms");assert.ok(percentile(convergence,.95)<=1000,"All-five guest passive UI convergence p95 exceeds 1000ms");
 }finally{await Promise.allSettled(network);console.log("QA_F_D_RECEIPTS "+JSON.stringify(dReceipts));const dir=join("test-results","qa-f-live-safe",info.project.name);await mkdir(dir,{recursive:true});await writeFile(join(dir,"safe-checks.json"),JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,browser:info.project.name,checks,commands,convergence,traffic,dReceipts},null,2));await Promise.allSettled(devices.map(x=>x.context.close()));}
});
