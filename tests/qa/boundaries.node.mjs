import test from 'node:test';
import assert from 'node:assert/strict';
import {original,backup,LIMIT,BACKUP_LIMIT,sizedManifest} from './fixtures.mjs';
const {parseManifest,parseBackup}=await import(process.env.QA_MANIFEST_MODULE||'../../src/domain/manifest.ts');
const rejects=fn=>assert.throws(fn,{name:'ImportError'});
const parse=m=>parseManifest(JSON.stringify(m));

test('manifest stable IDs: exact lengths and ASCII alphabet; Unicode, separators, controls rejected',()=>{
  for(const id of ['a','_-','0','A'.repeat(128),'__proto__','constructor'])assert.deepEqual(parse({...original,id}),{...original,id});
  for(const id of ['', 'a'.repeat(129),'é','a b','a/b','a\\b','a\n','a\u0000','a\t','a#','a?','a%20','../a'])rejects(()=>parse({...original,id}));
});
test('title mixed Unicode code points, empty and whitespace-only rejection',()=>{
  const title='Aé中😀'.repeat(64);assert.equal(Array.from(title).length,256);
  assert.equal(parse({...original,title}).title,title);
  for(const v of [title+'x',' ','\r\n\t','\u00a0\u3000',null,[]])rejects(()=>parse({...original,title:v}));
});
test('manifest preserves plain escaped control characters, Unicode and literal markup without normalization',()=>{
  const m={...original,title:'  e\u0301 ≠ é  ',summary:'\u0000\r\n\t\u2028\u2029\\\"<b>literal</b>\ufffd😀'};
  assert.deepEqual(parse(m),m);assert.deepEqual(parseBackup(backup([m])).adventures,[m]);
});
test('backup exactly 1000 unique items, rejects 1001 and distant duplicate',()=>{
  const items=Array.from({length:1000},(_,i)=>({...original,id:'qa-'+i}));
  assert.deepEqual(parseBackup(backup(items)).adventures,items);
  rejects(()=>parseBackup(backup([...items,{...original,id:'qa-1000'}])));
  rejects(()=>parseBackup(backup([...items.slice(0,-1),items[0]])));
});
test('backup byte limit accepts exact 16 MiB raw input, rejects one byte more and multi-byte overflow',()=>{
  const text=backup([original]);const exact=text+' '.repeat(BACKUP_LIMIT-Buffer.byteLength(text));
  assert.equal(Buffer.byteLength(exact),BACKUP_LIMIT);assert.deepEqual(parseBackup(exact).adventures,[original]);
  rejects(()=>parseBackup(exact+' '));
  const item={...original,summary:'é'.repeat(524000)};const list=Array.from({length:16},(_,i)=>({...item,id:'qa-'+i}));
  const large=backup(list);assert.ok(Buffer.byteLength(large)<=BACKUP_LIMIT);assert.deepEqual(parseBackup(large).adventures,list);
  const tooLarge=backup([...list,{...item,id:'qa-16'}]);assert.ok(tooLarge.length<BACKUP_LIMIT&&Buffer.byteLength(tooLarge)>BACKUP_LIMIT);rejects(()=>parseBackup(tooLarge));
});
test('backup does not bypass embedded manifest byte bound',()=>{
  const valid=JSON.parse(sizedManifest(LIMIT,'é'));assert.deepEqual(parseBackup(backup([valid])).adventures,[valid]);
  const invalid=JSON.parse(sizedManifest(LIMIT+1,'é'));rejects(()=>parseBackup(backup([invalid])));
});
test('backup shape rejects pollution keys, missing collection, wrong type and nested envelopes',()=>{
  const cases=[null,[],{schemaVersion:1,kind:'session-companion-backup'}, {schemaVersion:1,kind:'session-companion-backup',adventures:{}}, {schemaVersion:1,kind:'session-companion-backup',adventures:[JSON.parse(backup([]))]}];
  for(const v of cases)rejects(()=>parseBackup(JSON.stringify(v)));
  rejects(()=>parseBackup(backup([original]).replace(/}$/,',"__proto__":{"polluted":true}}')));
  assert.equal(Object.prototype.polluted,undefined);
});
