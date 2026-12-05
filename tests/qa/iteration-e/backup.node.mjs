import test from "node:test";
import assert from "node:assert/strict";
import {makeDraft,editFiles,snapshotDigest,forkDraft,validateDraft} from "../../../src/domain/studio/source.ts";
import {makeDraftBackup,parseDraftBackup,checkQuota} from "../../../src/domain/studio/backup.ts";
import {createTemplate} from "../../../src/domain/studio/templates.ts";
import {STUDIO_LIMITS} from "../../../src/domain/studio/contracts.ts";
import {unzip} from "../../../src/domain/adventure/zip.ts";
import {zip} from "../iteration-a/zip-fixtures.mjs";
import {archive,sourceEntries,hashes,hash,identity} from "./original-adventure.mjs";
const diagnostic=e=>e?.name==="PackageError"&&!!e.diagnostic?.code;
const limits={archive:STUDIO_LIMITS.backupBytes,total:STUDIO_LIMITS.backupBytes,entries:10000,entry:()=>STUDIO_LIMITS.backupBytes};
const pack=files=>zip([...files].map(([name,data])=>({name,data,method:0}))).bytes;
test("E blank/mapped templates validate through native engine",async()=>{
 for(const type of ["blank","mapped"]){const d=await createTemplate(type,"QA "+type),v=await validateDraft(d);assert.equal(v.ok,true,JSON.stringify(v.diagnostic));assert.equal(v.package.adventure.manifest.schemaVersion,type==="mapped"?2:1);assert.equal(v.digest,d.digest);}
});
test("E real backup roundtrip preserves invalid bounded draft, metadata, raw files and fork identity",async()=>{
 const original=sourceEntries(),a=await makeDraft(identity.id,null,"r1",original,{brief:"Private local test brief",plan:"Local plan",review:"Review"});
 const b=await forkDraft(archive(original),"r2");
 const bad={...a,version:17,files:editFiles(a.files,[{kind:"replace",path:"chapters/repair.md",bytes:Buffer.from("# invalid") }])};bad.digest=await snapshotDigest(bad);
 assert.equal((await validateDraft(bad)).ok,false);
 const raw=await makeDraftBackup([bad,b]),rows=await parseDraftBackup(raw);
 assert.equal(rows.length,2);
 for(const d of [bad,b]){const x=rows.find(row=>row.id===d.id);assert.ok(x);assert.deepEqual(hashes(x.files),hashes(d.files));assert.equal(x.digest,d.digest);assert.deepEqual(x.metadata,d.metadata);assert.deepEqual(x.base,d.base);assert.equal(x.baseSnapshotDigest,d.baseSnapshotDigest);assert.equal(x.version,d.version);assert.equal(await snapshotDigest(x),d.digest);}
 assert.equal((await validateDraft(rows.find(row=>row.id===bad.id))).ok,false);const pristine=rows.find(row=>row.id===b.id);assert.equal((await validateDraft(pristine)).diagnostic.code,"STUDIO_REVISION");const repaired={...pristine,files:editFiles(pristine.files,[{kind:"replace",path:"manifest.json",bytes:Buffer.from(JSON.stringify({...JSON.parse(Buffer.from(pristine.files.get("manifest.json")).toString("utf8")),revision:"r2"}))}])};repaired.digest=await snapshotDigest(repaired);assert.equal((await validateDraft(repaired)).ok,true);
 const empty=await makeDraftBackup([]);assert.deepEqual(await parseDraftBackup(empty),[]);
});
test("E corrupt draft backup inventory and source rejected, even valid ZIP CRC",async()=>{
 const d=await makeDraft(identity.id,null,"r1",sourceEntries()),raw=await makeDraftBackup([d]);
 const original=await unzip(raw,limits),source="drafts/"+d.id+".zip";
 const nested=await unzip(original.get(source),limits);nested.set("chapters/repair.md",Buffer.from("changed payload"));
 const changed=new Map(original);changed.set(source,pack(nested));await assert.rejects(parseDraftBackup(pack(changed)),diagnostic);
 const forged=new Map(changed),index=JSON.parse(Buffer.from(forged.get("backup.json")).toString("utf8"));index.inventory.find(x=>x.path===source).sha256=hash(forged.get(source));forged.set("backup.json",Buffer.from(JSON.stringify(index)));await assert.rejects(parseDraftBackup(pack(forged)),diagnostic);
 const extra=new Map(original);extra.set("unknown.bin",Buffer.from("extra"));await assert.rejects(parseDraftBackup(pack(extra)),diagnostic);
 const missing=new Map(original);missing.delete(source);await assert.rejects(parseDraftBackup(pack(missing)),diagnostic);
});
test("E 16 draft quota, retained bytes, metadata and source bounds",async()=>{
 const d=await makeDraft(identity.id,null,"r1",sourceEntries());
 checkQuota(Array.from({length:16},(_,i)=>({...d,id:"qa"+i})));assert.throws(()=>checkQuota(Array(17).fill(d)),diagnostic);
 const large=await makeDraft(identity.id,null,"r1",sourceEntries("r1",5*1024*1024));
 assert.throws(()=>checkQuota(Array(13).fill(large)),diagnostic);
 await assert.rejects(makeDraft(identity.id,null,"r1",sourceEntries(),{brief:"a".repeat(STUDIO_LIMITS.metadataBytes),plan:"",review:""}),diagnostic);
 assert.throws(()=>editFiles(d.files,[{kind:"replace",path:"chapters/repair.md",bytes:new Uint8Array(1024*1024+1)}]),diagnostic);
});
