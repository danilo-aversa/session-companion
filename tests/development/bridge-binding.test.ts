import {describe,it,expect} from "vitest";
import {resolveBridgeBindings} from "../../src/domain/map/bridge-binding";
import {validateInteractionDocument} from "../../src/domain/session-tools/validate";
import {initialToolSession,transition,validateCommand} from "../../src/domain/session-tools/engine";
import {initialMapState} from "../../src/domain/map/state";
import {regionKey} from "../../src/domain/map/contracts";
import {projectMap} from "../../src/domain/map/projection";
import {connectionAvailable} from "../../src/domain/map/bridge-motion";
import {validateMap} from "../../src/domain/map/geometry";
import type {Adventure} from "../../src/domain/adventure/contracts";
import type {ToolContext} from "../../src/domain/session-tools/contracts";
import {readFileSync} from "node:fs";
const recipe=JSON.parse(readFileSync("examples/construction/mobile-bridges.recipe.json","utf8"));
const raw=JSON.parse(readFileSync("examples/construction/mobile-bridges.interactions.json","utf8"));
const map=validateMap({schemaVersion:2,id:recipe.id,title:recipe.title,gridMm:recipe.gridMm,floors:recipe.floors,connections:recipe.connections});
const manifest={id:"test-adventure",revision:"r1"} as Adventure["manifest"];
const adventure:Adventure={manifest,maps:[map],chapters:[],entities:[],assets:[]};
adventure.interactions=validateInteractionDocument(raw,adventure);
const c:ToolContext={adventure,sourceDigest:"a".repeat(64),sessionId:"session"};
const scope={id:manifest.id,revision:manifest.revision,mapId:map.id,sessionId:c.sessionId};
const draft={...initialMapState(scope,map),blackout:false,revealed:map.floors[0]!.regions.map(r=>regionKey("ground",r.id)),stowedBridges:["retract-deck"]};
const bindings=adventure.interactions.bridgeBindings!;
describe("B06 bound moving bridges",()=>{
 it("rejects missing targets, non-boolean variables and duplicate authority",()=>{
  for(const patch of [{elementId:"missing"},{variableId:"missing"},{stowedWhen:1}]){const bad=structuredClone(raw);Object.assign(bad.bridgeBindings[0],patch);expect(()=>validateInteractionDocument(bad,adventure)).toThrow();}
  const bad=structuredClone(raw);bad.bridgeBindings.push(bad.bridgeBindings[0]);expect(()=>validateInteractionDocument(bad,adventure)).toThrow();
  const counter=structuredClone(raw);counter.variables=[{id:"bridge-deployed",label:"Counter",kind:"integer",min:0,max:1,initial:0}];counter.actions=[];expect(()=>validateInteractionDocument(counter,adventure)).toThrow();
 });
 it("derives motion and accessibility from the confirmed tool transition without mutating map state",()=>{
  const initial=initialToolSession(c),before=resolveBridgeBindings(draft,bindings,initial,c.sourceDigest);
  expect(before.ready).toBe(true);expect(before.state.stowedBridges).toEqual(["draw-deck","retract-deck"]);
  const cmd=validateCommand({schemaVersion:1,requestId:"req",expectedVersion:0,action:{kind:"trigger",actionId:"lower",override:false}},adventure);
  const next=transition(c,initial,cmd,null,1000);expect(next.kind).toBe("applied");
  const after=resolveBridgeBindings(draft,bindings,next.state,c.sourceDigest);
  expect(after.state.stowedBridges).toEqual(["retract-deck"]);expect(draft.stowedBridges).toEqual(["retract-deck"]);
  const link=map.connections.find(x=>x.elementId==="draw-deck")!;expect(connectionAvailable(map,before.state,link)).toBe(false);expect(connectionAvailable(map,after.state,link)).toBe(true);
  if(next.kind!=="applied")throw Error("transition not applied");
  const undo=transition(c,next.state,validateCommand({schemaVersion:1,requestId:"undo",expectedVersion:next.state.version,action:{kind:"undo"}},adventure),next.undo,1001);
  expect(resolveBridgeBindings(draft,bindings,undo.state,c.sourceDigest).state.stowedBridges).toEqual(before.state.stowedBridges);
 });
 it("never trusts absent, archived or wrong-scope state",()=>{
  const initial=initialToolSession(c);
  for(const state of [null,{...initial,archived:true},{...initial,sourceDigest:"b".repeat(64)},{...initial,scope:{...initial.scope,sessionId:"other"}}]){
   const view=resolveBridgeBindings(draft,bindings,state,c.sourceDigest);expect(view.ready).toBe(false);expect(view.state.stowedBridges).toContain("draw-deck");
  }
  expect(resolveBridgeBindings(draft,[],null,c.sourceDigest).state).toBe(draft);
 });
 it("does not serialize private binding metadata",()=>{
  const view=resolveBridgeBindings(draft,bindings,initialToolSession(c),c.sourceDigest);
  const dto=projectMap(map,{...view.state,revealed:[],blackout:false});
  expect(dto.shapes).toEqual([]);expect(JSON.stringify(dto)).not.toContain("bridge-deployed");
  const visible=projectMap(map,view.state);expect(visible.shapes.some(s=>s.kind==="bridge"&&s.bridgeStowed)).toBe(true);expect(JSON.stringify(visible)).not.toContain("bridge-deployed");expect(JSON.stringify(visible)).not.toContain("draw-deck");
 });
});


import {resolveMapBindings,isBoundMapAction} from "../../src/domain/map/map-binding";
import {validateMapState,reduceMapState} from "../../src/domain/map/state";
import type {MapDocument} from "../../src/domain/map/contracts";
// @ts-expect-error JavaScript authoring facade has no TS declaration.
import {compileConstruction} from "../../src/domain/map/construction-runtime.mjs";
const dynamicMaps:MapDocument[]=["moving-barriers","hatch","moving-lift"].map(name=>compileConstruction(JSON.parse(readFileSync("examples/construction/"+name+".recipe.json","utf8"))));
const dynamicRaw=JSON.parse(readFileSync("examples/construction/dynamic-map.interactions.json","utf8"));
const dynamicAdventure:Adventure={manifest,maps:dynamicMaps,chapters:[],entities:[],assets:[]};dynamicAdventure.interactions=validateInteractionDocument(dynamicRaw,dynamicAdventure);
const dynContext:ToolContext={adventure:dynamicAdventure,sourceDigest:c.sourceDigest,sessionId:c.sessionId};
describe("B06 map bindings",()=>{
 it("rejects mismatched target or variable and duplicate authority",()=>{for(const patch of [{elementId:"missing"},{property:"hatch-open"},{variableId:"lift-stop"}]){const bad=structuredClone(dynamicRaw);Object.assign(bad.mapBindings[0],patch);expect(()=>validateInteractionDocument(bad,dynamicAdventure)).toThrow();}const bad=structuredClone(dynamicRaw);bad.mapBindings.push(bad.mapBindings[0]);expect(()=>validateInteractionDocument(bad,dynamicAdventure)).toThrow();});
 it("atomically derives door lock/open, hatch and lift from a single confirmed tool commit",()=>{
  const before=initialToolSession(dynContext),cmd=validateCommand({schemaVersion:1,requestId:"req-dynamic",expectedVersion:0,action:{kind:"trigger",actionId:"unlock-all",override:false}},dynamicAdventure),next=transition(dynContext,before,cmd,null,1000);expect(next.kind).toBe("applied");
  const bindings=dynamicAdventure.interactions!.mapBindings!;
  for(const [i,map] of dynamicMaps.entries()){let draft=initialMapState({...scope,mapId:map.id},map);for(const floor of map.floors)for(const region of floor.regions)draft=reduceMapState(draft,map,{kind:"reveal",floorId:floor.id,regionId:region.id});draft=reduceMapState(draft,map,{kind:"blackout",value:false});const original=JSON.stringify(draft),initial=resolveMapBindings(map,draft,[],bindings,before,c.sourceDigest),resolved=resolveMapBindings(map,draft,[],bindings,next.state,c.sourceDigest);expect(initial.ready&&resolved.ready).toBe(true);expect(JSON.stringify(draft)).toBe(original);expect(()=>validateMapState(resolved.state,draft.scope,map)).not.toThrow();const missing=resolveMapBindings(map,draft,[],bindings,null,c.sourceDigest);expect(missing.ready).toBe(false);expect(projectMap(map,{...missing.state,blackout:true}).shapes).toEqual([]);
   if(i===0){expect(resolved.state.openDoors).toContain("door-a-b");expect(resolved.state.lockOverrides).toContain("door-a-b");expect(isBoundMapAction({kind:"set-door-lock",doorId:"door-a-b",locked:true},resolved.boundIds)).toBe(true);expect(isBoundMapAction({kind:"set-door-discovery",doorId:"door-a-b",discovered:true},resolved.boundIds)).toBe(false);expect(projectMap(map,resolved.state).shapes.some(x=>x.variant==="sliding-wall")).toBe(false);}
   if(i===1){expect(resolved.state.hatchOverrides).toEqual(["upper-aperture"]);expect(isBoundMapAction({kind:"set-hatch",hatchId:"upper-aperture",open:false},resolved.boundIds)).toBe(true);}
   if(i===2){expect(resolved.state.liftOverrides).toEqual(["lift"]);expect(isBoundMapAction({kind:"set-lift",liftId:"lift",stop:"lower"},resolved.boundIds)).toBe(true);}
   expect(JSON.stringify(projectMap(map,resolved.state))).not.toContain("mapBindings");
  }
 });
});


describe("multi-stop lift bindings",()=>{it("derives a single cabin floor from a confirmed enum; rejects unknown floors",()=>{
 const map=compileConstruction(JSON.parse(readFileSync("examples/construction/multi-stop-lift.recipe.json","utf8"))) as MapDocument;
 const a:Adventure={manifest,maps:[map],chapters:[],entities:[],assets:[]};const raw={schemaVersion:1,variables:[{id:"cargo-stop",label:"Cabin",kind:"enum",values:["basement","ground","gallery","tower"],initial:"ground"}],actions:[{id:"raise",label:"Raise",effects:[{op:"set",variableId:"cargo-stop",value:"tower"}]}],utilities:[],mapBindings:[{mapId:map.id,floorId:"basement",elementId:"cargo-lift",variableId:"cargo-stop",property:"lift-floor"}]};a.interactions=validateInteractionDocument(raw,a);const ctx:ToolContext={adventure:a,sourceDigest:c.sourceDigest,sessionId:c.sessionId};const draft=initialMapState({...scope,mapId:map.id},map),first=initialToolSession(ctx),next=transition(ctx,first,validateCommand({schemaVersion:1,requestId:"multi-lift",expectedVersion:0,action:{kind:"trigger",actionId:"raise",override:false}},a),null,1000);expect(next.kind).toBe("applied");const bindings=a.interactions.mapBindings!,view=resolveMapBindings(map,draft,[],bindings,next.state,c.sourceDigest);expect(view.ready).toBe(true);expect(view.state.liftFloorOverrides).toEqual([{liftId:"cargo-lift",floorId:"tower"}]);expect(draft.liftFloorOverrides).toBeUndefined();expect(isBoundMapAction({kind:"set-lift-floor",liftId:"cargo-lift",floorId:"gallery"},view.boundIds)).toBe(true);expect(resolveMapBindings(map,draft,[],bindings,null,c.sourceDigest).ready).toBe(false);expect(()=>validateMapState(view.state,draft.scope,map)).not.toThrow();const bad=structuredClone(raw);bad.variables[0]!.values.push("missing");expect(()=>validateInteractionDocument(bad,a)).toThrow();
});});


describe("liquid basin bindings",()=>{it("uses the same bounded integer variable for visible depth and private state",()=>{
 const map=compileConstruction(JSON.parse(readFileSync("examples/construction/liquid-basins.recipe.json","utf8"))) as MapDocument,a:Adventure={manifest,maps:[map],chapters:[],entities:[],assets:[]};const raw={schemaVersion:1,variables:[{id:"reservoir-depth",label:"Depth",kind:"integer",min:0,max:1500,initial:250}],actions:[{id:"fill",label:"Fill",effects:[{op:"set",variableId:"reservoir-depth",value:1500}]}],utilities:[],mapBindings:[{mapId:map.id,floorId:"ground",elementId:"reservoir",variableId:"reservoir-depth",property:"basin-depth"}]};a.interactions=validateInteractionDocument(raw,a);const ctx:ToolContext={adventure:a,sourceDigest:c.sourceDigest,sessionId:c.sessionId};let draft=initialMapState({...scope,mapId:map.id},map);draft=reduceMapState(draft,map,{kind:"reveal",floorId:"ground",regionId:"hall"});draft=reduceMapState(draft,map,{kind:"blackout",value:false});const first=initialToolSession(ctx),next=transition(ctx,first,validateCommand({schemaVersion:1,requestId:"fill-basin",expectedVersion:0,action:{kind:"trigger",actionId:"fill",override:false}},a),null,1000);expect(next.kind).toBe("applied");const bindings=a.interactions.mapBindings!,view=resolveMapBindings(map,draft,[],bindings,next.state,c.sourceDigest);expect(view.ready).toBe(true);expect(view.state.basinDepthOverrides).toEqual([{basinId:"reservoir",depthMm:1500}]);expect(draft.basinDepthOverrides).toBeUndefined();expect(isBoundMapAction({kind:"set-basin-depth",basinId:"reservoir",depthMm:0},view.boundIds)).toBe(true);const dto=projectMap(map,view.state);expect(dto.shapes.find(s=>s.surface?.pattern==="water")?.shape.bounds.width).toBe(4000);expect(JSON.stringify(dto)).not.toContain("reservoir-depth");expect(resolveMapBindings(map,draft,[],bindings,null,c.sourceDigest).ready).toBe(false);const bad=structuredClone(raw);bad.variables[0]!.max=1501;expect(()=>validateInteractionDocument(bad,a)).toThrow();
});});


describe("typed mechanism bindings",()=>{it("projects confirmed compound valve/pump state without writing draft overrides",()=>{
 const map=compileConstruction(JSON.parse(readFileSync("examples/construction/mechanism-states.recipe.json","utf8"))) as MapDocument,a:Adventure={manifest,maps:[map],chapters:[],entities:[],assets:[]};const raw=JSON.parse(readFileSync("examples/construction/mechanism-states.interactions.json","utf8"));a.interactions=validateInteractionDocument(raw,a);const ctx:ToolContext={adventure:a,sourceDigest:c.sourceDigest,sessionId:c.sessionId};let draft=initialMapState({...scope,mapId:map.id},map);draft=reduceMapState(draft,map,{kind:"reveal",floorId:"ground",regionId:"workshop"});draft=reduceMapState(draft,map,{kind:"blackout",value:false});const first=initialToolSession(ctx),next=transition(ctx,first,validateCommand({schemaVersion:1,requestId:"start-flow",expectedVersion:0,action:{kind:"trigger",actionId:"start-flow",override:false}},a),null,1000);expect(next.kind).toBe("applied");const bindings=a.interactions.mapBindings!,view=resolveMapBindings(map,draft,[],bindings,next.state,c.sourceDigest);expect(view.ready).toBe(true);expect(draft.mechanismOverrides).toBeUndefined();expect(view.state.mechanismOverrides).toEqual([{mechanismId:"device-pump",state:"on"},{mechanismId:"device-valve",state:"open"}]);expect(isBoundMapAction({kind:"set-mechanism-state",mechanismId:"device-valve",state:"closed"},view.boundIds)).toBe(true);expect(projectMap(map,view.state).shapes.find(s=>s.variant==="valve")?.mechanismState).toBe("open");expect(resolveMapBindings(map,draft,[],bindings,null,c.sourceDigest).ready).toBe(false);const bad=structuredClone(raw);bad.variables[0].values.push("fault");expect(()=>validateInteractionDocument(bad,a)).toThrow();
});});


describe("arcane state binding",()=>{it("projects confirmed portal state without a second writable map authority",()=>{
 const map=compileConstruction(JSON.parse(readFileSync("examples/construction/arcane-fields.recipe.json","utf8"))) as MapDocument,a:Adventure={manifest,maps:[map],chapters:[],entities:[],assets:[]};const raw=JSON.parse(readFileSync("examples/construction/arcane-fields.interactions.json","utf8"));a.interactions=validateInteractionDocument(raw,a);const ctx:ToolContext={adventure:a,sourceDigest:c.sourceDigest,sessionId:c.sessionId};let draft=initialMapState({...scope,mapId:map.id},map);draft=reduceMapState(draft,map,{kind:"reveal",floorId:"ground",regionId:"sanctum"});draft=reduceMapState(draft,map,{kind:"blackout",value:false});const first=initialToolSession(ctx),next=transition(ctx,first,validateCommand({schemaVersion:1,requestId:"activate-portal",expectedVersion:0,action:{kind:"trigger",actionId:"activate-portal",override:false}},a),null,1000);expect(next.kind).toBe("applied");const bindings=a.interactions.mapBindings!,view=resolveMapBindings(map,draft,[],bindings,next.state,c.sourceDigest);expect(view.ready).toBe(true);expect(draft.arcaneOverrides).toBeUndefined();expect(view.state.arcaneOverrides).toEqual([{effectId:"portal-gate",state:"active"}]);expect(isBoundMapAction({kind:"set-arcane-state",effectId:"portal-gate",state:"latent"},view.boundIds)).toBe(true);expect(projectMap(map,view.state).shapes.find(s=>s.arcaneMotif?.kind==="portal")?.arcaneEffect?.state).toBe("active");expect(resolveMapBindings(map,draft,[],bindings,null,c.sourceDigest).ready).toBe(false);const bad=structuredClone(raw);bad.variables[0].values.push("broken");expect(()=>validateInteractionDocument(bad,a)).toThrow();
});});
