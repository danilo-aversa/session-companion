import {describe,it,expect} from "vitest";
import {readFileSync} from "node:fs";
import {damageExpression} from "../../src/domain/character/live-reference.ts";
import {embeddedArtwork,findArtwork} from "../../src/domain/character/embedded-artwork.ts";
import {matchArtworkFile} from "../../src/domain/character/import-artwork.ts";
import {importCharacterBytes} from "../../src/domain/character/importer.ts";
import {readAssignedDetailPage,readPublicDetailPage,validateDetailRequest,validateDetailPage} from "../../src/domain/character/detail-read.ts";
import {initialCharacterSession} from "../../src/domain/character/session.ts";
const png="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
const fixture=()=>JSON.parse(readFileSync("fixtures/iteration-c/foundry-14.371-dnd5e-6.1.2.synthetic.json","utf8"));
const options={id:"art-test",revision:"r1",rules:"2024"} as const;
describe("Live reference damage and bounded artwork",()=>{
 it("computes only supported dice and deterministic numeric parts",()=>{
  expect(damageExpression({number:1,denomination:6,bonus:"",types:["piercing"]},{},5)).toBe("1d6 + 5 piercing");
  expect(damageExpression({number:1,denomination:10,bonus:"",types:["slashing"]},{},6)).toBe("1d10 + 6 slashing");
  expect(damageExpression({custom:{enabled:true,formula:"2d6 + @mod"},types:["radiant"]},{"@mod":2})).toBe("2d6 + 2 radiant");
  expect(damageExpression({number:0,denomination:0,bonus:"3",types:["fire"]},{})).toBe("3 fire");
  expect(damageExpression({number:1,denomination:8,bonus:"@missing",types:["slashing"]},{})).toBeNull();
  expect(damageExpression({number:1,denomination:8,modifiers:["kh"],types:["slashing"]},{})).toBeNull();
  expect(damageExpression({custom:{enabled:true,formula:"2d6 + 1d4"},types:["radiant"]},{})).toBeNull();
 });
 it("accepts bounded raster bytes only and never follows Foundry paths or remote URLs",()=>{
  expect(embeddedArtwork(png)).toBe(png);
  expect(embeddedArtwork("characters/portrait.webp")).toBeNull();
  expect(embeddedArtwork("https://example.test/portrait.png")).toBeNull();
  expect(embeddedArtwork("data:image/svg+xml;base64,PHN2Zz4=")).toBeNull();
  expect(embeddedArtwork(png.replace("image/png","image/jpeg"))).toBeNull();
  expect(findArtwork({img:png},"actor","actor")).toBe(png);
  expect(findArtwork({items:[{_id:"a",img:png}]},"entry","a")).toBe(png);
  const a=new File(["x"],"portrait.png"),b=new File(["y"],"portrait.png");
  expect(matchArtworkFile("characters/portrait.png",[a])).toBe(a);
  expect(matchArtworkFile("characters/portrait.png",[a,b])).toBeUndefined();
  expect(matchArtworkFile("https://example.test/portrait.png",[a])).toBeUndefined();
 });
 it("scopes artwork to the assigned player and visible item identities",async()=>{
  const x=fixture();x.img=png;x.items[1].img=png;x.items[2].img=png;x.items[2].system.identified=false;
  const r=await importCharacterBytes(new TextEncoder().encode(JSON.stringify(x)),options),state=initialCharacterSession(r,{id:options.id,revision:options.revision,sessionId:"test"});
  const portrait={target:"artwork",scope:"actor",id:"actor",part:"description",offset:0};
  expect(readAssignedDetailPage(r,portrait,state).description).toBe(png);
  expect(()=>readPublicDetailPage(r,portrait,state)).toThrow();
  expect(readAssignedDetailPage(r,{...portrait,scope:"entry",id:x.items[1]._id},state).description).toBe(png);
  expect(()=>readAssignedDetailPage(r,{...portrait,scope:"entry",id:x.items[2]._id},state)).toThrow();
  expect(()=>validateDetailRequest({...portrait,id:"wrong"})).toThrow();
  const req=validateDetailRequest(portrait);
  expect(()=>validateDetailPage({version:1,request:req,name:"Artwork",nextOffset:null,description:"<img>"},req)).toThrow();
 });
});
