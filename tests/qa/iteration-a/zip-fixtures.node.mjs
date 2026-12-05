import test from "node:test";
import assert from "node:assert/strict";
import {inflateRawSync} from "node:zlib";
import {crc32,zip,hostileArchives} from "./zip-fixtures.mjs";
const entries=[{name:"manifest.json",data:'{"fixture":true}'},{name:"chapters/one.md",data:"# Lantern",method:8}];
test("independent CRC known vector",()=>assert.equal(crc32(Buffer.from("123456789")),0xcbf43926));
test("stored and deflated local/central bytes agree",()=>{
 const z=zip(entries);assert.equal(z.bytes.readUInt32LE(z.endOffset),0x06054b50);
 assert.equal(z.bytes.readUInt16LE(z.endOffset+10),2);assert.equal(z.bytes.readUInt32LE(z.endOffset+16),z.centralOffset);
 for(let i=0;i<entries.length;i++){
  const o=z.offsets[i],e=entries[i],b=z.bytes;assert.equal(b.readUInt32LE(o.local),0x04034b50);assert.equal(b.readUInt32LE(o.central),0x02014b50);
  assert.equal(b.readUInt32LE(o.central+42),o.local);assert.equal(b.readUInt32LE(o.central+16),crc32(Buffer.from(e.data)));
  const data=b.subarray(o.body,o.body+b.readUInt32LE(o.local+18));assert.equal((e.method===8?inflateRawSync(data):data).toString(),e.data);
 }
});
test("hostile corpus is deterministic, uniquely named, distinct from valid bytes",()=>{
 const a=hostileArchives(entries),b=hostileArchives(entries);assert.ok(a.length>=29);assert.equal(new Set(a.map(x=>x.id)).size,a.length);
 for(let i=0;i<a.length;i++){assert.deepEqual(a[i],b[i]);assert.notDeepEqual(a[i].bytes,zip(entries).bytes);}
});
test("underreported output is genuinely larger than declared, compact on disk",()=>{
 const z=hostileArchives(entries).find(x=>x.id==="underreported-output").bytes;
 assert.equal(z.readUInt32LE(22),1);const compressed=z.readUInt32LE(18),start=30+z.readUInt16LE(26);
 assert.ok(compressed<4096);assert.equal(inflateRawSync(z.subarray(start,start+compressed)).length,1048577);
});
test("symlink and encryption fixtures carry actual ZIP metadata",()=>{
 const a=hostileArchives(entries);const e=a.find(x=>x.id==="encrypted").bytes;assert.equal(e.readUInt16LE(6)&1,1);
 const s=a.find(x=>x.id==="symlink").bytes;const end=s.length-22;let p=s.readUInt32LE(end+16);
 for(let i=0;i<2;i++)p+=46+s.readUInt16LE(p+28)+s.readUInt16LE(p+30)+s.readUInt16LE(p+32);
 assert.equal(s.readUInt32LE(p+38)>>>28,10);
});
