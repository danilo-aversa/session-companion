import test from "node:test";
import assert from "node:assert/strict";
import {requiredArcane,verifyArcaneEvidence} from "./arcane-artifacts.mjs";
const sha="a".repeat(64);
function fixtures(){
  return requiredArcane.map(key=>{
    const [browser,viewport,theme]=key.split("/");
    const states=[...["empty","detail","keyboard-focus","delete-hover","confirm","error","settings","primary-hover"].map(state=>({state,reduced:false})),...["settings","primary-hover","detail","confirm","error"].map(state=>({state,reduced:true}))].map(s=>({...s,theme,media:s.reduced,controls:[{}],art:[{}]}));
    const motionEvents=[{state:"error-feedback",events:[{name:"sc-feedback",type:"animationstart"},{name:"sc-feedback",type:"animationend"}]},{state:"primary-hover",events:[{name:"sc-sheen",type:"animationstart"},{name:"sc-sheen",type:"animationend"}]}];
    return {candidate:sha,browser,viewport,theme,browserVersion:"fixture",states,motionEvents,failures:[],errors:[],review:[{reason:"synthetic gradient"}]};
  });
}
test("Arcane artifact oracle accepts complete automated evidence but never approves visual review",()=>{
  const r=verifyArcaneEvidence(fixtures(),sha);assert.equal(r.scenarios,18);assert.equal(r.automatedPass,true);assert.match(r.review,/REQUIRED/);
});
test("Arcane artifact oracle rejects stale, missing, duplicate and failed scenarios",()=>{
  const rows=fixtures();assert.equal(verifyArcaneEvidence(rows.slice(1),sha).automatedPass,false);
  assert.throws(()=>verifyArcaneEvidence([...rows,rows[0]],sha),/duplicate/);
  assert.throws(()=>verifyArcaneEvidence(rows,"b".repeat(64)),/mismatch/);
  rows[0].failures.push("contrast");rows[1].states.pop();rows[2].motionEvents.pop();rows[3].errors.push("runtime");
  const r=verifyArcaneEvidence(rows,sha);assert.equal(r.automatedPass,false);assert.equal(r.issues.length,4);
});
