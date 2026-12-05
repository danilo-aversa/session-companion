import {describe,expect,it} from "vitest";
import {currentToken,jsonSource,moveItem,overlayFiles,readText,replaceText,stageEdits,textBytes} from "./source-tools";
describe("E presentation staging",()=>{
 it("preserves untouched source bytes and collapses edits against the saved source",()=>{
  const chapter=textBytes("# Intro {#intro}\n\nOriginal.\n"),asset=Uint8Array.of(0,255,42);
  const files=new Map([["chapters/a.md",chapter],["assets/a.png",asset]]);
  const pending=stageEdits(files,new Map(),[replaceText("chapters/a.md","changed"),replaceText("chapters/b.md","new")]);
  expect(pending.get("chapters/a.md")?.kind).toBe("replace");expect(pending.get("chapters/b.md")?.kind).toBe("add");
  const next=stageEdits(files,pending,[{kind:"remove",path:"chapters/b.md"}]);
  expect(next.has("chapters/b.md")).toBe(false);expect(pending.has("chapters/b.md")).toBe(true);
  const overlay=overlayFiles(files,next);expect(overlay.get("assets/a.png")).toBe(asset);expect(readText(files.get("chapters/a.md"))).toContain("Original.");
  expect(readText(overlay.get("chapters/a.md"))).toBe("changed");
  const removed=stageEdits(files,next,[{kind:"remove",path:"chapters/a.md"}]);expect(overlayFiles(files,removed).has("chapters/a.md")).toBe(false);
 });
 it("refuses a stale or unsaved validation or patch token",()=>{
  const snapshot={id:"draft",version:2,digest:"exact"},token={draftId:"draft",version:2,digest:"exact"};
  expect(currentToken(snapshot,token,false)).toBe(true);
  for(const candidate of [null,{...token,draftId:"other"},{...token,version:1},{...token,digest:"other"}])expect(currentToken(snapshot,candidate,false)).toBe(false);
  expect(currentToken(snapshot,token,true)).toBe(false);
 });
 it("uses the strict package JSON parser and never turns unreadable source into text",()=>{
  expect(jsonSource(textBytes('{"a":1,"a":2}'))).toBeNull();expect(jsonSource(textBytes('{"a":1}'))).toEqual({a:1});
  expect(jsonSource(textBytes('["invalid root"]'))).toBeNull();expect(readText(Uint8Array.of(255))).toBeNull();
 });
 it("reorders chapters without mutating the input",()=>{
  const input=["a","b","c"];expect(moveItem(input,1,-1)).toEqual(["b","a","c"]);expect(moveItem(input,0,-1)).toEqual(input);expect(input).toEqual(["a","b","c"]);
 });
});
