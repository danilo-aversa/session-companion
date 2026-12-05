import test from "node:test";
import assert from "node:assert/strict";
import {independentKernelProbe} from "./kernel-cases.mjs";
import {independentClipperProbe} from "./clipper-probe.mjs";
test("B actual adapter with exact independent geometry invariants",()=>{
 const a=independentKernelProbe();assert.ok(a.length>=20);assert.deepEqual(independentKernelProbe(),a);
});
test("B actual pinned Clipper2 boolean/offset probe",()=>{
 const a=independentClipperProbe();assert.equal(a.length,13);assert.deepEqual(independentClipperProbe(),a);
});
