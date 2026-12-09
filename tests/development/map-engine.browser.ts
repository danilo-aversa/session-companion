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


import type {MapAction,MapDocument,MapSessionState,ProjectionDTO} from "../../src/domain/map/contracts";
type DynamicsHarness={publish:(index:number)=>Promise<ProjectionDTO>;apply:(index:number,action:MapAction)=>Promise<{dto:ProjectionDTO;state:MapSessionState;stale:boolean}>;close:()=>void};
test("dynamic architecture persists through store reopen and projection reconnect",async({page,context})=>{
 const recipes=await Promise.all(["hatch","moving-lift","moving-barriers","multi-stop-lift","liquid-basins","industrial-riser","mechanism-states","planar-bridges","natural-terrain","arcane-fields"].map(async name=>JSON.parse(await readFile("examples/construction/"+name+".recipe.json","utf8"))));
 const base="/session-companion/src/";
 const paths={construction:base+"domain/map/construction-runtime.mjs",state:base+"data/map-state.ts",projection:base+"domain/map/projection.ts",channel:base+"app/projection-channel.ts"};
 await page.goto("./");
 const channel=await page.evaluate(async({recipes,paths})=>{
  const {compileConstruction}=await import(paths.construction) as {compileConstruction:(recipe:unknown)=>MapDocument};
  const {openMapStateStore}=await import(paths.state) as typeof import("../../src/data/map-state");
  const {projectMap}=await import(paths.projection) as typeof import("../../src/domain/map/projection");
  const {openProjectionPublisher}=await import(paths.channel) as typeof import("../../src/app/projection-channel");
  const maps=recipes.map(compileConstruction),scopes=maps.map(map=>({id:"dynamic-browser",revision:"r1",mapId:map.id,sessionId:"test"}));
  const store=await openMapStateStore();
  try{for(const [i,map] of maps.entries()){
   const scope=scopes[i]!;let state=await store.get(scope,map);
   for(const floor of map.floors)for(const region of floor.regions)state=await store.apply(scope,map,state.version,{kind:"reveal",floorId:floor.id,regionId:region.id});
   state=await store.apply(scope,map,state.version,{kind:"send",floorId:i===0?"upper":map.floors[0]!.id,camera:null});
   await store.apply(scope,map,state.version,{kind:"blackout",value:false});
  }}finally{store.close();}
  const channel=crypto.randomUUID(),publisher=openProjectionPublisher(channel);
  const publish=async(index:number)=>{const s=await openMapStateStore();try{const map=maps[index]!,state=await s.get(scopes[index]!,map),dto=projectMap(map,state);publisher.publish(dto);return dto;}finally{s.close();}};
  const apply: DynamicsHarness["apply"]=async(index,action)=>{const map=maps[index]!,scope=scopes[index]!,s=await openMapStateStore();let stale=false;try{const before=await s.get(scope,map);await s.apply(scope,map,before.version,action);try{await s.apply(scope,map,before.version,action);}catch{stale=true;}}finally{s.close();}
   const reopened=await openMapStateStore();try{const state=await reopened.get(scope,map),dto=projectMap(map,state);publisher.publish(dto);return {dto,state,stale};}finally{reopened.close();}};
  (window as unknown as {testDynamics:DynamicsHarness}).testDynamics={publish,apply,close:()=>publisher.close()};
  await publish(0);return channel;
 },{recipes,paths});
 const screen=await context.newPage();await screen.goto("./#/projection/"+channel);
 const hatch=screen.locator("[data-hatch-state]");
 const apply=(index:number,action:MapAction)=>page.evaluate(({index,action})=>(window as unknown as {testDynamics:DynamicsHarness}).testDynamics.apply(index,action),{index,action});
 const publish=(index:number)=>page.evaluate(index=>(window as unknown as {testDynamics:DynamicsHarness}).testDynamics.publish(index),index);
 try{
  await expect(hatch).toHaveAttribute("data-hatch-state","closed");
  const opened=await apply(0,{kind:"set-hatch",hatchId:"upper-aperture",open:true});expect(opened.stale).toBe(true);expect(opened.state.hatchOverrides).toEqual(["upper-aperture"]);expect(JSON.stringify(opened.dto)).not.toContain("vertical-link");
  await expect(hatch).toHaveAttribute("data-hatch-state","open");await screen.reload();await expect(hatch).toHaveAttribute("data-hatch-state","open");
  await apply(0,{kind:"hide",floorId:"lower",regionId:"lower-hall"});await expect(hatch).toHaveCount(0);
  const lower=await publish(1);expect(lower.shapes.some(x=>x.kind==="lift")).toBe(true);
  const lifted=await apply(1,{kind:"set-lift",liftId:"lift",stop:"upper"});expect(lifted.stale).toBe(true);expect(lifted.state.liftOverrides).toEqual(["lift"]);expect(lifted.dto.shapes.some(x=>x.kind==="shaft")).toBe(true);expect(lifted.dto.shapes.some(x=>x.kind==="lift")).toBe(false);
  const upper=await apply(1,{kind:"send",floorId:"upper",camera:null});expect(upper.dto.shapes.some(x=>x.kind==="lift")).toBe(true);expect(JSON.stringify(upper.dto)).not.toContain("liftInitial");
  await publish(2);const gate=screen.locator('[data-moving-barrier="portcullis"]');await expect(gate).toHaveAttribute("opacity","1");
  const gateOpen=await apply(2,{kind:"set-door",doorId:"portcullis",open:true});expect(gateOpen.stale).toBe(true);await expect(gate).toHaveAttribute("opacity","0");
  expect(gateOpen.dto.shapes.some(x=>x.variant==="sliding-wall")).toBe(false);
  await apply(2,{kind:"set-door-discovery",doorId:"door-a-b",discovered:true});const wall=screen.locator('[data-moving-barrier="sliding-wall"]');await expect(wall).toHaveAttribute("transform","scale(1 1)");
  await apply(2,{kind:"set-door-lock",doorId:"door-a-b",locked:false});await apply(2,{kind:"set-door",doorId:"door-a-b",open:true});await expect(wall).toHaveAttribute("transform","scale(0 1)");
  const baseLift=await publish(3);expect(baseLift.shapes.some(x=>x.kind==="shaft")).toBe(true);expect(baseLift.shapes.some(x=>x.kind==="lift")).toBe(false);
  const initialCabin=await apply(3,{kind:"send",floorId:"ground",camera:null});expect(initialCabin.dto.shapes.some(x=>x.kind==="lift")).toBe(true);
  const tower=await apply(3,{kind:"set-lift-floor",liftId:"cargo-lift",floorId:"tower"});expect(tower.stale).toBe(true);expect(tower.state.liftFloorOverrides).toEqual([{liftId:"cargo-lift",floorId:"tower"}]);expect(tower.dto.shapes.some(x=>x.kind==="lift")).toBe(false);
  const atTower=await apply(3,{kind:"send",floorId:"tower",camera:null});expect(atTower.dto.shapes.some(x=>x.kind==="lift")).toBe(true);expect(JSON.stringify(atTower.dto)).not.toContain("cargo-lift");expect(JSON.stringify(atTower.dto)).not.toContain("liftInitialFloorId");
  const received=await screen.evaluate(async({id,path})=>{const {subscribeProjection}=await import(path) as typeof import("../../src/app/projection-channel");return await new Promise<ProjectionDTO|null>(resolve=>{let stop:()=>void=()=>{};stop=subscribeProjection(id,d=>{if(d?.shapes.some(x=>x.kind==="lift")){resolve(d);queueMicrotask(stop);}});});},{id:channel,path:base+"app/projection-channel.ts"});expect(received?.shapes.some(x=>x.kind==="lift")).toBe(true);
  await screen.reload();await expect(screen.getByRole("img",{name:"Projected map"})).toBeVisible();const resumed=await publish(3);expect(resumed.shapes.some(x=>x.kind==="lift")).toBe(true);
  await apply(3,{kind:"hide",floorId:"basement",regionId:"basement-hall"});const hidden=await publish(3);expect(hidden.shapes.some(x=>x.kind==="lift"||x.kind==="shaft")).toBe(false);
  await publish(4);const water=screen.locator('[data-terrain-pattern="water"][data-liquid-surface-z]');await expect(water).toHaveAttribute("data-liquid-surface-z","-750");const flooded=await apply(4,{kind:"set-basin-depth",basinId:"reservoir",depthMm:1000});expect(flooded.stale).toBe(true);expect(flooded.state.basinDepthOverrides).toEqual([{basinId:"reservoir",depthMm:1000}]);await expect(water).toHaveAttribute("data-liquid-surface-z","0");expect(flooded.dto.shapes.find(x=>x.surface?.pattern==="water")?.shape.bounds.width).toBe(3000);await screen.reload();await expect(water).toHaveAttribute("data-liquid-surface-z","0");const drained=await apply(4,{kind:"set-basin-depth",basinId:"reservoir",depthMm:0});expect(drained.dto.shapes.some(x=>x.surface?.pattern==="water")).toBe(false);await expect(water).toHaveCount(0);await expect(screen.locator('[data-terrain-pattern="magma"][data-liquid-surface-z]')).toHaveCount(1);
  await publish(5);const riser=screen.locator("[data-riser-end]");await expect(riser).toHaveAttribute("data-riser-end","end");const revocation=await apply(5,{kind:"hide",floorId:"middle",regionId:"middle-hall"});expect(revocation.stale).toBe(true);expect(revocation.dto.shapes.some(x=>x.riserEnds)).toBe(false);await expect(riser).toHaveCount(0);await screen.reload();await expect(riser).toHaveCount(0);await apply(5,{kind:"reveal",floorId:"middle",regionId:"middle-hall"});await expect(riser).toHaveAttribute("data-riser-end","end");const otherEnd=await apply(5,{kind:"send",floorId:"upper",camera:null});expect(otherEnd.dto.shapes.find(x=>x.kind==="conduit")?.riserEnds).toEqual(["start"]);expect(JSON.stringify(otherEnd.dto)).not.toContain("sleeve-middle");await expect(riser).toHaveAttribute("data-riser-end","start");
  await publish(6);const valve=screen.locator('[data-mechanism="valve"]');await expect(valve).toHaveAttribute("data-mechanism-state","closed");const openedValve=await apply(6,{kind:"set-mechanism-state",mechanismId:"device-valve",state:"open"});expect(openedValve.stale).toBe(true);expect(openedValve.state.mechanismOverrides).toEqual([{mechanismId:"device-valve",state:"open"}]);await expect(valve).toHaveAttribute("data-mechanism-state","open");await screen.reload();await expect(valve).toHaveAttribute("data-mechanism-state","open");await apply(6,{kind:"set-mechanism-state",mechanismId:"device-trap",state:"triggered"});await expect(screen.locator('[data-mechanism="trap"]')).toHaveCount(0);await apply(6,{kind:"hide",floorId:"ground",regionId:"workshop"});await expect(valve).toHaveCount(0);
  await publish(7);const rotating=screen.locator('[data-bridge-motion="rotate"] [data-bridge-deck]'),sliding=screen.locator('[data-bridge-motion="translate"] [data-bridge-deck]');await expect(rotating).toHaveAttribute("transform","rotate(0)");const stored=await apply(7,{kind:"set-bridge",bridgeId:"swing-deck",stowed:true});expect(stored.stale).toBe(true);await expect(rotating).toHaveAttribute("transform","rotate(-90)");await apply(7,{kind:"set-bridge",bridgeId:"slide-deck",stowed:true});await expect(sliding).toHaveAttribute("transform","translate(0 -2000)");await screen.reload();await expect(rotating).toHaveAttribute("transform","rotate(-90)");await expect(sliding).toHaveAttribute("transform","translate(0 -2000)");await apply(7,{kind:"hide",floorId:"ground",regionId:"east"});await expect(rotating).toHaveCount(0);await expect(sliding).toHaveCount(0);
  await publish(8);const contours=screen.locator("[data-terrain-slope]");await expect(contours).toHaveCount(2);await expect(screen.locator('[data-natural-solid="stalactite"]')).toHaveCount(1);const hiddenGrove=await apply(8,{kind:"hide",floorId:"ground",regionId:"grove"});expect(hiddenGrove.dto.shapes.filter(x=>x.terrainSlope)).toHaveLength(1);await expect(contours).toHaveCount(1);await screen.reload();await expect(contours).toHaveCount(1);await apply(8,{kind:"reveal",floorId:"ground",regionId:"grove"});await expect(contours).toHaveCount(2);
  await publish(9);const portal=screen.locator('[data-arcane-motif="portal"]');await expect(portal).toHaveAttribute("data-arcane-state","latent");const activation=await apply(9,{kind:"set-arcane-state",effectId:"portal-gate",state:"active"});expect(activation.stale).toBe(true);expect(activation.state.arcaneOverrides).toEqual([{effectId:"portal-gate",state:"active"}]);await expect(portal).toHaveAttribute("data-arcane-state","active");await screen.reload();await expect(portal).toHaveAttribute("data-arcane-state","active");await apply(9,{kind:"set-arcane-state",effectId:"private-field",state:"active"});await expect(screen.locator('[data-arcane-motif="field"]')).toHaveCount(1);await apply(9,{kind:"hide",floorId:"ground",regionId:"sanctum"});await expect(portal).toHaveCount(0);
 }finally{await page.evaluate(()=>(window as unknown as {testDynamics:DynamicsHarness}).testDynamics.close());await screen.close();}
});
