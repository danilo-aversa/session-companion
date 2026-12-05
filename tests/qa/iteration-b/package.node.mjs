import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {validatePackage} from "../../../src/domain/adventure/package.ts";
import {publicContent} from "../../../src/domain/adventure/reader.ts";
import {zip} from "../iteration-a/zip-fixtures.mjs";
import {packageBytes as legacyPackage} from "../iteration-a/adventure-fixtures.mjs";
import {mappedPackage,mappedEntries,packageFile} from "./package-fixtures.mjs";
import {fullMap} from "./map-fixtures.mjs";
const hash=b=>createHash("sha256").update(b).digest("hex");
const diagnostic=e=>e?.name==="PackageError"&&Boolean(e.diagnostic?.code)&&Boolean(e.diagnostic?.path);
test("B package v2 exact bytes/geometry/link, v1 remains byte-compatible",async()=>{
 const raw=mappedPackage(),p=await validatePackage(packageFile(raw));
 assert.equal(p.adventure.manifest.schemaVersion,2);assert.equal(p.digest,hash(raw));assert.deepEqual(Buffer.from(p.bytes),raw);
 assert.deepEqual(p.adventure.maps,[fullMap()]);
 const text=JSON.stringify(p.adventure.chapters);
 assert.ok(text.includes('"kind":"map"'));assert.ok(text.includes('"mapId":"observatory"'));assert.ok(text.includes('"regionId":"hall"'));
 const publicDto=JSON.stringify(publicContent(p.adventure));
 assert.ok(!publicDto.includes("mapId")&&!publicDto.includes("Explore the observatory")&&!publicDto.includes("QA_B_PRIVATE"));
 const a=legacyPackage(),v1=await validatePackage(packageFile(a));
 assert.equal(v1.adventure.manifest.schemaVersion,1);assert.ok(!Object.hasOwn(v1.adventure,"maps"));assert.deepEqual(Buffer.from(v1.bytes),a);
});
for(const [id,mutate] of [
 ["map-missing",a=>a.pop()],
 ["map-unknown-field",a=>{const m=JSON.parse(a[3].data);m.script="alert(1)";a[3].data=JSON.stringify(m);}],
 ["map-schema-unknown",a=>{const m=JSON.parse(a[3].data);m.schemaVersion=9;a[3].data=JSON.stringify(m);}],
 ["map-id-mismatch",a=>{const m=JSON.parse(a[3].data);m.id="mismatch";a[3].data=JSON.stringify(m);}],
 ["map-unknown-location",a=>{const m=JSON.parse(a[3].data);m.floors[0].regions[0].locationId="missing";a[3].data=JSON.stringify(m);}],
 ["map-broken-floor-link",a=>a[1].data="# Entry {#entry}\n\n[Map](map:observatory/absent/hall)."],
 ["map-broken-region-link",a=>a[1].data="# Entry {#entry}\n\n[Map](map:observatory/lower/absent)."],
 ["map-undeclared-file",a=>{const m=JSON.parse(a[0].data);m.maps=[];a[0].data=JSON.stringify(m);}],
 ["map-v1-unknown-descriptor",a=>{const m=JSON.parse(a[0].data);m.schemaVersion=1;a[0].data=JSON.stringify(m);}]
])test("B package rejects "+id,async()=>{const a=mappedEntries();mutate(a);await assert.rejects(validatePackage(packageFile(zip(a).bytes)),diagnostic);});
