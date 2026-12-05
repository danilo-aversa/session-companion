import test from "node:test";
import assert from "node:assert/strict";
import {validatePackageArchive} from "../../../src/domain/adventure/package.ts";
import {makeDraft,editFiles,snapshotDigest,packDraft,validateDraft,forkDraft} from "../../../src/domain/studio/source.ts";
import {parsePatch,stagePatch} from "../../../src/domain/studio/patch.ts";
import {archive,sourceEntries,hashes,hash,identity,brief} from "./original-adventure.mjs";
const bytes=x=>Buffer.from(JSON.stringify(x));
const fpath="chapters/repair.md";
const decode=x=>Buffer.from(x).toString("utf8");
const doc=(draft,path)=>JSON.parse(decode(draft.files.get(path)));
const replacement=(d,path,data,encoding="utf8")=>({op:"replace",path,expectedSha256:hash(d.files.get(path)),payload:{encoding,data}});
const patchFor=(d,revision="r3")=>({schemaVersion:1,adventureId:d.adventureId,baseRevision:d.base.revision,baseDigest:d.base.digest,expectedDraftDigest:d.digest,targetRevision:revision,operations:[replacement(d,"manifest.json",JSON.stringify({...doc(d,"manifest.json"),revision})),replacement(d,fpath,decode(d.files.get(fpath)).replace("Un esito incerto costa tempo","Un esito incerto costa sette minuti"))]});
const base=()=>forkDraft(archive(sourceEntries()),"r2");
const error=(code)=>e=>e?.name==="PackageError"&&(!code||e.diagnostic?.code===code)&&typeof e.diagnostic?.path==="string";
test("E draft exact bytes, independent digest, invalid interim edits and explicit validation",async()=>{
 const original=sourceEntries(),d=await makeDraft(identity.id,null,"r1",original,{brief:JSON.stringify(brief),plan:"Two connected rooms",review:"Pending"});
 const inventory=Object.entries(hashes(original)).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([p,h])=>[p,original.get(p).length,h]);
 assert.equal(d.digest,hash(Buffer.from(JSON.stringify([1,d.adventureId,null,"r1",d.metadata.brief,d.metadata.plan,d.metadata.review,inventory]))));
 assert.equal((await validateDraft(d)).ok,true);
 const next={...d,version:d.version+1,files:editFiles(d.files,[{kind:"replace",path:fpath,bytes:Buffer.from("# invalid") }])};next.digest=await snapshotDigest(next);
 const rejected=await validateDraft(next);assert.equal(rejected.ok,false);assert.equal(rejected.version,next.version);assert.equal(rejected.digest,next.digest);assert.ok(rejected.diagnostic.path);assert.ok(rejected.diagnostic.code);
 assert.deepEqual(hashes(d.files),hashes(original));assert.notEqual(next.digest,d.digest);
 assert.equal((await validateDraft({...d,digest:"0".repeat(64)})).ok,false);
});
test("E fork retains exact base digest, new manifest revision, raw untouched files",async()=>{
 const raw=archive(sourceEntries()),p=await validatePackageArchive(raw),d=await forkDraft(raw,"r2");
 assert.deepEqual(d.base,{id:identity.id,revision:"r1",digest:hash(raw)});assert.equal(d.targetRevision,"r2");
 for(const [path,data] of p.files)assert.equal(hash(d.files.get(path)),hash(data));
 assert.equal(doc(d,"manifest.json").revision,"r1");assert.equal((await validateDraft(d)).diagnostic.code,"STUDIO_REVISION");await assert.rejects(forkDraft(raw,"r1"),error("STUDIO_REVISION"));
 const edited={...d,files:editFiles(d.files,[{kind:"replace",path:"manifest.json",bytes:bytes({...doc(d,"manifest.json"),revision:"r2"})}])};edited.digest=await snapshotDigest(edited);
 const approved=await packDraft(edited);assert.equal(approved.adventure.manifest.revision,"r2");assert.equal(approved.digest,hash(approved.bytes));
});
test("E successful atomic patch reviews only affected paths/IDs and preserves original",async()=>{
 const d=await base(),before=hashes(d.files),p=patchFor(d),stage=await stagePatch(d,bytes(p));
 assert.equal(stage.review.draftId,d.id);assert.equal(stage.review.version,d.version);assert.equal(stage.review.digest,d.digest);assert.equal(stage.review.candidateDigest,stage.draft.digest);
 assert.equal(stage.review.targetRevision,"r3");assert.equal(stage.review.priorAdventure.manifest.revision,"r1");assert.equal(stage.review.adventure.manifest.revision,"r3");assert.deepEqual(stage.review.files.map(x=>x.path).sort(),[fpath,"manifest.json"].sort());
 for(const x of stage.review.files){assert.equal(x.before,before[x.path]);assert.equal(x.after,hash(stage.draft.files.get(x.path)));assert.equal(x.beforeBytes,d.files.get(x.path).length);}
 assert.ok(stage.review.ids.some(x=>x.scope==="section/repair"&&x.id==="filter"&&x.kind==="changed"));assert.equal(stage.review.geometryChanged,false);assert.equal(stage.review.visibilityChanged,false);assert.equal(stage.review.referencesChanged,false);
 assert.deepEqual(hashes(d.files),before);for(const path of Object.keys(before))if(!p.operations.some(o=>o.path===path))assert.equal(hash(stage.draft.files.get(path)),before[path]);
 const approved=await packDraft(stage.draft);assert.equal(approved.adventure.manifest.revision,"r3");
});
for(const [name,mutate,code] of [
 ["stale base digest",p=>p.baseDigest="1".repeat(64),"PATCH_BASE"],
 ["stale revision",p=>p.baseRevision="wrong","PATCH_BASE"],
 ["foreign adventure",p=>p.adventureId="wrong","PATCH_BASE"],
 ["stale draft digest",p=>p.expectedDraftDigest="1".repeat(64),"PATCH_STALE"],
 ["old file hash",p=>p.operations[1].expectedSha256="1".repeat(64),"PATCH_CONFLICT"],
 ["traversal",p=>p.operations[1].path="../escape.md","PATCH_PATH"],
 ["duplicate case-fold path",p=>p.operations.push({...p.operations[1]}),"PATCH_PATH"],
 ["unknown op",p=>p.operations[1].op="execute","PATCH_SCHEMA"],
 ["wrong target",p=>p.targetRevision="r1","STUDIO_REVISION"],
 ["no manifest",p=>p.operations.shift(),"PATCH_REVISION"],
 ["wrong manifest identity",p=>{const m=JSON.parse(p.operations[0].payload.data);m.id="wrong";p.operations[0].payload.data=JSON.stringify(m);},"STUDIO_REVISION"],
 ["invalid utf8 encoding",p=>p.operations[1].payload.encoding="unknown","PATCH_PAYLOAD"],
 ["invalid base64",p=>p.operations[1].payload={encoding:"base64",data:"abc!"},"PATCH_PAYLOAD"],
 ["oversized operation count",p=>p.operations=Array(513).fill(p.operations[1]),"PATCH_SCHEMA"],
 ["removed referenced entity",(p,d)=>p.operations.push({op:"remove",path:"entities/service-card.json",expectedSha256:hash(d.files.get("entities/service-card.json"))}),null],
 ["geometry invalid",(p,d)=>{const m=doc(d,"maps/tideworks.json");m.floors[0].elements[4].host.end=3900;p.operations.push(replacement(d,"maps/tideworks.json",JSON.stringify(m)));},null],
 ["active content",p=>p.operations[1].payload.data="# Heading {#ok}\n\n<script>void 0</script>",null],
 ["unknown field",p=>p.force=true,"STUDIO_SCHEMA"]
])test("E patch rejects "+name+" without mutation",async()=>{const d=await base(),before=hashes(d.files),digest=d.digest,p=patchFor(d);mutate(p,d);await assert.rejects(stagePatch(d,bytes(p)),error(code));assert.deepEqual(hashes(d.files),before);assert.equal(d.digest,digest);assert.equal(await snapshotDigest(d),digest);});
test("E explicit visibility, reference and geometry changes are visible in impact report",async()=>{
 const d=await base(),p=patchFor(d);
 const m=doc(d,"maps/tideworks.json");m.floors[0].elements[5].geometry.bounds.x+=100;
 const e=doc(d,"entities/service-card.json");e.visibility="public";e.relationships=[{type:"npc",id:"mira"}];
 p.operations.push(replacement(d,"maps/tideworks.json",JSON.stringify(m)),replacement(d,"entities/service-card.json",JSON.stringify(e)));
 const {review}=await stagePatch(d,bytes(p));assert.equal(review.visibilityChanged,true);assert.equal(review.referencesChanged,true);assert.equal(review.geometryChanged,true);assert.ok(review.ids.some(x=>x.id==="bench"&&x.kind==="changed"));
});
test("E strict patch parser rejects duplicated keys and unknown schema",()=>{const p={schemaVersion:2};assert.throws(()=>parsePatch(bytes(p)),error());assert.throws(()=>parsePatch(Buffer.from('{"schemaVersion":1,"schemaVersion":1}')),error());});
test("E source multi-edit abort, safe paths and no alias mutation",async()=>{
 const d=await base(),before=hashes(d.files);assert.throws(()=>editFiles(d.files,[{kind:"replace",path:fpath,bytes:Buffer.from("new")},{kind:"remove",path:"missing.md"}]),error());assert.deepEqual(hashes(d.files),before);
 for(const path of ["../manifest.json","assets/a.svg","chapters/a/../b.md","chapters/./x.md","/manifest.json","C:/manifest.json"]){assert.throws(()=>editFiles(d.files,[{kind:"add",path,bytes:Buffer.from("x")}]),error());}
 const data=Buffer.from("x"),next=editFiles(d.files,[{kind:"replace",path:fpath,bytes:data}]);data[0]=121;assert.equal(decode(next.get(fpath)),"x");
});

test("E optional draft digest accepted only for pristine fork, never modified draft",async()=>{
 const d=await base(),p=patchFor(d);delete p.expectedDraftDigest;
 assert.equal(d.baseSnapshotDigest,d.digest);assert.equal((await stagePatch(d,bytes(p))).review.targetRevision,"r3");
 const changed={...d,metadata:{...d.metadata,review:"Local edit since fork"},version:d.version+1};changed.digest=await snapshotDigest(changed);
 await assert.rejects(stagePatch(changed,bytes(p)),error("PATCH_STALE"));
 p.expectedDraftDigest=changed.digest;assert.equal((await stagePatch(changed,bytes(p))).review.targetRevision,"r3");
});
