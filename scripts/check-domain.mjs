// Supplemental dependency-free checks; requires a globally available tsc.
// This does not test the React build, IndexedDB runtime or UI.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
const out=await mkdtemp(join(tmpdir(),"sc-domain-"));
try {
  execFileSync("tsc",["--strict","--noUncheckedIndexedAccess","--exactOptionalPropertyTypes","--noUnusedLocals","--noUnusedParameters","--target","ES2022","--module","ES2022","--lib","ES2022,DOM","--outDir",out,"src/domain/manifest.ts","src/data/library.ts","src/app/router.ts","src/app/preferences.ts"],{stdio:"inherit"});
  await writeFile(join(out,"package.json"),'{"type":"module"}');
  const {parseManifest,parseBackup,MANIFEST_BYTES}=await import(pathToFileURL(join(out,"domain/manifest.js")).href);
  const {readRoute}=await import(pathToFileURL(join(out,"app/router.js")).href);
  const {readTheme,writeTheme,THEME_KEY}=await import(pathToFileURL(join(out,"app/preferences.js")).href);
  const a={schemaVersion:1,id:"synthetic",title:"Synthetic",summary:"<script>window.injected=true</script>"};
  const backup=adventures=>JSON.stringify({schemaVersion:1,kind:"session-companion-backup",adventures});
  let n=0;function check(name,fn){fn();n++;console.log("PASS",name);}
  check("manifest exact",()=>assert.deepEqual(parseManifest(JSON.stringify(a)),a));
  for(const [name,v] of [["invalid JSON","{"],["null","null"],["array","[]"],["version",JSON.stringify({...a,schemaVersion:2})],["unknown field",JSON.stringify({...a,script:"x"})],["oversize unicode",JSON.stringify({...a,summary:"é".repeat(MANIFEST_BYTES)})],["invalid id",JSON.stringify({...a,id:"../x"})],["blank title",JSON.stringify({...a,title:" "})],["prototype field",JSON.stringify(a).replace(/}$/ ,',"__proto__":{}}')]])check(name,()=>assert.throws(()=>parseManifest(v)));
  check("backup round trip",()=>assert.deepEqual(parseBackup(backup([a])).adventures,[a]));
  check("duplicate backup",()=>assert.throws(()=>parseBackup(backup([a,a]))));
  check("invalid backup",()=>assert.throws(()=>parseBackup(backup([a,{...a,id:""}]))));
  check("empty backup",()=>assert.deepEqual(parseBackup(backup([])).adventures,[]));
  check("route",()=>assert.deepEqual(readRoute("#/library/synthetic"),{page:"detail",id:"synthetic"}));
  check("bad route",()=>assert.deepEqual(readRoute("#/library/../"),{page:"library"}));
  check("settings",()=>assert.deepEqual(readRoute("#/settings"),{page:"settings"}));
  const base=JSON.stringify({...a,summary:""});const text=JSON.stringify({...a,summary:"x".repeat(MANIFEST_BYTES-base.length)});
  check("exact byte boundary",()=>assert.equal(parseManifest(text).summary.length,MANIFEST_BYTES-base.length));
  check("boundary+1",()=>assert.throws(()=>parseManifest(text+" ")));
  check("theme default",()=>assert.deepEqual(readTheme(()=>({getItem:()=>null})),{theme:"light",warning:null}));
  check("theme values",()=>{assert.equal(readTheme(()=>({getItem:()=>"<script>"})).theme,"light");assert.equal(readTheme(()=>({getItem:()=>"dark"})).theme,"dark");});
  check("theme save",()=>{const map=new Map();assert.equal(writeTheme("dark",()=>({setItem:(k,v)=>map.set(k,v)})).warning,null);assert.equal(map.get(THEME_KEY),"dark");});
  check("theme denied",()=>{const denied=()=>{throw Error("denied");};assert.ok(readTheme(denied).warning);assert.equal(writeTheme("dark",denied).theme,"dark");assert.ok(writeTheme("dark",denied).warning);});
  console.log(n+"/"+n+" checks passed (Node domain only)");
} finally { await rm(out,{recursive:true,force:true}); }
