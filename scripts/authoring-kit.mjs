#!/usr/bin/env node
import {readFile,writeFile,mkdir,readdir} from "node:fs/promises";
import {execFileSync} from "node:child_process";
import {dirname,join,resolve} from "node:path";
import {KIT_VERSION} from "../src/domain/studio/contracts.ts";
import {componentRegistry,componentExample,geometryExamples} from "../src/domain/studio/catalog.ts";
import {interactionExample} from "../src/domain/session-tools/example.ts";
import {UTILITY_KINDS,TOOL_LIMITS} from "../src/domain/session-tools/contracts.ts";
import {originalExample} from "../src/domain/studio/example.ts";
import {templateFiles} from "../src/domain/studio/templates.ts";
import {forkDraft,jsonBytes,ordered,utf8} from "../src/domain/studio/source.ts";
import {stagePatch} from "../src/domain/studio/patch.ts";
import {validateMap} from "../src/domain/map/geometry.ts";
import {compileGeometry} from "../src/domain/map/curves.ts";
import {newBudget} from "../src/domain/map/kernel.ts";
import {PackageError} from "../src/domain/adventure/contracts.ts";
import {validatePackageArchive} from "../src/domain/adventure/package.ts";
import {digestBytes,writeZip,unzip} from "../src/domain/adventure/zip.ts";
const root=resolve(import.meta.dirname,".."),files=new Map(),output=process.argv[2]??"public/authoring-kit.zip";
const commit=execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim();if(!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit))throw Error("Exact source commit required");
const dirty=execFileSync("git",["status","--porcelain","--untracked-files=no"],{cwd:root,encoding:"utf8"}).trim();if(dirty)throw Error("Commit tracked source before generating exact kit");
const add=(path,bytes)=>{if(files.has(path))throw Error("Repeated kit path");files.set(path,bytes instanceof Uint8Array?bytes:utf8(bytes));};
const kitPath=path=>path.replace(/\.schema\.json$/,"-schema.json");
const copy=async path=>{const b=new Uint8Array(await readFile(join(root,path)));if(path.startsWith("docs/")&&path.endsWith(".md"))add(kitPath(path),new TextDecoder().decode(b).replaceAll(".schema.json","-schema.json"));else add(kitPath(path),b);};
async function copyTree(path){for(const e of (await readdir(join(root,path),{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){const p=path+"/"+e.name;if(e.isDirectory())await copyTree(p);else if(e.isFile())await copy(p);else throw Error("Unsupported kit entry");}}
async function sample(prefix,source){for(const [p,b] of ordered(source))add(prefix+"/source/"+p,b);const bytes=writeZip(ordered(source));const p=await validatePackageArchive(bytes);add(prefix+"/adventure.scadventure",bytes);return p;}
async function expectNegative(fn){try{await fn();}catch(e){if(e instanceof PackageError)return e.diagnostic;throw e;}throw Error("Negative fixture unexpectedly validated");}
for(const p of ["docs/authoring/ai-workflow.md","docs/authoring/narrative-standard.md","docs/authoring/spatial-standard.md","docs/authoring/iteration-a-contract.md","docs/authoring/iteration-a-guide.md","docs/authoring/iteration-b-contract.md","docs/authoring/iteration-c-contract.md","docs/authoring/iteration-e-contract.md","docs/core/iteration-e.md","docs/core/iteration-f.md","docs/authoring/iteration-f-contract.md","src/domain/adventure/manifest-v3.schema.json","src/domain/adventure/manifest.schema.json","src/domain/adventure/manifest-v2.schema.json","src/domain/adventure/entity.schema.json","src/domain/map/map.schema.json","src/domain/character/character.schema.json","src/domain/studio/patch.schema.json",".nvmrc","package.json","package-lock.json"]) {
 // ZIP canonical paths reject dot-leading files; portable node-version alias.
 if(p===".nvmrc")add("node-version.txt",new Uint8Array(await readFile(join(root,p))));else await copy(p);
}
const registry=componentRegistry(),mapSchema=JSON.parse(new TextDecoder().decode(files.get("src/domain/map/map-schema.json")));
add("catalog/registry.json",jsonBytes({...registry,geometryParameters:mapSchema.$defs.geometry,segmentParameters:mapSchema.$defs.segment,elementParameters:mapSchema.$defs.element,regionParameters:mapSchema.$defs.region,connectionParameters:mapSchema.$defs.connection}));
const negatives=[];
for(const [kind,g] of Object.entries(geometryExamples())){compileGeometry(g,"geometry/"+kind,newBudget());add("catalog/geometry/"+kind+".json",jsonBytes(g));const bad={...g,kind:"unsupported"};const {geometryValue}=await import("../src/domain/map/curves.ts");const diagnostic=await expectNegative(()=>geometryValue(bad,"geometry/"+kind));add("negative/geometry/"+kind+".json",jsonBytes(bad));negatives.push({path:"negative/geometry/"+kind+".json",diagnostic});}
for(const kind of Object.keys(registry.elements)){const example=componentExample(kind);validateMap(example,"catalog/"+kind);add("catalog/components/"+kind+".json",jsonBytes(example));const bad=structuredClone(example);bad.floors[0].elements.find(e=>e.id==="example").height=0;const diagnostic=await expectNegative(()=>validateMap(bad,"catalog/"+kind));add("negative/components/"+kind+".json",jsonBytes(bad));negatives.push({path:"negative/components/"+kind+".json",diagnostic});}
const reference=["# Supported component catalog","Generated from runtime REGISTRY, LAYERS and exact map schema. All positive complete-map examples pass validateMap; negative examples deliberately fail. Actual production preview requires Studio; not executed by this CLI.","","| Kind | Layer | Closed | Geometry | Validated example |","| --- | --- | --- | --- | --- |",...Object.entries(registry.elements).map(([k,v])=>"| "+k+" | "+v.layer+" | "+v.closed+" | "+v.geometries.join(", ")+" | [source](components/"+k+".json) |"),"","## Geometry kinds",...Object.keys(geometryExamples()).map(k=>"- ["+k+"](geometry/"+k+".json)"),"","Exact field definitions: [map schema](../src/domain/map/map-schema.json), [machine-readable registry](registry.json). Door/window require a straight host with exact interval; door, stairs, ramp, bridge, shaft and lift require topology connections. Vertical connector rise must match floors and an upper aperture. No arbitrary CSG, CAD or active behaviors. See [Spatial Standard](../docs/authoring/spatial-standard.md)."];
add("catalog/README.md",reference.join("\n")+"\n");
await sample("templates/blank",templateFiles("blank","template-blank","Blank adventure"));
await sample("templates/mapped",templateFiles("mapped","template-mapped","Mapped adventure"));
await sample("templates/interactive",templateFiles("interactive","template-interactive","Interactive adventure"));
await sample("examples/sluice-switch",interactionExample());add("catalog/utilities.json",jsonBytes({schemaVersion:1,kinds:UTILITY_KINDS,limits:TOOL_LIMITS,predicates:["eq","lt","lte","gt","gte","all","any","not"],effects:["set","increment","request-disclosure"],remoteSupported:false}));
const original=await sample("examples/last-sluice",originalExample());
add("examples/last-sluice/brief.md","# Brief\nSystem-neutral, 90 minutes, three to five players; tense floodgate emergency, no mandatory combat, fictional abstraction rather than engineering simulation.\n");
add("examples/last-sluice/plan.md","# Plan\nIntake office -> service door -> curved control chamber -> repair, diversion or evacuation. Clue via ledger, watermarks or keeper. Furnishing supports work and cover; mechanical apparatus abstracted in prose. 10/20/35/15 minutes plus 10 reserve.\n");
const d=await forkDraft(original.bytes,"r2"),chapter="chapters/session.md",manifest="manifest.json",m=JSON.parse(new TextDecoder().decode(d.files.get(manifest))),chapterText=new TextDecoder().decode(d.files.get(chapter));
const patch={schemaVersion:1,adventureId:d.adventureId,baseRevision:d.base.revision,baseDigest:d.base.digest,targetRevision:"r2",operations:[{op:"replace",path:manifest,expectedSha256:await digestBytes(d.files.get(manifest)),payload:{encoding:"utf8",data:JSON.stringify({...m,revision:"r2"},null,2)+"\n"}},{op:"replace",path:chapter,expectedSha256:await digestBytes(d.files.get(chapter)),payload:{encoding:"utf8",data:chapterText.replace("A floodgate is jammed open.","A floodgate is jammed open after a night of storms.")}}]};
const patchBytes=jsonBytes(patch);const staged=await stagePatch(d,patchBytes);add("examples/last-sluice/revision-patch.json",patchBytes);add("examples/last-sluice/review.json",jsonBytes({files:staged.review.files,ids:staged.review.ids,referencesChanged:staged.review.referencesChanged,visibilityChanged:staged.review.visibilityChanged,geometryChanged:staged.review.geometryChanged}));
const badPatch={...patch,baseDigest:"0".repeat(64)};const patchDiagnostic=await expectNegative(()=>stagePatch(d,jsonBytes(badPatch)));add("negative/stale-patch.json",jsonBytes(badPatch));negatives.push({path:"negative/stale-patch.json",diagnostic:patchDiagnostic});
add("negative/diagnostics.json",jsonBytes(negatives));
await copyTree("fixtures/iteration-a");await copyTree("fixtures/iteration-b");
add("brief-template.md","# Adventure brief\nLanguage, system/edition, player count and level, duration, setting, tone, stakes, required maps, content boundaries, user-authorized references, assumptions.\n");
add("review-checklist.md","# Review\nConfirm actual CLI validation, package digest, structural invariants, references, private visibility, playable narrative/alternatives/pacing, actual Reader and map preview, unchanged files/IDs, explicit approval. Editorial style is not a structural gate.\n");
const node=new TextDecoder().decode(files.get("node-version.txt")).trim();
add("README.md",["# Session Companion AI Authoring Kit "+KIT_VERSION,"","Exact software commit: "+commit,"Pinned Node: "+node,"","Read [workflow](docs/authoring/ai-workflow.md), [Narrative Standard](docs/authoring/narrative-standard.md), [Spatial Standard](docs/authoring/spatial-standard.md), [catalog](catalog/README.md), [Studio contract](docs/authoring/iteration-e-contract.md). Templates, original Last Sluice and earlier A/B examples are included. No private source, AI credentials or executable generated adventure content.","","## Actual CLI setup","This kit contains public authoring material and schemas; it is not a standalone executable runtime. Clone the public repository, checkout "+commit+", use pinned Node and npm ci. Then run:","", "    node scripts/adventure.mjs pack /path/to/kit/examples/last-sluice/source new.scadventure","    node scripts/adventure.mjs validate new.scadventure","    node scripts/studio.mjs review /path/to/kit/examples/last-sluice/adventure.scadventure /path/to/kit/examples/last-sluice/revision-patch.json r2","    node scripts/studio.mjs apply /path/to/kit/examples/last-sluice/adventure.scadventure /path/to/kit/examples/last-sluice/revision-patch.json r2 new-r2.scadventure","","Validate every new source, inspect real Studio/Reader/map preview, review editorial quality and explicitly approve. Actual CLI validation at kit generation proves structure only, not playtest or external AI execution. Inventory hashes in kit-manifest.json cover every other entry; no signature or publisher authentication implied.",""].join("\n"));
const inventory=await Promise.all([...ordered(files)].map(async([path,b])=>({path,bytes:b.byteLength,sha256:await digestBytes(b)})));
add("kit-manifest.json",jsonBytes({kitVersion:KIT_VERSION,commit,schemas:{package:[1,2,3],interaction:[1],map:[1],character:[1],patch:[1]},node,files:inventory}));
const limits={archive:32*1024*1024,total:32*1024*1024,entries:1024,entry:()=>8*1024*1024},bytes=writeZip(ordered(files),limits),check=await unzip(bytes,limits);
for(const row of inventory)if(check.get(row.path)?.length!==row.bytes||await digestBytes(check.get(row.path))!==row.sha256)throw Error("Kit inventory mismatch");
await mkdir(dirname(resolve(output)),{recursive:true});await writeFile(resolve(output),bytes);
console.log(JSON.stringify({ok:true,kitVersion:KIT_VERSION,commit,bytes:bytes.length,digest:await digestBytes(bytes),files:files.size,components:Object.keys(registry.elements).length,geometryKinds:Object.keys(geometryExamples()).length,negativeCases:negatives.length,originalDigest:original.digest,patchCandidate:staged.review.candidateDigest}));
