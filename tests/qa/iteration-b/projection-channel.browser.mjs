import {test,expect} from "@playwright/test";
import {validProjection} from "./projection-fixtures.mjs";
const name=id=>"session-companion:projection:v1:"+id;
test("B actual two-window BroadcastChannel handshake, isolation, malformed/replay/disconnect fail closed",async({page,context,baseURL},info)=>{
 const other=await context.newPage(),isolated=await context.newPage();
 const id="qa-channel-main",different="qa-channel-other";
 const moduleUrl=new URL("src/app/projection-channel.ts",baseURL).href;
 await Promise.all([page.goto(baseURL),other.goto(baseURL),isolated.goto(baseURL)]);
 const errors=[];for(const p of [page,other,isolated])p.on("pageerror",e=>errors.push(String(e)));
 try{
  await page.evaluate(async({moduleUrl,id,name})=>{
   const m=await import(moduleUrl);
   window.__qaWire=[];window.__qaObserver=new BroadcastChannel(name);
   window.__qaObserver.onmessage=e=>window.__qaWire.push(e.data);
   window.__qaPublisher=m.openProjectionPublisher(id);
  },{moduleUrl,id,name:name(id)});
  for(const [p,channel] of [[other,id],[isolated,different]])await p.evaluate(async({moduleUrl,channel})=>{
   const m=await import(moduleUrl);window.__qaSnapshots=[];window.__qaClose=m.subscribeProjection(channel,d=>window.__qaSnapshots.push(d));
  },{moduleUrl,channel});
  const latest=p=>p.evaluate(()=>window.__qaSnapshots.at(-1));
  await expect.poll(()=>latest(other)).toEqual({schemaVersion:1,version:0,blackout:true,bounds:null,gridMm:1000,shapes:[]});expect(await latest(isolated)).toBeNull();
  const dto=validProjection(1);
  await page.evaluate(d=>window.__qaPublisher.publish(d),dto);
  await expect.poll(()=>latest(other)).toEqual(dto);
  expect(await latest(isolated)).toBeNull();
  const raw=await page.evaluate(()=>window.__qaWire.filter(m=>m.kind==="snapshot"&&m.dto?.version===1).at(-1));
  expect(raw.dto).toEqual(dto);
  // Malformed wire and old subscriber replay are injected by an independent
  // same-origin test peer, not the product publisher. No real user data.
  await other.evaluate(()=>{window.__qaSnapshots=[];});
  await page.evaluate(m=>window.__qaObserver.postMessage({...m,extra:true}),raw);
  await expect.poll(()=>other.evaluate(()=>window.__qaSnapshots.some(x=>x===null))).toBe(true);
  // Receiver must rotate the subscriber after rejection: stale captured wire
  // is never accepted after clearing. Close publisher before replay.
  await page.evaluate(()=>window.__qaPublisher.close());
  await expect.poll(()=>latest(other)).toBeNull();
  await page.evaluate(m=>window.__qaObserver.postMessage(m),raw);
  await other.waitForTimeout(1200);expect(await latest(other)).toBeNull();
  // Fresh handshake after disconnect is valid; malformed DTO rejected by
  // actual publisher and receiver clears. Explicit close clears visible data.
  await page.evaluate(async({moduleUrl,id})=>{const m=await import(moduleUrl);window.__qaPublisher=m.openProjectionPublisher(id);},{moduleUrl,id});
  const fresh=validProjection(2);await page.evaluate(d=>window.__qaPublisher.publish(d),fresh);
  await expect.poll(()=>latest(other),{timeout:8000}).toEqual(fresh);
  const bad={...fresh,bounds:{x:-1000,y:-1000,width:30000,height:20000}};
  const rejected=await page.evaluate(d=>{try{window.__qaPublisher.publish(d);return false;}catch{return true;}},bad);
  expect(rejected).toBe(true);
  await expect.poll(()=>latest(other)).toBeNull();
  await page.evaluate(d=>window.__qaPublisher.publish(d),fresh);await expect.poll(()=>latest(other)).toEqual(fresh);
  await page.evaluate(()=>window.__qaPublisher.close());await expect.poll(()=>latest(other)).toBeNull();
  expect(await latest(isolated)).toBeNull();expect(errors).toEqual([]);
  await info.attach("b-projection-wire.json",{body:JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,browser:info.project.name,snapshot:raw,errors}),contentType:"application/json"});
 }finally{
  await page.evaluate(()=>{window.__qaPublisher?.close();window.__qaObserver?.close();}).catch(()=>{});
  await other.evaluate(()=>window.__qaClose?.()).catch(()=>{});await isolated.evaluate(()=>window.__qaClose?.()).catch(()=>{});
  await other.close();await isolated.close();
 }
});
