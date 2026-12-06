import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SafeExternalLink, BlockContent } from "./adventure-content";
import type { NativeStore } from "../domain/adventure/contracts";
const context={store:{} as NativeStore,revision:{id:"vault",revision:"one"},onEntity:()=>undefined,onSection:()=>undefined};
describe("validated AST presentation (SSR only)",()=>{
 it("escapes authored text and does not render active HTML",()=>{
  const html=renderToStaticMarkup(<BlockContent blocks={[{kind:"paragraph",inlines:[{kind:"text",text:"<img src=x onerror=alert(1)>"}]}]} context={context} visibility="private"/>);
  expect(html).toContain("&lt;img");expect(html).not.toContain("<img");
 });
 it("only emits explicit HTTPS links without credentials",()=>{
  for(const href of ["javascript:alert(1)","http://example.org","https://u:p@example.org/","data:text/html,x","//example.org","https://example.org/a b","https://example.org/a\n","https://example.org/a\u0000"]){
   expect(renderToStaticMarkup(<SafeExternalLink href={href}>Link</SafeExternalLink>)).not.toContain("<a");
  }
  const html=renderToStaticMarkup(<SafeExternalLink href="https://example.org/">Link</SafeExternalLink>);
  expect(html).toContain('rel="noopener noreferrer"');expect(html).toContain('referrerPolicy="no-referrer"');
 });
 it("keeps semantic content private under a private parent",()=>{
  const html=renderToStaticMarkup(<BlockContent context={context} visibility="private" blocks={[{kind:"semantic",semantic:"read-aloud",visibility:"public",blocks:[{kind:"paragraph",inlines:[{kind:"text",text:"Lantern"}]}]}]}/>);
  expect(html).toContain("DM only");expect(html).toContain("Lantern");
 });
 it("constructs internal links from explicit stable identities",()=>{
  const html=renderToStaticMarkup(<BlockContent context={context} visibility="private" blocks={[{kind:"paragraph",inlines:[{kind:"entity",ref:{type:"npc",id:"keeper"},label:"Keeper"}]}]}/>);
  expect(html).toContain('href="#/adventures/vault/one/reference/npc/keeper"');
 });
 it("builds an explicit map route from the typed AST without publishing",()=>{
  const html=renderToStaticMarkup(<BlockContent context={context} visibility="private" blocks={[{kind:"paragraph",inlines:[{kind:"map",ref:{mapId:"observatory",floorId:"upper",regionId:"dome"},label:"Open observatory"}]}]}/>);
  expect(html).toContain('href="#/adventures/vault/one/map/observatory/upper/dome"');expect(html).toContain("Open observatory");
 });
});
