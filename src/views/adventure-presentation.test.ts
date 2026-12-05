import { describe, expect, it } from "vitest";
import type { Adventure, NativeStore, ReaderState } from "../domain/adventure/contracts";
import { orderedPositions, resolvePosition, samePosition, sectionAt, hitRoute, shortText } from "./adventure-presentation";
import { pendingWrites, writeState } from "./reader-state";
const adventure: Adventure = { manifest: { format:"session-companion-adventure",schemaVersion:1,id:"vault",revision:"r1",title:"Vault",summary:"",chapters:[],entities:[],assets:[] }, chapters:[
 {id:"arrival",title:"Arrival",sections:[{id:"gate",title:"Gate",level:1,visibility:"private",blocks:[]},{id:"keeper",title:"Keeper",level:2,visibility:"private",blocks:[]}]},
 {id:"exit",title:"Exit",sections:[{id:"gate",title:"Exit gate",level:1,visibility:"public",blocks:[]}]}
], entities:[],assets:[] };
const key={id:"vault",revision:"r1"};
const route={page:"reader" as const,...key};
const first={chapterId:"arrival",sectionId:"gate"},second={chapterId:"arrival",sectionId:"keeper"},third={chapterId:"exit",sectionId:"gate"};
const state=(position:ReaderState["position"]):ReaderState=>({position,bookmarks:[]});
describe("Reader stable presentation and state write ordering",()=>{
 it("resolves explicit deep links and persisted revision position without guessing invalid targets",()=>{
  expect(orderedPositions(adventure)).toEqual([first,second,third]);
  expect(resolvePosition(adventure,state(null),route)).toEqual(first);
  expect(resolvePosition(adventure,state(third),route)).toEqual(third);
  expect(resolvePosition(adventure,state(third),{...route,...second})).toEqual(second);
  expect(resolvePosition(adventure,state(third),{...route,chapterId:"missing",sectionId:"gate"})).toBeNull();
  expect(sectionAt(adventure,third)?.section.title).toBe("Exit gate");
  expect(samePosition(first,third)).toBe(false);
 });
 it("constructs exact stable search target routes and bounds previews without splitting Unicode",()=>{
  expect(hitRoute(key,{kind:"section",title:"Gate",excerpt:"",score:1,...third})).toEqual({...route,...third});
  expect(hitRoute(key,{kind:"entity",title:"Keeper",excerpt:"",score:1,entity:{id:"keeper",type:"npc"}})).toEqual({page:"reference",...key,entityType:"npc",entityId:"keeper"});
  expect(hitRoute(key,{kind:"section",title:"Missing",excerpt:"",score:1})).toBeNull();
  expect(shortText("a😀b",2)).toBe("a😀…");
 });
 it("serializes A→B→A even across remount and waits for pending state before resume",async()=>{
  const store={} as NativeStore;
  let release:()=>void=()=>undefined;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  const calls:string[]=[];
  const one=writeState(store,key,async()=>{calls.push("A");await gate;return state(first);});
  const two=writeState(store,key,async()=>{calls.push("B");return state(second);});
  const three=writeState(store,key,async()=>{calls.push("A");return state(first);});
  await Promise.resolve();expect(calls).toEqual(["A"]);
  release();await pendingWrites(store,key);
  expect(calls).toEqual(["A","B","A"]);expect(await three).toEqual(state(first));await one;await two;
 });
 it("continues after rejected writes and keeps revisions independent",async()=>{
  const store={} as NativeStore;
  const failed=writeState(store,key,async()=>{throw new Error("quota");});
  const rejected=expect(failed).rejects.toThrow("quota");
  const next=writeState(store,key,async()=>state(second));
  const other=writeState(store,{...key,revision:"r2"},async()=>state(third));
  expect(await other).toEqual(state(third));await rejected;expect(await next).toEqual(state(second));
  await pendingWrites(store,key);
 });
});
