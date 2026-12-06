import {readFileSync} from "node:fs";
import {describe,expect,it} from "vitest";
import type {LiveService} from "../../domain/live/contracts";
import {LIMITS} from "../../domain/adventure/contracts";
import {createPublishedImageLoader,publishedRaster,supportsPublishedImages} from "./published-assets";

const png=Uint8Array.from(readFileSync(new URL("../../../fixtures/iteration-a/lantern-vault/assets/copper-seal.png",import.meta.url)));
const fixture=(asset:(sid:string,id:string,uid:string)=>Promise<Uint8Array>,uid="guest")=>({transport:"lan",identity:async()=>({uid,anonymous:true}),tools:{native:true,asset}} as unknown as LiveService);
describe("explicit native LAN published image loader",()=>{
 it("validates the actual public PNG and returns its exact bytes",async()=>{
  const blob=await publishedRaster(png,"image/png");
  expect(blob.type).toBe("image/png");expect(new Uint8Array(await blob.arrayBuffer())).toEqual(png);
 });
 it("rejects SVG, false declared MIME, malformed PNG and excess bytes",async()=>{
  await expect(publishedRaster(new TextEncoder().encode("<svg/>"))).rejects.toThrow();
  await expect(publishedRaster(png,"image/jpeg")).rejects.toThrow();
  await expect(publishedRaster(png.slice(0,50))).rejects.toThrow();
  await expect(publishedRaster(new Uint8Array(LIMITS.asset+1))).rejects.toThrow();
 });
 it("never dispatches the hosted diagnostic asset path",async()=>{
  let calls=0;
  const service={...fixture(async()=>{calls++;return png}),transport:undefined} as unknown as LiveService;
  expect(supportsPublishedImages(service)).toBe(false);
  await expect(createPublishedImageLoader(service,"session")("image","guest",()=>true)).rejects.toThrow();
  expect(calls).toBe(0);
 });
 it("never dispatches with a replaced UID",async()=>{
  let calls=0;
  await expect(createPublishedImageLoader(fixture(async()=>{calls++;return png},"other"),"session")("image","guest",()=>true)).rejects.toThrow();
  expect(calls).toBe(0);
 });
 it("rejects in-flight and queued revoked assets without a second RPC",async()=>{
  let calls=0,allowed=true;
  let entered!:()=>void,release!:(bytes:Uint8Array)=>void;
  const started=new Promise<void>(resolve=>{entered=resolve;}),pending=new Promise<Uint8Array>(resolve=>{release=resolve;});
  const load=createPublishedImageLoader(fixture(async(sid,id,uid)=>{expect([sid,id,uid]).toEqual(["session","first","guest"]);calls++;entered();return pending;}),"session");
  const results=Promise.allSettled([load("first","guest",()=>allowed),load("second","guest",()=>allowed)]);
  await started;allowed=false;release(png);
  expect((await results).map(x=>x.status)).toEqual(["rejected","rejected"]);expect(calls).toBe(1);
 });
 it("keeps the queue usable after a failed authorized request",async()=>{
  let calls=0;
  const load=createPublishedImageLoader(fixture(async()=>{if(++calls===1)throw Error("denied");return png;}),"session");
  await expect(load("image","guest",()=>true)).rejects.toThrow();
  expect((await load("image","guest",()=>true)).type).toBe("image/png");
 });
});
