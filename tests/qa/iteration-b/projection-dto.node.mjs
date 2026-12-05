import test from "node:test";
import assert from "node:assert/strict";
import {validateProjectionDTO} from "../../../src/domain/map/projection-dto.ts";
import {validProjection,invalidProjectionCases} from "./projection-fixtures.mjs";
const rejection=e=>e?.name==="PackageError"&&e.diagnostic?.code==="MAP_VALIDATION";
test("B exact independent wire fixture accepted; output is not source alias",()=>{
 const input=validProjection(),before=JSON.stringify(input),output=validateProjectionDTO(input);
 assert.deepEqual(output,input);output.shapes[0].shape.outer[0].x=123;
 assert.equal(JSON.stringify(input),before);
});
for(const {id,dto} of invalidProjectionCases())test("B wire rejects "+id,()=>assert.throws(()=>validateProjectionDTO(dto),rejection));
test("B blackout strips geometry and authored grid",()=>{
 const black={schemaVersion:1,version:0,blackout:true,bounds:null,gridMm:1000,shapes:[]};
 assert.deepEqual(validateProjectionDTO(black),black);
 assert.throws(()=>validateProjectionDTO({...black,gridMm:2000}),rejection);
});
