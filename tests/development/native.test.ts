import {describe,it,expect} from "vitest";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {validatePackage,validatePackageBytes} from "../../src/domain/adventure/package";
import {unzip,writeZip,digestBytes} from "../../src/domain/adventure/zip";
import {createReaderIndex,publicContent,validateReaderState} from "../../src/domain/adventure/reader";
import {makeNativeBackup,parseNativeBackup,summarize} from "../../src/domain/adventure/backup";
import {nativeHash,readNativeRoute} from "../../src/app/native-router";
import {LIMITS} from "../../src/domain/adventure/contracts";
const fixture=()=>readFile("fixtures/iteration-a/lantern-vault.scadventure");
const file=(bytes:Uint8Array)=>({size:bytes.length,arrayBuffer:async()=>Uint8Array.from(bytes).buffer});
const enc=new TextEncoder(),dec=new TextDecoder();
async function mutate(fn:(m:Map<string,Uint8Array>)=>void){const m=await unzip(Uint8Array.from(await fixture()));fn(m);return writeZip(m);}
describe("Iteration A native adventure",()=>{
 it("validates the committed original binary with exact digest and asset",async()=>{
  const bytes=await fixture();const p=await validatePackageBytes(bytes);
  expect(p.digest).toBe(createHash("sha256").update(bytes).digest("hex"));expect(Buffer.from(p.bytes)).toEqual(bytes);
  expect(p.adventure.chapters.map(c=>c.id)).toEqual(["arrival","vault"]);
  expect(p.adventure.entities).toHaveLength(7);expect(p.adventure.assets[0]?.id).toBe("copper-seal");
  expect(p.adventure.chapters.flatMap(c=>c.sections.flatMap(s=>s.blocks)).map(x=>x.kind)).toContain("table");
 });
 it("validates exact subview bytes, never the backing Buffer allocation",async()=>{const bytes=await fixture();const padded=Buffer.concat([Buffer.from("prefix"),bytes,Buffer.from("suffix")]);expect(await digestBytes(padded.subarray(6,6+bytes.length))).toBe(createHash("sha256").update(bytes).digest("hex"));expect((await validatePackageBytes(padded.subarray(6,6+bytes.length))).digest).toBe(createHash("sha256").update(bytes).digest("hex"));});
 it("rejects oversized file before read",async()=>{let called=false;await expect(validatePackage({size:LIMITS.archive+1,arrayBuffer:async()=>{called=true;return new ArrayBuffer(0);}})).rejects.toMatchObject({diagnostic:{code:"LIMIT"}});expect(called).toBe(false);});
 it("rejects duplicate JSON keys including escaped alias",async()=>{const bytes=await mutate(m=>{const s=dec.decode(m.get("manifest.json"));m.set("manifest.json",enc.encode(s.replace('"schemaVersion": 1','"schemaVersion": 1, "\\u0073chemaVersion": 1')));});await expect(validatePackageBytes(bytes)).rejects.toMatchObject({diagnostic:{code:"JSON_DUPLICATE"}});});
 it.each([["broken reference","[missing](entity:npc/absent)","REFERENCE"],["remote image","![x](https://example.invalid/x.png)","ASSET_URL"],["active HTML","<script>alert(1)</script>","HTML"],["unsafe link","[x](javascript:alert)","LINK_URL"],["public secret",":::secret public\nno\n:::","PRIVACY"]])("rejects %s with source diagnostic",async(_label,body,code)=>{const bytes=await mutate(m=>m.set("chapters/arrival.md",enc.encode("# Shore {#shore}\n\n"+body)));await expect(validatePackageBytes(bytes)).rejects.toMatchObject({diagnostic:{code,path:"chapters/arrival.md",line:expect.any(Number)}});});
 it("rejects undeclared files and malformed UTF-8",async()=>{await expect(validatePackageBytes(await mutate(m=>m.set("active.js",enc.encode("not executed"))))).rejects.toMatchObject({diagnostic:{code:"UNDECLARED_FILE"}});await expect(validatePackageBytes(await mutate(m=>m.set("chapters/arrival.md",new Uint8Array([0xc3,0x28]))))).rejects.toMatchObject({diagnostic:{code:"UTF8"}});});
 it("does not silently discard fenced preamble",async()=>{const bytes=await mutate(m=>m.set("chapters/arrival.md",enc.encode("```\nsecret preamble\n```\n# Shore {#shore}\ntext")));await expect(validatePackageBytes(bytes)).rejects.toMatchObject({diagnostic:{code:"SECTION_ID",line:1}});});
 it("builds stable filtered search and backlinks and excludes private text",async()=>{const p=await validatePackageBytes(await fixture()),index=createReaderIndex(p.adventure);const hits=index.search("copper seal");expect(hits.length).toBeGreaterThan(1);expect(index.search("copper seal")).toEqual(hits);expect(index.search("copper",{kind:"entity",entityType:"clue"}).map(h=>h.entity?.id)).toContain("seal");expect(index.backlinks({type:"clue",id:"seal"}).some(h=>h.chapterId==="arrival")).toBe(true);const publicText=JSON.stringify(publicContent(p.adventure));expect(publicText).not.toContain("Iona hid");expect(publicText).not.toContain("keeper-note");expect(publicText).not.toContain("dm-note");expect(publicText).not.toContain("chapters/arrival.md");expect(publicText).toContain("copper-seal");});
 it("native backup retains original bytes and positions, rejects unknown bookmark",async()=>{const p=await validatePackageBytes(await fixture()),revision=summarize(p),state={position:{chapterId:"vault",sectionId:"gate"},bookmarks:[{chapterId:"arrival",sectionId:"shore"}]};const backup=await makeNativeBackup([{revision,state,bytes:p.bytes}]);const records=await parseNativeBackup(file(backup));expect(records).toEqual([{revision,state,bytes:p.bytes}]);expect(()=>validateReaderState(p.adventure,{position:{chapterId:"vault",sectionId:"absent"},bookmarks:[]})).toThrow();});
 it("rejects internally corrupt PNG despite correct ZIP CRC and signature",async()=>{const bytes=await mutate(m=>{const png=m.get("assets/copper-seal.png")!.slice();png[45]=(png[45]??0)^1;m.set("assets/copper-seal.png",png);});await expect(validatePackageBytes(bytes)).rejects.toMatchObject({diagnostic:{code:"ASSET_IMAGE"}});});
 it("bounds structural expansion even when a chapter fits in the byte limit",async()=>{const bytes=await mutate(m=>m.set("chapters/arrival.md",enc.encode("# Shore {#shore}\n\n"+Array(4097).fill("- item").join("\n"))));await expect(validatePackageBytes(bytes)).rejects.toMatchObject({diagnostic:{code:"MARKDOWN_LIMIT"}});});
 it("native routes roundtrip and legacy routes remain independent",()=>{const route={page:"reader" as const,id:"lantern-vault",revision:"r1",chapterId:"arrival",sectionId:"shore"};expect(readNativeRoute(nativeHash(route))).toEqual(route);expect(readNativeRoute("#/library")).toBeNull();expect(readNativeRoute("#/adventures/x/r1/reader/../x")).toEqual({page:"native-library"});});
});
