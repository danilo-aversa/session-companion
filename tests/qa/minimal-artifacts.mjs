import {readFile,readdir} from "node:fs/promises";
import {join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {browsers,viewports} from "./visual-provenance.mjs";
import {textContrast} from "./appearance-oracle.mjs";

const names=["Preferences","Delete adventure","Export backup"];
const states=["empty","settings","detail","delete-confirm","restore-confirm"];
export const required=browsers.flatMap(b=>Object.keys(viewports).flatMap(v=>["light","dark"].map(t=>b+"/"+v+"/"+t)));
export function verifyMinimal(records,candidate){
  if(!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(candidate))throw Error("Exact candidate required");
  const results={},issues=[];
  for(const record of records){
    const key=[record.browser,record.viewport,record.theme].join("/");
    if(!required.includes(key)||Object.hasOwn(results,key))throw Error("Unexpected/duplicate Minimal record "+key);
    if(record.candidate!==candidate)throw Error("Candidate mismatch "+key);
    const issue=reason=>issues.push({key,reason});
    if(!Array.isArray(record.errors)||record.errors.length||!Array.isArray(record.failures)||record.failures.length)issue("Browser failures or errors");
    if(JSON.stringify(record.states?.map(x=>x.state))!==JSON.stringify(states))issue("Missing actual states");
    if(JSON.stringify(record.icons?.map(x=>x.name))!==JSON.stringify(names))issue("Missing actual icon actions");
    for(const state of record.states??[]){
      const [width,height]=viewports[record.viewport];
      if(state.theme!==record.theme||state.width!==width||state.height!==height||!Number.isFinite(state.documentWidth)||state.documentWidth>width+1||!Number.isFinite(state.documentHeight)||state.documentHeight<height)issue("Incorrect viewport or overflow "+state.state);
      if(!Array.isArray(state.controls)||!state.controls.length||state.controls.some(c=>c.w<44||c.h<44))issue("Incomplete or undersized targets "+state.state);
      if(!Array.isArray(state.ornaments)||!state.ornaments.some(o=>o.className==="sc-drafting-field"&&Number(o.opacity)>0&&Number(o.opacity)<=.15)||state.ornaments.some(o=>o.hidden!=="true"||o.focusable!=="false"||o.pointer!=="none"||o.external))issue("Ornament not isolated "+state.state);
      if(!Array.isArray(state.navButtons)||state.navButtons.length!==2||Math.abs(state.navButtons[0].y-state.navButtons[1].y)>2)issue("Navigation not a single row "+state.state);
    }
    for(const item of record.icons??[]){
      const {name,before,focused,tip}=item;
      if(!before||before.name!==name||before.title!==name||before.tag!=="BUTTON"||before.visibleText?.length!==0||before.width<44||before.height<44||before.svg?.hidden!=="true"||before.svg?.focusable!=="false"||before.svg?.pointer!=="none")issue("Invalid icon action "+name);
      if(!focused?.focusVisible||focused.outline==="none"||focused.outlineWidth<2)issue("Missing focus indicator "+name);
      if(!tip||tip.text!==name||tip.display==="none"||tip.visibility!=="visible"||Number(tip.opacity)<=.5||tip.position!=="absolute"||tip.rect?.left< -1||tip.rect?.right>viewports[record.viewport][0]+1||tip.clipped?.length!==0)issue("Missing/clipped keyboard tooltip "+name);
      if(tip&&textContrast({color:tip.color,layers:[{background:tip.background,complex:false,group:false}],fontSize:tip.fontSize,fontWeight:tip.fontWeight}).status!=="PASS")issue("Tooltip contrast "+name);
      if(before?.svg&&textContrast({color:before.svg.color,layers:before.layers,fontSize:24,fontWeight:700}).status==="FAIL")issue("Glyph contrast "+name);
    }
    results[key]={states:record.states?.map(x=>({state:x.state,height:x.documentHeight,headings:x.headings?.length,textChars:x.mainText?.length})),icons:record.icons?.map(x=>x.name),complexReview:record.review?.length??null};
  }
  for(const key of required)if(!Object.hasOwn(results,key))issues.push({key,reason:"missing scenario"});
  return {candidate,scenarios:Object.keys(results).length,required:required.length,results,issues,automatedPass:issues.length===0,review:"Actual PNG review and human approval remain separate"};
}
export async function collectMinimal(root,candidate){
  const records=[];
  async function walk(dir){
    for(const e of await readdir(dir,{withFileTypes:true})){
      if(e.isSymbolicLink())throw Error("Unexpected artifact symlink");
      const path=join(dir,e.name);
      if(e.isDirectory()&&e.name!=="attachments")await walk(path);
      else if(e.isFile()&&e.name==="minimal-appearance-evidence.json")records.push(JSON.parse(await readFile(path,"utf8")));
    }
  }
  await walk(root);
  return verifyMinimal(records,candidate);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [root,candidate]=process.argv.slice(2);
  if(!root||!candidate)throw Error("Usage: node tests/qa/minimal-artifacts.mjs <extracted verified archive> <exact SHA>");
  const result=await collectMinimal(resolve(root),candidate);console.log(JSON.stringify(result,null,2));process.exitCode=result.automatedPass?0:1;
}
