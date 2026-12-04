import {createHash} from "node:crypto";
import {readFile,readdir,lstat,mkdir,writeFile,copyFile} from "node:fs/promises";
import {join,dirname,basename} from "node:path";

export const browsers=["chromium","firefox","webkit"];
export const viewports={desktop:[1440,900],tablet:[820,1180],phone:[390,844]};
export const states=["light-empty","light-detail-long-title","light-confirm","light-error","light-settings","dark-settings","dark-detail-long-title"];
export const matrix=browsers.flatMap(browser=>Object.keys(viewports).flatMap(viewport=>states.map(state=>browser+"/"+viewport+"-"+state+".png")));
export const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
const sha=value=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
const gitSha=value=>typeof value==="string"&&/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value);
const fail=message=>{throw Error(message);};
export function pngSize(bytes){
  if(bytes.length<33||bytes.subarray(0,8).toString("hex")!=="89504e470d0a1a0a"||bytes.readUInt32BE(8)!==13||bytes.subarray(12,16).toString()!=="IHDR")fail("Invalid PNG header");
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
  if(!width||!height)fail("Invalid PNG dimensions");
  return {width,height};
}
async function ordinary(path){
  const stat=await lstat(path);
  if(!stat.isFile()||stat.isSymbolicLink())fail("Not an ordinary reference file: "+path);
  return readFile(path);
}
function exactKeys(object,expected){
  if(!object||typeof object!=="object"||JSON.stringify(Object.keys(object).sort())!==JSON.stringify([...expected].sort()))fail("Reference matrix incomplete or unexpected keys");
}
function provenance(value){
  if(!value||!gitSha(value.candidateSha)||!Number.isSafeInteger(value.runId)||value.runId<=0||!Number.isSafeInteger(value.artifactId)||value.artifactId<=0||!sha(value.archiveSha256))fail("Missing exact candidate/run/artifact provenance");
}
export function checkInventory(inventory){
  provenance(inventory);
  if(inventory.version!==1)fail("Unsupported visual inventory");
  exactKeys(inventory.references,matrix);
  exactKeys(inventory.environments,browsers);
  for(const name of browsers){const env=inventory.environments[name];if(!env||![env.browserVersion,env.node,env.platform,env.arch].every(value=>typeof value==="string"&&value.trim()))fail("Missing browser environment "+name);}
  for(const key of matrix){
    const ref=inventory.references[key],viewport=key.split("/")[1].split("-")[0],min=viewports[viewport];
    if(!ref||!sha(ref.sha256)||!Number.isSafeInteger(ref.width)||!Number.isSafeInteger(ref.height)||ref.width!==min[0]||ref.height<min[1]||ref.height>20000||ref.scrollX!==0||!Number.isFinite(ref.scrollY)||ref.scrollY<0||ref.scrollY>ref.height-min[1]+1)fail("Invalid reference metadata "+key);
  }
  return inventory;
}
export async function collectCaptures(root,source){
  provenance(source);
  const files=[];
  async function walk(dir){
    for(const entry of await readdir(dir,{withFileTypes:true})){
      const path=join(dir,entry.name);
      if(entry.isSymbolicLink())fail("Symlink in capture artifact");
      if(entry.isDirectory()&&entry.name!=="attachments")await walk(path);
      else if(entry.isFile()&&entry.name==="visual-capture-manifest.json")files.push(path);
    }
  }
  await walk(root);
  if(files.length!==9)fail("Expected nine actual capture manifests; found "+files.length);
  const references={},paths={},environments={};
  for(const file of files){
    const manifest=JSON.parse(await ordinary(file));
    const {candidate,browser,viewport,records,browserVersion,node,platform,arch}=manifest;
    if(candidate!==source.candidateSha||!browsers.includes(browser)||!Object.hasOwn(viewports,viewport)||!Array.isArray(records)||records.length!==7)fail("Invalid capture manifest "+file);
    const environment={browserVersion,node,platform,arch};
    if(environments[browser]&&JSON.stringify(environments[browser])!==JSON.stringify(environment))fail("Mixed browser environment "+browser);
    environments[browser]=environment;
    for(const record of records){
      const {state,file:filename,sha256,width,height,metrics}=record;
      const expected=viewport+"-"+state+".png",key=browser+"/"+expected;
      if(!states.includes(state)||filename!==expected||Object.hasOwn(references,key)||!metrics||metrics.width!==viewports[viewport][0]||metrics.height!==viewports[viewport][1]||metrics.scrollX!==0||!Number.isFinite(metrics.scrollY)||metrics.scrollY<0||metrics.scrollY>Math.max(0,metrics.documentHeight-metrics.height)+1||!Array.isArray(metrics.small)||metrics.small.length||metrics.documentWidth>metrics.width+1||width!==Math.max(metrics.width,metrics.documentWidth)||height!==Math.max(metrics.height,metrics.documentHeight))fail("Invalid settled capture "+key);
      const path=join(dirname(file),basename(filename)),bytes=await ordinary(path),size=pngSize(bytes);
      if(digest(bytes)!==sha256||size.width!==width||size.height!==height)fail("Capture bytes/dimensions mismatch "+key);
      references[key]={sha256,width,height,scrollX:metrics.scrollX,scrollY:metrics.scrollY};
      paths[key]=path;
    }
  }
  const inventory=checkInventory({version:1,...source,environments,references});
  return {inventory,paths};
}
export function validateReview(review){
  checkInventory(review);
  const approval=review.approval;
  if(!approval||typeof approval.reviewedBy!=="string"||!approval.reviewedBy.trim()||typeof approval.reviewedAt!=="string"||!Number.isFinite(Date.parse(approval.reviewedAt))||typeof approval.evidenceUrl!=="string"||!/^https:\/\/github\.com\/danilo-aversa\/session-companion\/(?:issues|pull)\/\d+(?:#.*)?$/.test(approval.evidenceUrl)||approval.humanReview!==true||approval.maxDiffPixelRatio!==0.005)fail("Explicit human visual review and tolerance approval required");
  return review;
}
export async function validateReferences(review,root){
  validateReview(review);
  for(const key of matrix){
    const bytes=await ordinary(join(root,key)),size=pngSize(bytes),ref=review.references[key];
    if(digest(bytes)!==ref.sha256||size.width!==ref.width||size.height!==ref.height)fail("Reviewed reference mismatch "+key);
  }
  return review;
}
export async function stageCaptures(capture,output){
  // Separate immutable byte staging from any review decision. Refuse an
  // existing destination to avoid mixing candidates or replacing approved PNGs.
  await mkdir(output);
  for(const key of matrix){
    const target=join(output,key);
    await mkdir(dirname(target),{recursive:true});
    await copyFile(capture.paths[key],target);
  }
  await writeFile(join(output,"capture-inventory.json"),JSON.stringify(capture.inventory,null,2)+"\n",{flag:"wx"});
}
