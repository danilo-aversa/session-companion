import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {original,backup} from "./fixtures.mjs";
const {parseManifest,parseBackup}=await import(process.env.QA_MANIFEST_MODULE||"../../src/domain/manifest.ts");
const schema=JSON.parse(await readFile(new URL("../../src/domain/manifest.schema.json",import.meta.url),"utf8"));
const max=schema.properties.title.maxLength;
// JSON Schema maxLength counts Unicode code points, not UTF-16 code units.
for(const count of [128,129,max])test("FND-QA-01 manifest and backup accept "+count+" non-BMP code points",()=>{
  const title=String.fromCodePoint(0x1f600).repeat(count);
  assert.equal(Array.from(title).length,count);
  const m={...original,title};
  assert.deepEqual(parseManifest(JSON.stringify(m)),m);
  assert.deepEqual(parseBackup(backup([m])).adventures,[m]);
});
test("FND-QA-01 rejects maxLength+1 Unicode code points",()=>{
  const m={...original,title:String.fromCodePoint(0x1f600).repeat(max+1)};
  assert.throws(()=>parseManifest(JSON.stringify(m)),{name:"ImportError"});
  assert.throws(()=>parseBackup(backup([m])),{name:"ImportError"});
});
