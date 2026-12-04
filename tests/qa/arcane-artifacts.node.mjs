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

test("corrected candidate requires complete actual semantic samples and unfragmented navigation labels",()=>{
  const rows=fixtures();
  assert.equal(verifyArcaneEvidence(rows,sha,{requireRegressions:true}).automatedPass,false);
  for(const row of rows){
    const labels=row.theme==="dark"?["theme light→dark","Preferences→Library","Library→Preferences","theme dark→light","theme light→dark"]:["Library→Preferences","theme light→dark","theme dark→light"];
    row.semanticTransitions=labels.map(label=>({label,frames:5,failures:[],unsafe:[],samples:Array.from({length:5},(_,time)=>({time:time*55,controls:[{color:"rgb(0,0,0)",fontSize:16,fontWeight:400,layers:[{background:"rgb(255,255,255)",complex:false,group:false}]}],transitions:["box-shadow"]}))}));
    for(const state of row.states)state.controls=state.state.includes("confirm")?[{navLabelLines:null}]:[{navLabelLines:1},{navLabelLines:1}];
  }
  assert.equal(verifyArcaneEvidence(rows,sha,{requireRegressions:true}).automatedPass,true);
  rows[0].semanticTransitions[0].samples[0].transitions.push("color");
  rows[1].states[0].controls[0].navLabelLines=2;
  rows[2].semanticTransitions.pop();
  assert.equal(verifyArcaneEvidence(rows,sha,{requireRegressions:true}).issues.length,3);
  rows[3].semanticTransitions[0].samples[0].controls[0].color="rgb(255,255,255)";
  assert.ok(verifyArcaneEvidence(rows,sha,{requireRegressions:true}).issues.some(i=>i.reason==="independently recomputed transient contrast failure"));
});
