import {describe,it,expect} from "vitest";
import {readPartyRoster} from "./party-roster";
import {keyValue,scopeValue} from "../../domain/character/validate";
import type {CharacterSummary,CharacterSession} from "../../domain/character/contracts";
describe("canonical local party roster",()=>{
 it("projects strict archive keys and reads only persisted copies in the requested session",async()=>{
  const rows:CharacterSummary[]=[{id:"caster",revision:"r1",name:"Synthetic caster",digest:"one",origin:"native",warnings:0},{id:"caster",revision:"r2",name:"Later revision",digest:"two",origin:"native",warnings:0}];
  const scope={id:"caster",revision:"r1",sessionId:"local"};
  const state:CharacterSession={scope,digest:"one",version:2,hp:{max:35,current:22,temp:0},resources:[],inventory:{},conditions:[],notes:""};
  const calls:string[]=[];
  const result=await readPartyRoster({list:async()=>rows,listSessions:async raw=>{const key=keyValue(raw);return key.revision==="r1"?[scope]:[{id:key.id,revision:key.revision,sessionId:"other"}];},getSession:async raw=>{calls.push(JSON.stringify(scopeValue(raw)));return state;}},"local");
  expect(result).toEqual([{key:{id:"caster",revision:"r1"},name:"Synthetic caster",state}]);expect(calls).toEqual([JSON.stringify(scope)]);
 });
 it("prefers the atomic canonical party API without reopening copies",async()=>{
  const scope={id:"caster",revision:"r1",sessionId:"local"};
  const summary:CharacterSummary={id:scope.id,revision:scope.revision,name:"Synthetic",digest:"one",origin:"native",warnings:0};
  const state:CharacterSession={scope,digest:"one",version:2,hp:{max:35,current:22,temp:0},resources:[],inventory:{},conditions:[],notes:""};
  const unexpected=async()=>{throw Error("Unexpected fallback");};
  const result=await readPartyRoster({list:unexpected,listSessions:unexpected,getSession:unexpected,readParty:async id=>{expect(id).toBe("local");return [{summary,state}];}},"local");
  expect(result).toEqual([{key:{id:"caster",revision:"r1"},name:"Synthetic",state}]);
 });
 it("rejects mismatched revisions rather than showing the wrong actor",async()=>{
  const scope={id:"caster",revision:"r1",sessionId:"local"};
  const row:CharacterSummary={id:scope.id,revision:scope.revision,name:"Synthetic",digest:"one",origin:"native",warnings:0};
  const state:CharacterSession={scope,digest:"changed",version:2,hp:{max:35,current:22,temp:0},resources:[],inventory:{},conditions:[],notes:""};
  await expect(readPartyRoster({list:async()=>[row],listSessions:async()=>[scope],getSession:async()=>state},"local")).rejects.toThrow("refresh the roster");
 });
});
