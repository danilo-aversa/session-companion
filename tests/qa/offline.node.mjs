import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import vm from "node:vm";
import {webcrypto} from "node:crypto";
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
async function simulate(source,dir,storage=new Map(),options={}){
  const listeners=new Map(),adds=[],fetches=[];
  let claimed=0;
  const assets=new Map(await Promise.all(["assets/app.css","assets/app.js","index.html"].map(async path=>[scope+path,await readFile(join(dir,"dist",path))])));
  const caches={
    async open(key){
      if(!storage.has(key))storage.set(key,new Map());
      const map=storage.get(key);
      return {
        async put(url,response){adds.push({url,cache:fetches.findLast(x=>x.url===url)?.cache});map.set(url,response.clone());},
        async match(key){return map.get(key)?.clone();}
      };
    },
    async keys(){return [...storage.keys()];},
    async delete(key){return storage.delete(key);}
  };
  const self={registration:{scope},clients:{async claim(){claimed++;}},addEventListener:(name,fn)=>listeners.set(name,fn)};
  const fetch=async req=>{
    fetches.push({url:req.url,cache:req.cache});
    if(options.failInstall||!assets.has(req.url))throw Error("QA simulated unavailable app asset");
    return new Response(options.corrupt===req.url?"QA wrong release":assets.get(req.url),{status:200});
  };
  vm.runInNewContext(source,{URL,Request,self,caches,fetch,crypto:webcrypto,Uint8Array});
  const lifecycle=async name=>{
    let promise;listeners.get(name)({waitUntil:p=>{promise=p;}});
    assert.ok(promise);await promise;
  };
  async function request(url,mode="cors",method="GET"){
    let promise;
    listeners.get("fetch")({request:{url,mode,method},respondWith:p=>{promise=p;}});
    return promise===undefined?{handled:false}:{handled:true,response:await (await promise).text()};
  }
  async function status(repair){
    let promise,reply;
    listeners.get("message")({data:{type:"SC_SHELL_STATUS",repair},ports:[{postMessage:value=>{reply=value;}}],waitUntil:p=>{promise=p;}});
    assert.ok(promise);await promise;assert.equal(reply.type,"SC_SHELL_STATUS");return reply.ready;
  }
  return {lifecycle,request,status,storage,adds,fetches,claimed:()=>claimed,options};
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
  const w=await simulate(A,dir,storage);
  await w.lifecycle("install");
  assert.deepEqual(w.adds.map(x=>x.url).sort(),[scope+"assets/app.css",scope+"assets/app.js",scope+"index.html"]);
  assert.ok(w.adds.every(x=>x.cache==="reload"));
  assert.ok(storage.has(old),"install must not delete active cache");
  await w.lifecycle("activate");
  assert.ok(!storage.has(old));assert.ok(storage.has(other));assert.ok(storage.has(otherScope));assert.equal(w.claimed(),1);
  assert.deepEqual(await w.request(scope,"navigate"),{handled:true,response:'<script src="/session-companion/assets/app.js"></script>'});
  assert.deepEqual(await w.request(scope+"assets/app.js"),{handled:true,response:'console.log("synthetic A");'});
  for(const [url,mode,method] of [[scope+"qa-private.json","cors","GET"],[scope+"index.html","cors","POST"],["https://external.example/app.js","cors","GET"],[scope+"unknown","navigate","GET"]])
    assert.deepEqual(await w.request(url,mode,method),{handled:false});
  assert.equal(w.fetches.length,3,"cached and out-of-scope requests must not fetch");
  const keyA=[...storage.keys()].find(k=>k.startsWith(prefix));
  await writeFile(join(dir,"dist/assets/app.js"),'console.log("synthetic B");');
  const B=await generate(dir),next=await simulate(B,dir,storage);
  await next.lifecycle("install");
  assert.ok(storage.has(keyA),"new install must preserve active previous version");
  assert.equal([...storage.keys()].filter(k=>k.startsWith(prefix)).length,2);
  await next.lifecycle("activate");
  assert.ok(!storage.has(keyA));assert.equal([...storage.keys()].filter(k=>k.startsWith(prefix)).length,1);
});

test("F06 failed cache installation preserves active shell; retry recovers",async t=>{
  const dir=await fixture(t),A=await generate(dir),storage=new Map();
  const active=await simulate(A,dir,storage);await active.lifecycle("install");await active.lifecycle("activate");
  const keyA=[...storage.keys()].find(k=>k.startsWith(prefix));
  await writeFile(join(dir,"dist/assets/app.js"),'console.log("synthetic B");');
  const B=await generate(dir),broken=await simulate(B,dir,storage,{failInstall:true});
  await assert.rejects(broken.lifecycle("install"),/unavailable app asset/);
  assert.ok(storage.has(keyA));assert.equal(broken.claimed(),0);
  assert.deepEqual(await active.request(scope,"navigate"),{handled:true,response:'<script src="/session-companion/assets/app.js"></script>'});
  const retry=await simulate(B,dir,storage);await retry.lifecycle("install");
  assert.ok(storage.has(keyA));await retry.lifecycle("activate");
  assert.ok(!storage.has(keyA));assert.equal([...storage.keys()].filter(k=>k.startsWith(prefix)).length,1);
  assert.deepEqual(await retry.request(scope+"assets/app.js"),{handled:true,response:'console.log("synthetic B");'});
});

test("F06 verifies release integrity before cache writes and repairs missing assets only with verified bytes",async t=>{
  const dir=await fixture(t),A=await generate(dir),storage=new Map();
  const invalid=await simulate(A,dir,storage,{corrupt:scope+"assets/app.js"});
  await assert.rejects(invalid.lifecycle("install"),/version mismatch/i);
  assert.equal(storage.size,0,"bad asset must not populate any cache");
  const valid=await simulate(A,dir,storage);
  await valid.lifecycle("install");await valid.lifecycle("activate");
  assert.equal(await valid.status(false),true);
  const key=[...storage.keys()][0];
  storage.get(key).delete(scope+"assets/app.js");
  assert.equal(await valid.status(false),false);
  valid.options.corrupt=scope+"assets/app.js";
  assert.equal(await valid.status(true),false);
  assert.equal(storage.get(key).has(scope+"assets/app.js"),false);
  delete valid.options.corrupt;
  assert.equal(await valid.status(true),true);
  assert.equal(await valid.status(false),true);
  assert.deepEqual(await valid.request(scope+"assets/app.js"),{handled:true,response:'console.log("synthetic A");'});
});
