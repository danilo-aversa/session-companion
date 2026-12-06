import {describe,it,expect} from "vitest";
import {parseManifest,parseBackup,MANIFEST_BYTES,readJsonFile} from "../../src/domain/manifest";
import {readRoute} from "../../src/app/router";
const item={schemaVersion:1,id:"test_1",title:"Synthetic",summary:"Description"};
const backup=(adventures:unknown[])=>JSON.stringify({schemaVersion:1,kind:"session-companion-backup",adventures});
describe("Foundation manifest",()=>{
  it("parses exact v1",()=>expect(parseManifest(JSON.stringify(item))).toEqual(item));
  it.each(["{", "null", "[]", JSON.stringify({...item,schemaVersion:2}),JSON.stringify({...item,id:"../bad"}),JSON.stringify({...item,title:" "}),JSON.stringify({...item,script:"alert(1)"}),JSON.stringify({...item,summary:"é".repeat(MANIFEST_BYTES)})])("rejects malformed or oversized input",value=>expect(()=>parseManifest(value)).toThrow());
  it("keeps script-like text inert in the model",()=>expect(parseManifest(JSON.stringify({...item,summary:"<script>alert(1)</script>"})).summary).toBe("<script>alert(1)</script>"));
  it("rejects duplicate IDs in restore",()=>expect(()=>parseBackup(backup([item,item]))).toThrow());
  it("rejects whole backup on invalid entry",()=>expect(()=>parseBackup(backup([item,{...item,id:""}]))).toThrow());
  it("allows empty backup",()=>expect(parseBackup(backup([])).adventures).toEqual([]));
  it("routes direct entry and malformed paths",()=>{expect(readRoute("#/library/test_1")).toEqual({page:"detail",id:"test_1"});expect(readRoute("#/library/../")).toEqual({page:"library"});});
});

describe("Unicode JSON Schema parity",()=>{
  it.each([128,129,256])("accepts %i Unicode code points in manifest and backup",n=>{const a={...item,title:"😀".repeat(n)};expect(parseManifest(JSON.stringify(a))).toEqual(a);expect(parseBackup(backup([a])).adventures).toEqual([a]);});
  it("rejects 257 Unicode code points in either format",()=>{const a={...item,title:"😀".repeat(257)};expect(()=>parseManifest(JSON.stringify(a))).toThrow();expect(()=>parseBackup(backup([a]))).toThrow();});
});

describe("strict UTF-8 file decoding",()=>{
  const file=(bytes:Uint8Array)=>({size:bytes.byteLength,arrayBuffer:async()=>bytes.slice().buffer as ArrayBuffer});
  it("rejects malformed UTF-8 before parsing",async()=>{await expect(readJsonFile(file(new Uint8Array([0xc3,0x28])),MANIFEST_BYTES)).rejects.toThrow("Invalid UTF-8");});
  it("accepts BOM and an intentionally encoded replacement character",async()=>{const text=JSON.stringify({...item,title:"Unicode �"});const bytes=new TextEncoder().encode("\ufeff"+text);expect(await readJsonFile(file(bytes),MANIFEST_BYTES)).toBe(text);});
  it("rejects oversize before reading",async()=>{await expect(readJsonFile({size:MANIFEST_BYTES+1,arrayBuffer:async()=>{throw Error("must not read")}},MANIFEST_BYTES)).rejects.toThrow("size limit");});
});
