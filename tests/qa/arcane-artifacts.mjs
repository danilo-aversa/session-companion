// Read independently retained browser evidence, never rewrite capture files or
// turn incomplete diagnostics into reviewed visual references.
import {readFile,readdir} from "node:fs/promises";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {browsers,viewports} from "./visual-provenance.mjs";
import {textContrast} from "./appearance-oracle.mjs";
const themes=["light","dark"];
export const requiredArcane=browsers.flatMap(b=>Object.keys(viewports).flatMap(v=>themes.map(t=>b+"/"+v+"/"+t)));
const normal=["empty","detail","keyboard-focus","delete-hover","confirm","error","settings","primary-hover"];
const reduced=["settings","primary-hover","detail","confirm","error"];
export function verifyArcaneEvidence(records,candidate,{requireRegressions=false,minimal=false}={}){
  if(!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(candidate))throw Error("Exact candidate SHA required");
  const results={},issues=[];
  for(const record of records){
    const key=[record.browser,record.viewport,record.theme].join("/");
    if(!requiredArcane.includes(key)||Object.hasOwn(results,key))throw Error("Unexpected or duplicate Arcane scenario "+key);
    if(record.candidate!==candidate||!record.browserVersion)throw Error("Candidate/runtime mismatch "+key);
    const entries=record.states??[];
    const n=entries.filter(s=>s.reduced===false).map(s=>s.state);
    const r=entries.filter(s=>s.reduced===true).map(s=>s.state);
    if(JSON.stringify(n)!==JSON.stringify(normal)||JSON.stringify(r)!==JSON.stringify(reduced))issues.push({key,reason:"missing/wrong state sequence",normal:n,reduced:r});
    if(!Array.isArray(record.failures)||record.failures.length)issues.push({key,reason:"appearance failures",failures:record.failures});
    if(!Array.isArray(record.errors)||record.errors.length)issues.push({key,reason:"runtime errors",errors:record.errors});
    const feedback=record.motionEvents?.find(m=>m.state==="error-feedback")?.events??[];
    if(!feedback.some(e=>e.name==="sc-feedback"&&e.type==="animationstart")||!feedback.some(e=>e.name==="sc-feedback"&&e.type==="animationend"))issues.push({key,reason:"feedback animation events missing"});
    const hover=record.motionEvents?.find(m=>m.state==="primary-hover");
    if(!hover)issues.push({key,reason:"hover evidence missing"});
    else if(hover.outcome!=="NOT_APPLICABLE_POINTER_MEDIA"){
      if(hover.events?.filter(e=>e.name==="sc-sheen"&&e.type==="animationstart").length!==1||hover.events?.filter(e=>e.name==="sc-sheen"&&e.type==="animationend").length!==1)issues.push({key,reason:"one-shot shimmer evidence incomplete"});
    }
    for(const state of entries){
      if(state.theme!==record.theme||state.media!==state.reduced||!Array.isArray(state.controls)||!state.controls.length||!Array.isArray(state.art)||!state.art.length)issues.push({key,state:state.state,reason:"runtime state evidence incomplete"});
    }
    const transitions=record.semanticTransitions;
    if(requireRegressions||transitions!==undefined){
      const expected=record.theme==="dark"?["theme light→dark","Preferences→Library","Library→Preferences","theme dark→light","theme light→dark"]:["Library→Preferences","theme light→dark","theme dark→light"];
      if(!Array.isArray(transitions)||JSON.stringify(transitions.map(t=>t.label))!==JSON.stringify(expected))issues.push({key,reason:"semantic transition sequence incomplete"});
      else for(const t of transitions){
        if(!Array.isArray(t.samples)||t.samples.length!==t.frames||t.frames<5||!Array.isArray(t.failures)||t.failures.length||!Array.isArray(t.unsafe)||t.unsafe.length||t.samples.some(f=>!Number.isFinite(f.time)||!Array.isArray(f.controls)||!f.controls.length||!Array.isArray(f.transitions)||f.transitions.some(p=>["color","background-color","border-color","border-top-color","border-right-color","border-bottom-color","border-left-color","all"].includes(p))))issues.push({key,transition:t.label,reason:"unsafe or incomplete transition evidence"});
        else{
          if(t.samples.at(-1).time-t.samples[0].time<200)issues.push({key,transition:t.label,reason:"insufficient sampled transition interval"});
          for(const frame of t.samples){
            for(const control of frame.controls){
              const result=textContrast(control);
              if(result.status==="FAIL")issues.push({key,transition:t.label,time:frame.time,control:control.text,ratio:result.ratio,reason:"independently recomputed transient contrast failure"});
            }
          }
        }
      }
      for(const state of entries){
        if(!Array.isArray(state.controls))continue;
        const nav=state.controls.filter(c=>c.navLabelLines!==null&&c.navLabelLines!==undefined);
        if(nav.some(c=>minimal&&c.ariaLabel==="Preferences"?c.navLabelLines!==0||c.title!=="Preferences":c.navLabelLines!==1)||(!state.state.includes("confirm")&&nav.length!==2))issues.push({key,state:state.state,reason:"navigation label geometry incomplete or fragmented"});
      }
    }
    results[key]={semanticTransitions:transitions?.length??0,browserVersion:record.browserVersion,normal:n.length,reduced:r.length,reviewCases:record.review?.length??null,motionEvents:record.motionEvents};
  }
  for(const key of requiredArcane)if(!Object.hasOwn(results,key))issues.push({key,reason:"missing scenario"});
  return {candidate,scenarios:Object.keys(results).length,required:requiredArcane.length,results,issues,automatedPass:issues.length===0,review:"REQUIRED — unresolved paint and subjective quality cases are not automatic approvals"};
}
export async function collectArcaneEvidence(root,candidate,options){
  const records=[];
  async function walk(dir){
    for(const e of await readdir(dir,{withFileTypes:true})){
      if(e.isSymbolicLink())throw Error("Unexpected artifact symlink");
      const path=join(dir,e.name);
      if(e.isDirectory()&&e.name!=="attachments")await walk(path);
      else if(e.isFile()&&e.name==="arcane-appearance-evidence.json")records.push(JSON.parse(await readFile(path,"utf8")));
    }
  }
  await walk(root);
  return verifyArcaneEvidence(records,candidate,options);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [root,candidate,...flags]=process.argv.slice(2);
  if(!root||!candidate)throw Error("Usage: node tests/qa/arcane-artifacts.mjs <extracted artifact> <exact SHA> [--require-regressions] [--minimal]");
  const result=await collectArcaneEvidence(resolve(root),candidate,{requireRegressions:flags.includes("--require-regressions")||flags.includes("--minimal"),minimal:flags.includes("--minimal")});console.log(JSON.stringify(result,null,2));process.exitCode=result.automatedPass?0:1;
}
