// Local-only qualification driver. No workflow dispatch, deployment, browser install or implicit baseline update.
import {spawnSync} from "node:child_process";
import {mkdtemp,readFile,writeFile,access} from "node:fs/promises";
import {tmpdir,cpus,totalmem,platform,arch,release} from "node:os";
import {resolve,join} from "node:path";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../..",import.meta.url));
const out=await mkdtemp(join(tmpdir(),"sc-foundation-qa-"));
const expected=process.argv[2];
if(!expected||!/^([a-f0-9]{40}|[a-f0-9]{64})$/.test(expected))throw Error("Usage: node tests/qa/qualify.mjs <exact candidate SHA>");
const npm=process.platform==="win32"?"npm.cmd":"npm";
const records=[];
const env={...process.env,QA_CANDIDATE_SHA:expected};
const git=(...args)=>spawnSync("git",args,{cwd:root,encoding:"utf8"});
const head=git("rev-parse","HEAD");
const dirty=git("status","--porcelain");
if(head.status!==0||head.stdout.trim()!==expected||dirty.status!==0||dirty.stdout.trim())throw Error("Requires clean checkout at exact candidate SHA; no automatic reset or rebase");
function mark(id,status,reason){records.push({id,status,reason});console.log(id,status,reason);}
async function run(id,command,args,extra={}){
  const filename=resolve(out,id+".log");
  const started=Date.now();
  const result=spawnSync(command,args,{cwd:root,env:{...env,...extra},encoding:"utf8",maxBuffer:64*1024*1024,shell:process.platform==="win32"&&command===npm});
  await writeFile(filename,(result.stdout??"")+(result.stderr??"")+(result.error?String(result.error):""));
  const status=result.status===0?"PASS":"FAIL";
  records.push({id,status,command,args,exitCode:result.status,durationMs:Date.now()-started,log:filename});
  console.log(id,status,filename);return result.status===0;
}
const expectedNode=(await readFile(resolve(root,".nvmrc"),"utf8")).trim().replace(/^v/,"");
mark("toolchain",process.versions.node===expectedNode?"PASS":"FAIL","Node "+process.versions.node+" expected "+expectedNode);
const node=process.execPath;
const stripFlags=Number(process.versions.node.split(".")[0])===22?["--experimental-strip-types"]:[];
await run("qa-domain",node,[...stripFlags,"--test","tests/qa/manifest.node.mjs","tests/qa/schema.node.mjs"]);
await run("qa-offline-policy",node,["--test","tests/qa/offline.node.mjs"]);
let lock=true;try{await access(resolve(root,"package-lock.json"));}catch{lock=false;}
mark("lockfile",lock?"PASS":"FAIL",lock?"package-lock.json present":"No reproducible npm install without actual lockfile");
const installed=lock&&await run("npm-ci",npm,["ci"]);
if(!installed){
  if(!lock)mark("npm-ci","NOT_RUN","Missing lockfile");
  for(const id of ["lint","typecheck","unit","build","audit","qa-ui-contract","qa-dev","qa-production","qa-update"])mark(id,"NOT_RUN","Dependency installation unavailable");
}else{
  await run("lint",npm,["run","lint"]);
  await run("typecheck",npm,["run","typecheck"]);
  await run("unit",npm,["test"]);
  const built=await run("build",npm,["run","build"]);
  await run("audit",npm,["audit","--json","--audit-level=high"]);
  await run("qa-ui-contract",node,["--test","tests/qa/ui-contract.node.mjs"]);
  const pw=["node_modules/@playwright/test/cli.js","test","-c"];
  await run("qa-dev",node,[...pw,"tests/qa/playwright.config.mjs"]);
  if(built){
    await run("qa-production",node,[...pw,"tests/qa/production.config.mjs"],{QA_VISUAL_MODE:"compare"});
    if(process.env.QA_UPDATE_A)await run("qa-update",node,[...pw,"tests/qa/update.config.mjs"],{QA_UPDATE_B:resolve(root,"dist")});
    else mark("qa-update","NOT_RUN","Supply QA_UPDATE_A pointing to a real prior build; cannot fabricate an update candidate");
  }else for(const id of ["qa-production","qa-update"])mark(id,"NOT_RUN","Build failed");
}
const result={candidate:expected,environment:{node:process.version,platform:platform(),arch:arch(),os:release(),cpu:cpus()[0]?.model,logicalCpus:cpus().length,ramBytes:totalmem()},records,manualGates:["actual Pages publication and commit verification","physical device coverage","human accessibility and visual review","audit findings triage","Direction exact integrated acceptance"]};
await writeFile(resolve(out,"qualification.json"),JSON.stringify(result,null,2));
console.log("Evidence:",out);
console.log("Automated outcome:",records.every(x=>x.status==="PASS")?"ALL AUTOMATED CHECKS PASS — manual gates remain":"BLOCK / incomplete automated evidence");
process.exitCode=records.every(x=>x.status==="PASS")?0:1;
