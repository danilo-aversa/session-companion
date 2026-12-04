import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import vm from "node:vm";
const script=resolve(process.env.QA_OFFLINE_GENERATOR??fileURLToPath(new URL("../../scripts/offline.mjs",import.meta.url)));
const scope="https://qa.example/session-companion/";
const prefix="session-companion-shell:"+scope+":";
async function fixture(t){
  const dir=await mkdtemp(join(tmpdir(),"sc-qa-shell-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  await mkdir(join(dir,"dist/assets"),{recursive:true});
  await writeFile(join(dir,"dist/index.html"),'<script src="/session-companion/assets/app.js"></script>');
  await writeFile(join(dir,"dist/assets/app.js"),'console.log("synthetic A");');
  await writeFile(join(dir,"dist/assets/app.css"),'body{margin:0}');
  await writeFile(join(dir,"dist/qa-private.json"),'{"syntheticPrivate":"not an app asset"}');
  return dir;
}
function generate(dir){
  const run=spawnSync(process.execPath,[script],{cwd:dir,encoding:"utf8"});
  assert.equal(run.status,0,run.stderr);
  return readFile(join(dir,"dist/sw.js"),"utf8");
}
function simulate(source,storage=new Map(),options={}){
  const listeners=new Map(),adds=[],fetches=[];
  let claimed=0;
  const caches={
    async open(key){
      if(!storage.has(key))storage.set(key,new Map());
      const map=storage.get(key);
      return {
        async addAll(requests){
          if(options.failInstall)throw Error("QA simulated unavailable app asset");
          for(const r of requests){adds.push({url:r.url,cache:r.cache});map.set(r.url,"cached:"+r.url);}
        },
        async match(key){return map.get(key);}
      };
    },
    async keys(){return [...storage.keys()];},
    async delete(key){return storage.delete(key);}
  };
  const self={registration:{scope},clients:{async claim(){claimed++;}},addEventListener:(name,fn)=>listeners.set(name,fn)};
  vm.runInNewContext(source,{URL,Request,self,caches,fetch:async req=>{fetches.push(req.url);throw Error("QA simulated network unavailable");}});
  const lifecycle=async name=>{
    let promise;listeners.get(name)({waitUntil:p=>{promise=p;}});
    assert.ok(promise);await promise;
  };
  async function request(url,mode="cors",method="GET"){
    let promise;
    listeners.get("fetch")({request:{url,mode,method},respondWith:p=>{promise=p;}});
    return promise===undefined?{handled:false}:{handled:true,response:await promise};
  }
  return {lifecycle,request,storage,adds,fetches,claimed:()=>claimed};
}
test("F06 generator refuses incomplete app shell",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"sc-qa-invalid-shell-"));t.after(()=>rm(dir,{recursive:true,force:true}));
  await mkdir(join(dir,"dist"));await writeFile(join(dir,"dist/index.html"),"<title>Incomplete</title>");
  const run=spawnSync(process.execPath,[script],{cwd:dir,encoding:"utf8"});
  assert.notEqual(run.status,0);assert.match(run.stderr,/Missing app shell/);
});
test("F06 generator deterministic, changes version with asset bytes, excludes private fixture",async t=>{
  const dir=await fixture(t);const A=await generate(dir);
  assert.equal(await generate(dir),A);
  assert.ok(!A.includes("qa-private.json"));
  await writeFile(join(dir,"dist/assets/app.js"),'console.log("synthetic B");');
  const B=await generate(dir);assert.notEqual(A,B);
});
test("F06 generated worker policy in simulated event/cache environment",async t=>{
  const dir=await fixture(t),A=await generate(dir);
  const old=prefix+"old",other="other-app-cache",otherScope="session-companion-shell:https://qa.example/other/:old";
  const storage=new Map([[old,new Map()],[other,new Map()],[otherScope,new Map()]]);
  const w=simulate(A,storage);
  await w.lifecycle("install");
  assert.deepEqual(w.adds.map(x=>x.url).sort(),[scope+"assets/app.css",scope+"assets/app.js",scope+"index.html"]);
  assert.ok(w.adds.every(x=>x.cache==="reload"));
  assert.ok(storage.has(old),"install must not delete active cache");
  await w.lifecycle("activate");
  assert.ok(!storage.has(old));assert.ok(storage.has(other));assert.ok(storage.has(otherScope));assert.equal(w.claimed(),1);
  assert.deepEqual(await w.request(scope,"navigate"),{handled:true,response:"cached:"+scope+"index.html"});
  assert.deepEqual(await w.request(scope+"assets/app.js"),{handled:true,response:"cached:"+scope+"assets/app.js"});
  for(const [url,mode,method] of [[scope+"qa-private.json","cors","GET"],[scope+"index.html","cors","POST"],["https://external.example/app.js","cors","GET"],[scope+"unknown","navigate","GET"]])
    assert.deepEqual(await w.request(url,mode,method),{handled:false});
  assert.equal(w.fetches.length,0);
  const keyA=[...storage.keys()].find(k=>k.startsWith(prefix));
  await writeFile(join(dir,"dist/assets/app.js"),'console.log("synthetic B");');
  const B=await generate(dir),next=simulate(B,storage);
  await next.lifecycle("install");
  assert.ok(storage.has(keyA),"new install must preserve active previous version");
  assert.equal([...storage.keys()].filter(k=>k.startsWith(prefix)).length,2);
  await next.lifecycle("activate");
  assert.ok(!storage.has(keyA));assert.equal([...storage.keys()].filter(k=>k.startsWith(prefix)).length,1);
});

test("F06 failed cache installation preserves active shell; retry recovers",async t=>{
  const dir=await fixture(t),A=await generate(dir),storage=new Map();
  const active=simulate(A,storage);await active.lifecycle("install");await active.lifecycle("activate");
  const keyA=[...storage.keys()].find(k=>k.startsWith(prefix));
  await writeFile(join(dir,"dist/assets/app.js"),'console.log("synthetic B");');
  const B=await generate(dir),broken=simulate(B,storage,{failInstall:true});
  await assert.rejects(broken.lifecycle("install"),/unavailable app asset/);
  assert.ok(storage.has(keyA));assert.equal(broken.claimed(),0);
  assert.deepEqual(await active.request(scope,"navigate"),{handled:true,response:"cached:"+scope+"index.html"});
  const retry=simulate(B,storage);await retry.lifecycle("install");
  assert.ok(storage.has(keyA));await retry.lifecycle("activate");
  assert.ok(!storage.has(keyA));assert.equal([...storage.keys()].filter(k=>k.startsWith(prefix)).length,1);
  assert.deepEqual(await retry.request(scope+"assets/app.js"),{handled:true,response:"cached:"+scope+"assets/app.js"});
});
