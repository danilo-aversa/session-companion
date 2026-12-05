import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,readFile,rm,stat} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {forkDraft,draftPath} from "../../../src/domain/studio/source.ts";
import {parsePatch} from "../../../src/domain/studio/patch.ts";
import {validatePackageArchive} from "../../../src/domain/adventure/package.ts";
import {componentRegistry,componentExample,geometryExamples} from "../../../src/domain/studio/catalog.ts";
import {REGISTRY,KINDS,MATERIALS,CONNECTION_KINDS} from "../../../src/domain/map/registry.ts";
import {MAP_LIMITS,LAYERS} from "../../../src/domain/map/contracts.ts";
import {validateMap,compileFloor} from "../../../src/domain/map/geometry.ts";
import {archive,sourceEntries,hash,hashes} from "./original-adventure.mjs";
const cli=(...args)=>{const r=spawnSync(process.execPath,["scripts/studio.mjs",...args],{encoding:"utf8",timeout:30000});assert.ok(!r.error,"CLI launch");return {status:r.status,data:JSON.parse(r.status===0?r.stdout:r.stderr)};};
const parse=x=>JSON.parse(Buffer.from(x).toString("utf8"));
test("E external revision CLI review/apply, deterministic new package and no overwrite",async()=>{
 const root=await mkdtemp(join(tmpdir(),"sc-qa-e-patch-"));
 try{
  const raw=archive(sourceEntries()),base=join(root,"base.scadventure"),patch=join(root,"patch.json"),out=join(root,"new.scadventure");await writeFile(base,raw);
  const draft=await forkDraft(raw,"r2"),chapter="chapters/repair.md";
  const ops=[["manifest.json",JSON.stringify({...parse(draft.files.get("manifest.json")),revision:"r3"})],[chapter,Buffer.from(draft.files.get(chapter)).toString("utf8").replace("Un esito incerto costa tempo","Un esito incerto costa sette minuti")]].map(([path,data])=>({op:"replace",path,expectedSha256:hash(draft.files.get(path)),payload:{encoding:"utf8",data}}));
  const p={schemaVersion:1,adventureId:draft.adventureId,baseRevision:"r1",baseDigest:hash(raw),targetRevision:"r3",operations:ops};await writeFile(patch,JSON.stringify(p));
  const review=cli("review",base,patch,"r2");assert.equal(review.status,0,JSON.stringify(review.data));assert.equal(review.data.exported,false);assert.equal(review.data.review.files.length,2);
  await assert.rejects(stat(out),e=>e.code==="ENOENT");
  const apply=cli("apply",base,patch,"r2",out);assert.equal(apply.status,0,JSON.stringify(apply.data));assert.equal(apply.data.packageDigest,review.data.packageDigest);
  const candidate=await validatePackageArchive(await readFile(out));assert.equal(candidate.adventure.manifest.revision,"r3");assert.equal(candidate.digest,review.data.packageDigest);
  const old=await validatePackageArchive(raw);for(const [path,data] of old.files)if(!ops.some(o=>o.path===path))assert.equal(hash(candidate.files.get(path)),hash(data));
  assert.deepEqual(await readFile(base),raw);assert.notEqual(cli("apply",base,patch,"r2",out).status,0);assert.equal(hash(await readFile(out)),candidate.digest);
  p.baseDigest="0".repeat(64);await writeFile(patch,JSON.stringify(p));const denied=join(root,"denied.scadventure");
  assert.notEqual(cli("apply",base,patch,"r2",denied).status,0);await assert.rejects(stat(denied),e=>e.code==="ENOENT");
  assert.deepEqual(hashes(old.files),hashes(sourceEntries()));
 }finally{await rm(root,{recursive:true,force:true});}
});
test("E exact machine-readable registry and all 14 component examples use real map authority",()=>{
 const c=componentRegistry();assert.deepEqual(c.elements,REGISTRY);assert.deepEqual(c.layers,LAYERS);assert.deepEqual(c.materials,MATERIALS);assert.deepEqual(c.connections,CONNECTION_KINDS);assert.deepEqual(c.limits,MAP_LIMITS);
 for(const kind of KINDS){const source=componentExample(kind),map=validateMap(source);assert.ok(map.floors.some(f=>f.elements.some(e=>e.kind===kind)));for(const f of map.floors)assert.ok(compileFloor(map,f.id).elements.length);}
 const all=geometryExamples();assert.deepEqual(Object.keys(all).sort(),["arc","circle","path","polygon","rectangle"]);for(const [kind,g] of Object.entries(all))assert.equal(g.kind,kind);
});
test("E patch schema path constraints agree with runtime on canonical and rejected paths",async()=>{
 const schema=JSON.parse(await readFile("src/domain/studio/patch.schema.json","utf8")),p=schema.$defs.path,pattern=new RegExp(p.pattern);
 for(const path of ["manifest.json","interactions/session.json","chapters/a.md","chapters/long-dir/x.md","entities/person.json","maps/plan.json","assets/pic.png","assets/pic.jpeg","assets/pic.webp","../escape.md","assets/active.svg","chapters/a/../x.md","chapters/a.md\n","chapters/a.md\r","CHAPTERS/a.md","chapters/a.b.md","chapters//x.md","/manifest.json","chapters/"+"a".repeat(241)+".md"]){
  const accepted=path.length<=p.maxLength&&pattern.test(path);assert.equal(accepted,draftPath(path),"Schema/runtime path disagreement: "+JSON.stringify(path));
 }
 const envelope={schemaVersion:1,adventureId:"qa",baseRevision:"r1",baseDigest:"0".repeat(64),targetRevision:"r2",operations:[{op:"add",path:"chapters/a.md",payload:{encoding:"utf8",data:"test"}}]};
 assert.deepEqual(parsePatch(Buffer.from(JSON.stringify(envelope))),envelope);
 assert.equal(schema.properties.operations.maxItems,512);assert.deepEqual(schema.$defs.payload.properties.encoding.enum,["utf8","base64"]);
});

test("E independently inspect actual generated kit, exact inventory, published examples and source parity",async()=>{
 const root=await mkdtemp(join(tmpdir(),"sc-qa-e-kit-"));
 try{
  const path=join(root,"kit.zip"),second=join(root,"second.zip");
  for(const out of [path,second]){
   const run=spawnSync(process.execPath,["scripts/authoring-kit.mjs",out],{encoding:"utf8",timeout:120000});
   assert.equal(run.status,0,run.stderr);
  }
  const raw=await readFile(path);assert.deepEqual(raw,await readFile(second));
  // Independent system ZIP reader rather than trusting generator's own checksum verification.
  const entries=spawnSync("unzip",["-Z1",path],{encoding:"utf8"});assert.equal(entries.status,0);
  const names=entries.stdout.trim().split("\n");assert.equal(new Set(names.map(n=>n.toLowerCase())).size,names.length);
  for(const n of names)assert.ok(/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.[a-z0-9]+$/.test(n)&&!/(?:^|\/)(?:secrets|credentials|node_modules)(?:\/|\.)/i.test(n)&&(!/(?:^|\/)private(?:\/|\.)/i.test(n)||n.startsWith("fixtures/iteration-a/")),"Unexpected kit path "+n);
  const get=n=>{const x=spawnSync("unzip",["-p",path,n],{maxBuffer:16*1024*1024});assert.equal(x.status,0,"Missing kit entry "+n);return x.stdout;};
  const m=parse(get("kit-manifest.json"));
  const sha=spawnSync("git",["rev-parse","HEAD"],{encoding:"utf8"});assert.equal(sha.status,0);assert.equal(m.commit,sha.stdout.trim());assert.equal(m.node,(await readFile(".nvmrc","utf8")).trim());
  assert.deepEqual(m.schemas,{package:[1,2,3],interaction:[1],map:[1],character:[1],patch:[1]});
  const {UTILITY_KINDS,TOOL_LIMITS,LIVE_TOOLS_SUPPORTED}=await import("../../../src/domain/session-tools/contracts.ts");
  const utilities=parse(get("catalog/utilities.json"));assert.deepEqual(utilities.kinds,UTILITY_KINDS);assert.deepEqual(utilities.limits,TOOL_LIMITS);assert.equal(utilities.remoteSupported,LIVE_TOOLS_SUPPORTED);assert.deepEqual(utilities.predicates,["eq","lt","lte","gt","gte","all","any","not"]);assert.deepEqual(utilities.effects,["set","increment","request-disclosure"]);
  const interactive=await validatePackageArchive(get("examples/sluice-switch/adventure.scadventure")),template=await validatePackageArchive(get("templates/interactive/adventure.scadventure"));assert.equal(interactive.adventure.manifest.schemaVersion,3);assert.equal(template.adventure.manifest.schemaVersion,3);assert.ok(interactive.adventure.interactions.actions.length>0);
  assert.deepEqual(m.files.map(x=>x.path).sort(),names.filter(n=>n!=="kit-manifest.json").sort());
  for(const x of m.files){const data=get(x.path);assert.equal(data.length,x.bytes);assert.equal(hash(data),x.sha256);}
  for(const n of names.filter(n=>n.startsWith("src/")&&n.endsWith(".json")))assert.deepEqual(get(n),await readFile(n.replace(/-schema\.json$/,".schema.json")));
  const reg=parse(get("catalog/registry.json"));assert.deepEqual(reg.elements,REGISTRY);assert.deepEqual(reg.layers,LAYERS);assert.deepEqual(reg.materials,MATERIALS);assert.deepEqual(reg.limits,MAP_LIMITS);
  for(const kind of KINDS)validateMap(parse(get("catalog/components/"+kind+".json")));
  for(const n of names.filter(n=>n.endsWith(".scadventure")))await validatePackageArchive(get(n));
  const d=await forkDraft(get("examples/last-sluice/adventure.scadventure"),"r2");
  const {stagePatch}=await import("../../../src/domain/studio/patch.ts");
  const staged=await stagePatch(d,get("examples/last-sluice/revision-patch.json"));assert.equal(staged.review.targetRevision,"r2");
  const diagnostics=parse(get("negative/diagnostics.json"));assert.equal(diagnostics.length,KINDS.length+7);
  for(const row of diagnostics){
   const code=row.diagnostic.code,match=e=>e.diagnostic?.code===code;
   if(row.path==="negative/stale-patch.json")await assert.rejects(stagePatch(d,get(row.path)),match);
   else if(row.path==="negative/interaction-overflow.json"){const {validateInteractionDocument}=await import("../../../src/domain/session-tools/validate.ts");assert.throws(()=>validateInteractionDocument(parse(get(row.path)),interactive.adventure),match);}
   else if(row.path.startsWith("negative/components/"))assert.throws(()=>validateMap(parse(get(row.path))),match);
   else {const {geometryValue}=await import("../../../src/domain/map/curves.ts");assert.throws(()=>geometryValue(parse(get(row.path)),"geometry"),match);}
  }
 }finally{await rm(root,{recursive:true,force:true});}
});
