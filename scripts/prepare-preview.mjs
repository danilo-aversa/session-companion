import {readFile,writeFile,mkdir,readdir,realpath} from "node:fs/promises";
import {resolve,join,dirname,relative} from "node:path";
import {execFileSync} from "node:child_process";
import {createHash} from "node:crypto";
import {unzip} from "../src/domain/adventure/zip.ts";
import {validatePackageArchive} from "../src/domain/adventure/package.ts";
import {startPreview,verifyPreview,PUBLIC_FILES} from "./preview-local.mjs";
const root=resolve(import.meta.dirname,".."),target=resolve(process.argv[2]??"local-preview"),sha=b=>createHash("sha256").update(b).digest("hex");
const commit=execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim();
if(execFileSync("git",["status","--porcelain","--untracked-files=no"],{cwd:root,encoding:"utf8"}).trim())throw Error("Commit source before packaging");
if(target===root||target===join(root,"dist"))throw Error("Use a new preview directory");
await mkdir(target,{recursive:false});const dir=await realpath(target);
const entries=[];
async function add(path,bytes){const dest=join(dir,path);await mkdir(dirname(dest),{recursive:true});await writeFile(dest,bytes,{flag:"wx"});entries.push({path,bytes:bytes.length,sha256:sha(bytes)});}
async function assets(path){for(const item of (await readdir(join(root,path),{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){if(item.isDirectory())await assets(path+"/"+item.name);else if(item.isFile())await add(path+"/"+item.name,await readFile(join(root,path,item.name)));else throw Error("Unexpected asset type");}}
for(const p of PUBLIC_FILES.map(f=>"dist/"+f))await add(p,await readFile(join(root,p)));
await assets("dist/assets");
const kit=await unzip(await readFile(join(dir,"dist/authoring-kit.zip")),{archive:32*1024*1024,total:32*1024*1024,entries:1024,entry:()=>8*1024*1024});
const km=JSON.parse(new TextDecoder().decode(kit.get("kit-manifest.json")));
if(km.commit!==commit)throw Error("Kit and build source differ");
if(!Array.isArray(km.files)||km.files.length!==kit.size-1||new Set(km.files.map(r=>r.path)).size!==km.files.length)throw Error("Kit inventory incomplete");
for(const row of km.files){const b=kit.get(row.path);if(!b||b.length!==row.bytes||sha(b)!==row.sha256)throw Error("Kit inventory mismatch: "+row.path);}
const sample=kit.get("examples/sluice-switch/adventure.scadventure"),p=await validatePackageArchive(sample);if(p.adventure.manifest.schemaVersion!==3||!p.adventure.interactions?.actions.length||!p.adventure.maps?.length)throw Error("Missing playable example");
await add("examples/sluice-switch.scadventure",sample);
await add("preview.mjs",await readFile(join(root,"scripts/preview-local.mjs")));
await add("START.md",await readFile(join(root,"docs/authoring/local-preview.md")));
entries.sort((a,b)=>a.path.localeCompare(b.path));
await writeFile(join(dir,"candidate.json"),JSON.stringify({format:"sc-local-preview-v1",commit,kitVersion:km.kitVersion,classification:"diagnostic-candidate-not-release",files:entries},null,2)+"\n",{flag:"wx"});
await verifyPreview(dir);
// Real HTTP request checks; no mock or external service. Keep the port private and ephemeral.
const {server,url}=await startPreview(dir,0);
try{
 for(const path of ["",...PUBLIC_FILES.filter(p=>p!=="index.html"),...entries.filter(e=>e.path.startsWith("dist/assets/")).map(e=>e.path.slice(5))]){
  const response=await fetch(url+path);const expected=entries.find(e=>e.path==="dist/"+(path||"index.html"));
  if(!response.ok||sha(Buffer.from(await response.arrayBuffer()))!==expected.sha256)throw Error("Preview HTTP mismatch "+path);
 }
 for(const path of ["candidate.json","examples/sluice-switch.scadventure","%2e%2e%2fSTART.md",".vite/manifest.json"])if((await fetch(url+path)).status!==404)throw Error("Unexpected public preview entry "+path);
 if((await fetch(url,{method:"POST"})).status!==405)throw Error("Unexpected preview mutation");
}finally{await new Promise((ok,fail)=>server.close(e=>e?fail(e):ok()));}
console.log(JSON.stringify({commit,kitVersion:km.kitVersion,sampleDigest:p.digest,files:entries.length,output:relative(root,dir),classification:"diagnostic-candidate-not-release"}));
