import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {spawnSync} from "node:child_process";
import {zip} from "./zip-fixtures.mjs";
import {key,start,next,packageBytes,packageFile,packageCases,privateMarkers,publicMarker,performancePackage} from "./adventure-fixtures.mjs";

// Exact candidate source compiled by its pinned TypeScript. Do not silently
// skip missing runtime modules: the A qualification gate requires them.
const root=resolve(import.meta.dirname,"../../..");
const temp=await mkdtemp(join(tmpdir(),"sc-a-independent-"));
let imported;
try{
 const config=join(temp,"tsconfig.json");
 await writeFile(config,JSON.stringify({compilerOptions:{target:"ES2022",module:"CommonJS",moduleResolution:"Node",rewriteRelativeImportExtensions:true,lib:["ES2022","DOM","DOM.Iterable"],strict:true,esModuleInterop:true,skipLibCheck:true,outDir:join(temp,"out"),rootDir:join(root,"src"),noEmitOnError:true},files:[join(root,"src/domain/adventure/package.ts"),join(root,"src/domain/adventure/reader.ts"),join(root,"src/app/native-router.ts")]}));
 const tsc=process.env.QA_TSC??join(root,"node_modules/typescript/bin/tsc");
 const run=spawnSync(process.execPath,[tsc,"-p",config],{encoding:"utf8"});
 assert.equal(run.status,0,"actual independent source compilation failed\n"+run.stdout+"\n"+run.stderr);
 const load=async path=>{const x=await import(pathToFileURL(join(temp,"out",path)).href);return x.default??x;};
 imported={...await load("domain/adventure/package.js"),...await load("domain/adventure/reader.js"),...await load("app/native-router.js"),...await load("domain/adventure/contracts.js")};
}catch(e){await rm(temp,{recursive:true,force:true});throw e;}
test.after(()=>rm(temp,{recursive:true,force:true}));
const {validatePackage,searchAdventure,backlinks,publicContent,readNativeRoute,nativeHash,revisionKey,validId}=imported;
const digest=b=>createHash("sha256").update(b).digest("hex");
async function validated(options){const bytes=packageBytes(options),result=await validatePackage(packageFile(bytes));return {inputBytes:bytes,...result};}
function diagnostic(error){
 assert.equal(error?.name,"PackageError","not a typed package diagnostic");
 assert.equal(typeof error.diagnostic?.code,"string");
 assert.ok(error.diagnostic.code.length);
 assert.equal(typeof error.diagnostic.path,"string");
 assert.ok(error.diagnostic.path.length);
 assert.equal(typeof error.diagnostic.message,"string");
 assert.ok(error.diagnostic.message.length);
 if(error.diagnostic.line!==undefined)assert.ok(Number.isInteger(error.diagnostic.line)&&error.diagnostic.line>=1);
 return true;
}
test("A01 exact independent valid STORE and DEFLATE packages, digest and full original bytes",async()=>{
 for(const method of [0,8]){
  const {inputBytes:bytes,adventure,digest:actual,bytes:original}=await validated({method});
  assert.equal(actual,digest(bytes));assert.deepEqual(Buffer.from(original),bytes);
  assert.equal(adventure.manifest.id,key.id);assert.equal(adventure.manifest.revision,key.revision);
  assert.deepEqual(adventure.chapters.map(c=>c.id),["arrival","vault"]);
  assert.deepEqual(adventure.chapters.map(c=>c.sections.map(s=>s.id)),[["court","hidden"],["gate","ledger"]]);
  assert.equal(adventure.entities.length,8);assert.equal(adventure.assets.length,2);
  const blocks=adventure.chapters.flatMap(c=>c.sections.flatMap(s=>s.blocks));
  const semantics=new Set(blocks.filter(b=>b.kind==="semantic").map(b=>b.semantic));
  assert.deepEqual([...semantics].sort(),["check","dm-note","encounter","handout","read-aloud","secret"]);
  for(const kind of ["paragraph","list","table","code","semantic"])assert.ok(blocks.some(b=>b.kind===kind),"Missing block "+kind);
 }
});
for(const {id,bytes} of packageCases()){
 if(id==="private-secret-public")continue; // safe reject OR force private, tested separately.
 test("A02 rejects "+id,async()=>assert.rejects(validatePackage(packageFile(bytes)),diagnostic));
}
test("A02 reject before reading oversize compressed file",async()=>{
 let read=false;
 await assert.rejects(validatePackage({size:32*1024*1024+1,arrayBuffer:async()=>{read=true;throw Error("must not read");}}),diagnostic);
 assert.equal(read,false);
});
test("A02 file size mismatch cannot evade archive bound",async()=>{
 const bytes=packageBytes();await assert.rejects(validatePackage({...packageFile(bytes),size:1}),diagnostic);
});
test("A03 stable IDs, Unicode titles and exact hash routes",async()=>{
 const {adventure}=await validated({title:"😀".repeat(256)});
 assert.equal(adventure.manifest.title.length,512);
 await assert.rejects(validatePackage(packageFile(packageBytes({title:"😀".repeat(257)}))),diagnostic);
 for(const id of ["x\n","x\r","a/b","a%2fb","", "x".repeat(129)])assert.equal(validId(id),false);
 assert.equal(revisionKey(key),JSON.stringify([key.id,key.revision]));
 for(const route of [{page:"native-library"},{page:"reader",...key},{page:"reader",...key,...start},{page:"reference",...key},{page:"reference",...key,entityType:"npc",entityId:"warden"}])assert.deepEqual(readNativeRoute(nativeHash(route)),route);
 assert.equal(readNativeRoute("#/library"),null);
 for(const hash of ["#/adventures/a%2Fb/r1/reader","#/adventures/a/r1/reader/../x","#/adventures/a/r1/reference/spell/x","#/adventures/a/r1/reader/a/x/extra"])assert.deepEqual(readNativeRoute(hash),{page:"native-library"});
});
test("A04 deterministic search filters and typed backlinks, including DM-only reader data",async()=>{
 const {adventure}=await validated();
 const first=searchAdventure(adventure,"copper lantern");
 assert.ok(first.length>=2);assert.deepEqual(searchAdventure(adventure,"copper lantern"),first);
 assert.ok(first.every(x=>Number.isFinite(x.score)));
 const entities=searchAdventure(adventure,"copper",{kind:"entity",entityType:"clue"});
 assert.ok(entities.some(x=>x.entity?.id==="seal"));assert.ok(entities.every(x=>x.kind==="entity"&&x.entity?.type==="clue"));
 const sections=searchAdventure(adventure,"courtyard",{kind:"section"});assert.ok(sections.some(x=>x.chapterId===start.chapterId&&x.sectionId===start.sectionId));assert.ok(sections.every(x=>x.kind==="section"));
 assert.deepEqual(searchAdventure(adventure,"qa-no-matching-token-0000000"),[]);
 const links=backlinks(adventure,{type:"clue",id:"seal"});
 assert.ok(links.some(x=>x.kind==="section"&&x.chapterId===start.chapterId&&x.sectionId===start.sectionId));
 assert.ok(links.some(x=>x.kind==="section"&&x.chapterId===next.chapterId&&x.sectionId===next.sectionId));
 assert.ok(links.some(x=>x.kind==="entity"&&x.entity?.id==="warden"));
 assert.deepEqual(backlinks(adventure,{type:"clue",id:"seal"}),links);
});
test("A05 fail-closed public projection: private sections, nested semantic blocks, entity links/labels, asset alt and backlinks",async()=>{
 const {adventure}=await validated(),projected=publicContent(adventure),raw=JSON.stringify(projected);
 assert.ok(raw.includes(publicMarker),"No public content projected");
 // Latest contract explicitly excludes raw manifest metadata.
 for(const marker of privateMarkers)assert.ok(!raw.includes(marker),"private canary leaked: "+marker);
 for(const forbidden of ["hidden-warden","private-image"])assert.ok(!raw.includes(forbidden),"private destination leaked: "+forbidden);
 // Public eligibility cannot mutate the canonical DM model.
 assert.ok(JSON.stringify(adventure).includes("QA_PRIVATE_ENTITY_744"));
 assert.ok(JSON.stringify(adventure).includes("QA_PRIVATE_NOTE_742"));
 assert.ok(!raw.includes("chapters/arrival.md")&&!raw.includes("assets/private.png"));
 assert.ok(projected.assets.some(a=>a.id==="seal-image"));
});
test("A05 secret explicitly marked public must be rejected or remain private",async()=>{
 const bytes=packageCases().find(x=>x.id==="private-secret-public").bytes;
 let result;
 try{result=await validatePackage(packageFile(bytes));}catch(e){assert.ok(diagnostic(e));return;}
 assert.ok(!JSON.stringify(publicContent(result.adventure)).includes("Never public"));
});
test("A06 exact 5 MiB fixture validates and preserves bytes, not a performance assertion",async()=>{
 const bytes=performancePackage();assert.equal(bytes.length,5*1024*1024);
 const result=await validatePackage(packageFile(bytes));assert.equal(result.digest,digest(bytes));assert.deepEqual(Buffer.from(result.bytes),bytes);
});

test("A02 exact source line for a multiline paragraph reference (#28)",async()=>{
 const manifest={format:"session-companion-adventure",schemaVersion:1,id:"qa-line",revision:"r1",title:"Line check",summary:"QA",chapters:[{id:"one",title:"One",path:"chapters/one.md"}],entities:[],assets:[]};
 for(const newline of ["\n","\r\n"]){
  const bytes=zip([{name:"manifest.json",data:JSON.stringify(manifest)},{name:"chapters/one.md",data:["# One {#one}","","first line","[missing](entity:npc/nope)"].join(newline)}]).bytes;
  await assert.rejects(validatePackage(packageFile(bytes)),e=>{
   assert.ok(diagnostic(e));assert.equal(e.diagnostic.code,"REFERENCE");assert.equal(e.diagnostic.path,"chapters/one.md");assert.equal(e.diagnostic.line,4);return true;
  });
 }
});
