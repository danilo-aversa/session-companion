import test from 'node:test';
import assert from 'node:assert/strict';
import {original,backup,LIMIT,BACKUP_LIMIT} from './fixtures.mjs';
const {readJsonFile,parseManifest,parseBackup}=await import(process.env.QA_MANIFEST_MODULE||'../../src/domain/manifest.ts');
const file=bytes=>new File([bytes],'qa.json',{type:'application/json'});
const malformed=bytes=>Buffer.concat([Buffer.from('{"schemaVersion":1,"id":"qa-invalid-utf8","title":"'),Buffer.from(bytes),Buffer.from('","summary":"Synthetic"}')]);
for(const [name,bytes] of [['bad continuation',[0xc3,0x28]],['truncated sequence',[0xe2,0x82]],['isolated continuation',[0x80]],['overlong encoding',[0xc0,0xaf]],['surrogate encoding',[0xed,0xa0,0x80]]]){
  test('FND-QA-03 rejects '+name+' for manifest and backup',async()=>{
    const raw=malformed(bytes);
    await assert.rejects(readJsonFile(file(raw),LIMIT),{name:'ImportError',message:/UTF-8/});
    const wrapped=Buffer.concat([Buffer.from('{"schemaVersion":1,"kind":"session-companion-backup","adventures":['),raw,Buffer.from(']}')]);
    await assert.rejects(readJsonFile(file(wrapped),BACKUP_LIMIT),{name:'ImportError',message:/UTF-8/});
  });
}
test('valid Unicode replacement character and BOM are preserved/handled correctly',async()=>{
  const m={...original,title:'É 中 😀 \ufffd',summary:'e\u0301 ≠ é'};
  const raw=Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),Buffer.from(JSON.stringify(m))]);
  assert.deepEqual(parseManifest(await readJsonFile(file(raw),LIMIT)),m);
  assert.deepEqual(parseBackup(await readJsonFile(file(Buffer.from(backup([m]))),BACKUP_LIMIT)).adventures,[m]);
});
test('oversize file rejected before allocation and actual buffer size checked after read',async()=>{
  let reads=0;
  const fake={size:LIMIT+1,arrayBuffer:async()=>{reads++;return new ArrayBuffer(0);}};
  await assert.rejects(readJsonFile(fake,LIMIT),{name:'ImportError',message:/size limit/});assert.equal(reads,0);
  const inconsistent={size:1,arrayBuffer:async()=>{reads++;return new ArrayBuffer(LIMIT+1);}};
  await assert.rejects(readJsonFile(inconsistent,LIMIT),{name:'ImportError',message:/size limit/});assert.equal(reads,1);
});
test('file read failures propagate without presenting a successful decode',async()=>{
  const error=new Error('QA file read unavailable');
  await assert.rejects(readJsonFile({size:1,arrayBuffer:async()=>{throw error;}},LIMIT),e=>e===error);
});
