import {describe,it,expect} from "vitest";
import {ReferenceCache,ReferenceInterrupted} from "./reference-cache";
import {readAll} from "../../ui/character/LoadReference";
import type {DetailPage} from "../../domain/character/detail-read";
const deferred=<T,>()=>{let resolve!:(value:T)=>void,reject!:(reason:unknown)=>void;const promise=new Promise<T>((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject};};
describe("Mobile reference cache and paging",()=>{
 it("coalesces duplicate reads and serializes different reads",async()=>{
  const cache=new ReferenceCache<string>(),first=deferred<string>();let calls=0;
  const a=cache.read("a",()=>{calls++;return first.promise;});
  const b=cache.read("a",()=>{throw Error("Duplicate");});
  const c=cache.read("b",async()=>{calls++;return "B";});
  expect(a).toBe(b);await Promise.resolve();await Promise.resolve();expect(calls).toBe(1);
  first.resolve("A");expect(await a).toBe("A");expect(await b).toBe("A");expect(await c).toBe("B");
  expect(await cache.read("a",async()=>{throw Error("Already cached");})).toBe("A");expect(calls).toBe(2);
 });
 it("does not commit in-flight data after authorization or revision changes",async()=>{
  const cache=new ReferenceCache<string>(),pending=deferred<string>();let valid=true;
  const a=cache.read("current",()=>pending.promise,()=>valid);const result=expect(a).rejects.toThrow("no longer available");
  await Promise.resolve();await Promise.resolve();valid=false;pending.resolve("old");await result;
  valid=true;expect(await cache.read("current",async()=>"new",()=>valid)).toBe("new");
  const next=deferred<string>(),b=cache.read("portrait",()=>next.promise);const rejected=expect(b).rejects.toThrow("no longer available");
  await Promise.resolve();await Promise.resolve();cache.clear();next.resolve("former character");await rejected;
  expect(await cache.read("portrait",async()=>"new character")).toBe("new character");
 });
 it("distinguishes a paused read from a real transport failure",async()=>{
  const cache=new ReferenceCache<string>(),pending=deferred<string>();let valid=true;
  const read=cache.read("catalogue",()=>pending.promise,()=>valid);const rejected=expect(read).rejects.toBeInstanceOf(ReferenceInterrupted);
  await Promise.resolve();await Promise.resolve();valid=false;pending.reject(Error("Transport interrupted"));await rejected;
  valid=true;expect(await cache.read("catalogue",async()=>"ready",()=>valid)).toBe("ready");
  await expect(cache.read("broken",async()=>{throw Error("Real outage");},()=>valid)).rejects.toThrow("Real outage");
 });
 it("bounds storage and retries failures instead of caching them",async()=>{
  const cache=new ReferenceCache<string>(100,2,2);
  await cache.read("a",async()=>"x".repeat(40));await cache.read("b",async()=>"y".repeat(40));
  expect(await cache.read("a",async()=>"fresh")).toBe("fresh");
  await expect(cache.read("bad",async()=>{throw Error("temporary");})).rejects.toThrow("temporary");
  expect(await cache.read("bad",async()=>"retry")).toBe("retry");
 });
 it("does not request the next page after a disclosure closes",async()=>{
  let open=true,count=0;
  await expect(readAll({target:"entry",id:"entry"},"description",async request=>{count++;open=false;return {version:1,request,name:"Reference",nextOffset:4,description:"abcd"} as DetailPage;},()=>open)).rejects.toThrow("Reference closed");
  expect(count).toBe(1);
 });
});
