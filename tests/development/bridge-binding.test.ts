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
