import test from "node:test";
import assert from "node:assert/strict";
import {zip,hostileArchives} from "./zip-fixtures.mjs";
// Use actual Node TypeScript import after compiling via pinned project tsc.
// Optional QA_ZIP_MODULE is only for exact-source progressive local tests.
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {pathToFileURL} from "node:url";
import {spawnSync} from "node:child_process";
const root=resolve(import.meta.dirname,"../../.."),temp=await mkdtemp(join(tmpdir(),"sc-zip-qa-"));
test.after(()=>rm(temp,{recursive:true,force:true}));
let mod;
if(process.env.QA_ZIP_MODULE)mod=await import(pathToFileURL(resolve(process.env.QA_ZIP_MODULE)).href);
else{
 const config=join(temp,"tsconfig.json");
 await writeFile(config,JSON.stringify({compilerOptions:{target:"ES2022",module:"CommonJS",moduleResolution:"Node",rewriteRelativeImportExtensions:true,lib:["ES2022","DOM","DOM.Iterable"],strict:true,skipLibCheck:true,outDir:join(temp,"out"),rootDir:join(root,"src"),noEmitOnError:true},files:[join(root,"src/domain/adventure/zip.ts")]}));
 const run=spawnSync(process.execPath,[join(root,"node_modules/typescript/bin/tsc"),"-p",config],{encoding:"utf8"});
 assert.equal(run.status,0,run.stdout+"\n"+run.stderr);
 const loaded=await import(pathToFileURL(join(temp,"out/domain/adventure/zip.js")).href);mod=loaded.default??loaded;
}
const {unzip,decodeText,readBounded}=mod;
const entries=[{name:"manifest.json",data:'{"fixture":true}',method:8},{name:"chapters/one.md",data:"# Lantern",method:8}];
for(const method of [0,8])test("actual ZIP parser valid method "+method,async()=>{
 const files=await unzip(new Uint8Array(zip(entries.map(e=>({...e,method}))).bytes));
 assert.deepEqual([...files].map(([p,b])=>[p,Buffer.from(b).toString()]),entries.map(e=>[e.name,e.data]));
});
const expected={
 traversal:"ZIP_PATH","nested-traversal":"ZIP_PATH",absolute:"ZIP_PATH",drive:"ZIP_PATH",backslash:"ZIP_PATH","dot-segment":"ZIP_PATH","empty-segment":"ZIP_PATH","nul-path":"ZIP_PATH","duplicate-manifest":"ZIP_DUPLICATE",symlink:"ZIP_TYPE","bom-path":"ZIP_PATH","invalid-utf8-path":["UTF8","ZIP_PATH"],encrypted:"ZIP_METHOD","unsupported-extra":"ZIP_EXTRA","truncated-extra":"ZIP_EXTRA","missing-data-descriptor":"ZIP_DESCRIPTOR","overlap-offset":"ZIP_LOCAL","unsupported-method":"ZIP_METHOD","bad-crc":"ZIP_CRC","local-central-crc":"ZIP_LOCAL","local-central-name":"ZIP_LOCAL","local-central-method":"ZIP_LOCAL","local-central-flags":"ZIP_LOCAL","out-of-range-offset":"ZIP_LOCAL","advertised-entry-limit":"ZIP_LIMIT","zip64-sentinel":"ZIP_LIMIT","invalid-deflate":"ZIP_DEFLATE","underreported-output":"ZIP_SIZE","invalid-utf8-manifest":"UTF8","total-uncompressed-limit":"ZIP_LIMIT","entry-count":"ZIP_DIRECTORY","split-disk":"ZIP_DIRECTORY","central-count-mismatch":"ZIP_DIRECTORY","central-offset-outside":"ZIP_DIRECTORY","central-size-outside":"ZIP_DIRECTORY","truncated-end":"ZIP_EOCD","truncated-local":"ZIP_SIZE","not-zip":"ZIP_SIZE"
};
for(const {id,bytes} of hostileArchives(entries))test("actual ZIP diagnostic: "+id,async()=>{
 assert.ok(expected[id],"No diagnostic oracle for "+id);
 await assert.rejects(async()=>{const files=await unzip(new Uint8Array(bytes));if(id==="invalid-utf8-manifest")decodeText(files.get("manifest.json"),"manifest.json");},error=>{
  assert.equal(error.name,"PackageError");assert.ok([expected[id]].flat().includes(error.diagnostic.code),JSON.stringify(error.diagnostic));return true;
 });
});
test("archive input preflight rejects oversize without reading bytes",async()=>{
 let read=false;await assert.rejects(readBounded({size:33554433,arrayBuffer:async()=>{read=true;throw Error("must not read");}},33554432),e=>e.name==="PackageError"&&e.diagnostic.code==="LIMIT");assert.equal(read,false);
});
