import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {validateCharacter} from "../../../src/domain/character/validate.ts";
import {importCharacterBytes} from "../../../src/domain/character/importer.ts";
import {nativeCharacter,nativeMutations,hostileJson,nativeBytes} from "./character-fixtures.mjs";
const typed=e=>e?.name==="PackageError"&&Boolean(e.diagnostic?.code)&&Boolean(e.diagnostic?.path);
for(const {id,source} of nativeMutations())test("C native rejects "+id,()=>assert.throws(()=>validateCharacter(source),typed));
for(const {id,bytes} of hostileJson())test("C JSON rejects "+id,async()=>{await assert.rejects(importCharacterBytes(bytes),typed);assert.equal(Object.prototype.qaPolluted,undefined);});
for(const kind of ["martial","caster","multiclass"])test("C native exact original and normalized "+kind,async()=>{
 const source=nativeCharacter(kind),raw=" \n"+JSON.stringify(source,null,2)+"\n";
 const bytes=new TextEncoder().encode(raw),record=await importCharacterBytes(bytes);
 assert.deepEqual(record.source,source);assert.equal(record.original,raw);assert.equal(record.digest,createHash("sha256").update(bytes).digest("hex"));assert.equal(record.origin,"native");
 const round=await importCharacterBytes(nativeBytes(record.source));assert.deepEqual(round.source,record.source);
});
