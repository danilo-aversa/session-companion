import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sealedEnvironment,sha256,inventory,execute,overall} from './qualification-core.mjs';

test('qualification seals supplemental overrides, including Windows case variants',()=>{
  const input={PATH:'/bin',QA_PROD_URL:'https://wrong.example/',qa_manifest_module:'wrong.ts',QA_DEV_URL:'http://wrong.example',QA_SOURCE_ROOT:'/wrong',QA_OFFLINE_GENERATOR:'/wrong',QA_TYPESCRIPT_MODULE:'/wrong',QA_CANDIDATE_SHA:'wrong',QA_UPDATE_A:'/prior',NODE_OPTIONS:'--require ./other.cjs',node_path:'/wrong',PLAYWRIGHT_HTML_OUTPUT_DIR:'/wrong'};
  assert.deepEqual(sealedEnvironment(input,'abc'),{PATH:'/bin',QA_CANDIDATE_SHA:'abc'});
});
test('artifact inventory is stable and detects changed bytes, path and order',async t=>{
  const root=await mkdtemp(join(tmpdir(),'qa-inventory-'));t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(join(root,'assets'));await writeFile(join(root,'assets','z.js'),'a');await writeFile(join(root,'index.html'),'b');
  const a=await inventory(root);assert.deepEqual(a,await inventory(root));
  assert.deepEqual(a.files.map(x=>x.path),['assets/z.js','index.html']);assert.equal(a.files[0].sha256,sha256('a'));
  await writeFile(join(root,'assets','z.js'),'c');const b=await inventory(root);assert.notEqual(a.sha256,b.sha256);
  await writeFile(join(root,'assets','z.js'),'a');await writeFile(join(root,'assets','x.js'),'a');assert.notEqual(a.sha256,(await inventory(root)).sha256);
});
test('artifact inventory rejects empty directory and symlink',async t=>{
  const root=await mkdtemp(join(tmpdir(),'qa-empty-'));t.after(()=>rm(root,{recursive:true,force:true}));
  await assert.rejects(inventory(root),/Empty artifact/);
  if(process.platform!=='win32'){
    await writeFile(join(root,'file'),'synthetic');await symlink(join(root,'file'),join(root,'link'));await assert.rejects(inventory(root),/Unexpected symlink/);
  }
});
test('execution reports exit, signal/timeout and missing executable',()=>{
  assert.equal(execute(process.execPath,['-e','console.log("ok")']).status,'PASS');
  const fail=execute(process.execPath,['-e','console.error("failed");process.exit(7)']);assert.equal(fail.status,'FAIL');assert.equal(fail.exitCode,7);assert.match(fail.output,/failed/);
  const hung=execute(process.execPath,['-e','setInterval(()=>{},1000)'],{timeout:100});assert.equal(hung.status,'FAIL');assert.match(hung.error,/ETIMEDOUT/);
  const missing=execute('qa-nonexistent-executable-7649',[]);assert.equal(missing.status,'FAIL');assert.match(missing.error,/ENOENT/);
});
test('gate verdict requires each unique required check and no failed/incomplete checks',()=>{
  const a={id:'a',status:'PASS'},b={id:'b',status:'PASS'};
  assert.equal(overall([a,b],['a','b']),true);
  assert.equal(overall([a],['a','b']),false);assert.equal(overall([a,a,b],['a','b']),false);
  assert.equal(overall([a,{...b,status:'NOT_RUN'}],['a','b']),false);
  assert.equal(overall([a,b,{id:'x',status:'FAIL'}],['a','b']),false);
});
