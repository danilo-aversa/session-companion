import test from "node:test";
import assert from "node:assert/strict";
import {LIMIT, original, second, backup, hostile, longTitle, sizedManifest, invalidManifests, invalidBackups} from "./fixtures.mjs";
const {parseManifest,parseBackup} = await import(process.env.QA_MANIFEST_MODULE || "../../src/domain/manifest.ts");
for (const value of [original,second,hostile,longTitle]) test("manifest accepts "+value.id,()=>assert.deepEqual(parseManifest(JSON.stringify(value)),value));
for (const char of ["x","é"]) test("accepts exactly 1 MiB: "+char,()=>{
  const text=sizedManifest(LIMIT,char);
  assert.equal(Buffer.byteLength(text),LIMIT);
  assert.equal(parseManifest(text).id,"qa-boundary");
});
for (const [label,text] of invalidManifests) test("reject manifest: "+label,()=>assert.throws(()=>parseManifest(text),{name:"ImportError"}));
test("backup round trip",()=>assert.deepEqual(parseBackup(backup([original,second])).adventures,[original,second]));
test("empty backup",()=>assert.deepEqual(parseBackup(backup([])).adventures,[]));
for(const [label,text] of invalidBackups) test("reject backup: "+label,()=>assert.throws(()=>parseBackup(text),{name:"ImportError"}));
test("prototype remains unchanged",()=>assert.equal(Object.prototype.polluted,undefined));
