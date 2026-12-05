import {test,expect} from "@playwright/test";
import {readFile} from "node:fs/promises";
test("real v2 import, map state CAS and two-window sanitized channel",async({page,context})=>{
 const bytes=await readFile("fixtures/iteration-b/meridian-observatory.scadventure");
 await page.goto("./");
 const r=await page.evaluate(async({raw,paths})=>{
  const {openNativeLibrary}=await import(paths.library) as typeof import("../../src/data/native-library");
  const {openMapStateStore}=await import(paths.state) as typeof import("../../src/data/map-state");
  const {validateMap,compileFloor}=await import(paths.geometry) as typeof import("../../src/domain/map/geometry");
  const {projectMap}=await import(paths.projection) as typeof import("../../src/domain/map/projection");
  const {openProjectionPublisher}=await import(paths.channel) as typeof import("../../src/app/projection-channel");
  const data=Uint8Array.from(atob(raw),c=>c.charCodeAt(0)),lib=await openNativeLibrary(),key={id:"meridian-observatory",revision:"r1"};
  const imported=await lib.importPackage(new File([data],"meridian.scadventure")),a=await lib.get(key),map=validateMap(a?.maps?.[0]);let store=await openMapStateStore();
  const scope={...key,mapId:map.id,sessionId:"one"},other={...scope,sessionId:"two"};let state=await store.get(scope,map);
  state=await store.apply(scope,map,state.version,{kind:"reveal",floorId:"ground",regionId:"hall"});let stale=false;try{await store.apply(scope,map,0,{kind:"reset"});}catch{stale=true;}
  state=await store.apply(scope,map,state.version,{kind:"blackout",value:false});const dto=projectMap(map,state);const isolated=await store.get(other,map);
  store.close();store=await openMapStateStore();const restored=await store.get(scope,map);store.close();
  const exported=await lib.exportPackage(key);lib.close();const equal=exported.length===data.length&&exported.every((v,i)=>v===data[i]);
  const channel=crypto.randomUUID(),publisher=openProjectionPublisher(channel);publisher.publish(dto);
  const w=window as unknown as {testPublisher:typeof publisher;testDto:typeof dto};w.testPublisher=publisher;w.testDto=dto;
  return {status:imported.status,stale,isolated:isolated.revealed.length,restored:restored.revealed.length,equal,channel,dto,compiled:compileFloor(map,"upper").elements.length};
 },{raw:bytes.toString("base64"),paths:{library:"/session-companion/src/data/native-library.ts",state:"/session-companion/src/data/map-state.ts",geometry:"/session-companion/src/domain/map/geometry.ts",projection:"/session-companion/src/domain/map/projection.ts",channel:"/session-companion/src/app/projection-channel.ts"}});
 expect(r.status).toBe("imported");expect(r.stale).toBe(true);expect(r.isolated).toBe(0);expect(r.restored).toBe(1);expect(r.equal).toBe(true);expect(r.compiled).toBeGreaterThan(1);expect(r.dto.bounds).toEqual({x:0,y:0,width:8000,height:6000});expect(JSON.stringify(r.dto)).not.toContain("PRIVATE ECLIPSE");
 const event=context.waitForEvent("page");await page.evaluate(id=>window.open("#/projection/"+id,"_blank"),r.channel);const screen=await event;await screen.waitForLoadState();
 await screen.evaluate(async({id,path})=>{const {subscribeProjection}=await import(path) as typeof import("../../src/app/projection-channel");const w=window as unknown as {received:unknown[];unsub:()=>void};w.received=[];w.unsub=subscribeProjection(id,d=>w.received.push(d));},{id:r.channel,path:"/session-companion/src/app/projection-channel.ts"});
 await expect.poll(()=>screen.evaluate(()=>{const w=window as unknown as {received:unknown[]};return w.received.at(-1);})).toEqual(r.dto);
 await page.evaluate(id=>{const c=new BroadcastChannel("session-companion:projection:v1:"+id);c.postMessage({kind:"invalid",private:"PRIVATE"});c.close();},r.channel);
 await expect.poll(()=>screen.evaluate(()=>{const w=window as unknown as {received:unknown[]};return w.received.slice(1).includes(null);})).toBe(true);
 await page.evaluate(()=>{const w=window as unknown as {testPublisher:{close():void}};w.testPublisher.close();});
 await expect.poll(()=>screen.evaluate(()=>{const w=window as unknown as {received:unknown[]};return w.received.at(-1);})).toBeNull();
 await screen.close();
});
