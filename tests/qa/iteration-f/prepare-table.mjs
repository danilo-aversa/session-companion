// G: prepare a synthetic table exercise from the exact downloaded build; no backend credentials.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile,mkdir,writeFile,lstat,readdir} from "node:fs/promises";
import {resolve,join} from "node:path";
import {execFileSync} from "node:child_process";
import {unzip} from "../../../src/domain/adventure/zip.ts";
import {validatePackageArchive} from "../../../src/domain/adventure/package.ts";
import {importCharacterBytes} from "../../../src/domain/character/importer.ts";
import {packageBytes,source,title,key,hashes} from "./playable-fixture.mjs";
import {fixture} from "../iteration-d/live-fixtures.mjs";
const [distArg,outArg]=process.argv.slice(2);
assert.ok(distArg&&outArg,"Usage: node tests/qa/iteration-f/prepare-table.mjs <extracted-dist> <new-output-dir>");
const dist=resolve(distArg),out=resolve(outArg),sha=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
const hash=b=>createHash("sha256").update(b).digest("hex");
async function file(path){const s=await lstat(path);assert.ok(s.isFile()&&!s.isSymbolicLink(),"Not a regular file");return readFile(path);}
const index=await file(join(dist,"index.html")),sw=await file(join(dist,"sw.js")),kit=await file(join(dist,"authoring-kit.zip"));
const shellText=sw.toString("utf8"),literal=shellText.match(/const assets=new Map\((\[.*\])\.map\(/)?.[1];
assert.ok(literal,"Missing actual service worker inventory");const manifest=JSON.parse(literal);
const expected=new Set(["index.html","authoring-kit.zip"]);const shell=new Map();
async function walk(dir,prefix){for(const e of await readdir(dir,{withFileTypes:true})){assert.ok(!e.isSymbolicLink(),"Build symlink");const path=prefix+e.name;if(e.isDirectory())await walk(join(dir,e.name),path+"/");else if(e.isFile())expected.add(path);else assert.fail("Unexpected build entry");}}
await walk(join(dist,"assets"),"assets/");
for(const row of manifest){assert.ok(Array.isArray(row)&&row.length===2&&expected.has(row[0])&&!shell.has(row[0]),"Unexpected/duplicate worker entry");const bytes=await file(join(dist,row[0]));assert.equal(hash(bytes),row[1],"Shell digest mismatch "+row[0]);shell.set(row[0],row[1]);}
assert.deepEqual([...shell.keys()].sort(),[...expected].sort());assert.ok(index.toString().includes("/session-companion/"),"Unexpected public base");
const entries=await unzip(kit,{archive:32*1024*1024,total:32*1024*1024,entries:1024,entry:()=>8*1024*1024}),meta=JSON.parse(new TextDecoder().decode(entries.get("kit-manifest.json")));
assert.equal(meta.commit,sha,"Downloaded kit/build belongs to another commit");assert.equal(meta.node,(await file(".nvmrc")).toString().trim());assert.deepEqual(meta.schemas,{package:[1,2,3],interaction:[1],map:[1],character:[1],patch:[1]});
assert.deepEqual(meta.files.map(x=>x.path).sort(),[...entries.keys()].filter(x=>x!=="kit-manifest.json").sort());for(const row of meta.files){const bytes=entries.get(row.path);assert.equal(bytes.length,row.bytes);assert.equal(hash(bytes),row.sha256);}
const examples=await validatePackageArchive(entries.get("examples/sluice-switch/adventure.scadventure"));assert.equal(examples.adventure.manifest.schemaVersion,3);
const raw=packageBytes(),p=await validatePackageArchive(raw);assert.equal(p.adventure.manifest.id,key.id);assert.equal(p.adventure.manifest.title,title);assert.deepEqual(hashes(p.files),hashes(source()));
const inputs=new Map([["la-campana-e-la-chiusa-source.zip",raw],["la-campana-e-la-chiusa.scadventure",raw],["kit-example.scadventure",Buffer.from(examples.bytes)]]);
for(const [i,s] of fixture().sources.entries()){const bytes=Buffer.from(JSON.stringify(s,null,2)+"\n");const c=await importCharacterBytes(bytes);assert.equal(c.source.id,s.id);inputs.set("player-"+(i+1)+".json",bytes);}
await mkdir(out);for(const [path,bytes] of inputs)await writeFile(join(out,path),bytes,{flag:"wx"});
const result={candidate:sha,kitVersion:meta.kitVersion,kitSha256:hash(kit),shellSha256:hash(sw),indexSha256:hash(index),shellFiles:shell.size,inputs:[...inputs].map(([path,bytes])=>({path,bytes:bytes.length,sha256:hash(bytes)})),scope:"Exact downloaded/extracted static build and synthetic fixtures; no physical, hosted or visual approval."};
await writeFile(join(out,"table-manifest.json"),JSON.stringify(result,null,2)+"\n",{flag:"wx"});console.log(JSON.stringify(result));
