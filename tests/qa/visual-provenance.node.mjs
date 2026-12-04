import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,rm,readFile} from "node:fs/promises";
import {join,dirname} from "node:path";
import {tmpdir} from "node:os";
import {browsers,viewports,states,matrix,digest,pngSize,collectCaptures,stageCaptures,validateReview,validateReferences} from "./visual-provenance.mjs";
const source={candidateSha:"a".repeat(64),runId:100,artifactId:200,archiveSha256:"b".repeat(64)};
// Deliberately synthetic IHDR headers: test metadata and byte hashing, not pixel decoding.
function header(width,height){
  const bytes=Buffer.alloc(33);Buffer.from("89504e470d0a1a0a","hex").copy(bytes);
  bytes.writeUInt32BE(13,8);bytes.write("IHDR",12);bytes.writeUInt32BE(width,16);bytes.writeUInt32BE(height,20);
  return bytes;
}
async function fixture(t){
  const root=await mkdtemp(join(tmpdir(),"sc-visual-fixture-"));t.after(()=>rm(root,{recursive:true,force:true}));
  const captures=join(root,"captures");await mkdir(captures);
  for(const browser of browsers)for(const [viewport,[width,height]] of Object.entries(viewports)){
    const dir=join(captures,browser,viewport);await mkdir(dir,{recursive:true});
    const records=[];
    for(const state of states){
      const file=viewport+"-"+state+".png",bytes=header(width,height+1);await writeFile(join(dir,file),bytes);
      records.push({file,state,width,height:height+1,sha256:digest(bytes),metrics:{width,height,documentWidth:width,documentHeight:height+1,scrollX:0,scrollY:0,small:[]}});
    }
    await writeFile(join(dir,"visual-capture-manifest.json"),JSON.stringify({candidate:source.candidateSha,browser,browserVersion:"synthetic-1",node:"v24.23.0",platform:"linux",arch:"x64",viewport,records}));
  }
  return {root,captures,output:join(root,"staged")};
}
test("F09 visual metadata requires actual complete 63-path capture matrix",async t=>{
  const f=await fixture(t);assert.equal(matrix.length,63);
  const c=await collectCaptures(f.captures,source);
  assert.deepEqual(Object.keys(c.inventory.references).sort(),[...matrix].sort());
  await stageCaptures(c,f.output);
  const movedFile=join(f.captures,"firefox","phone","visual-capture-manifest.json");
  const moved=JSON.parse(await readFile(movedFile,"utf8"));
  moved.records[1].metrics.scrollY=1;
  await writeFile(movedFile,JSON.stringify(moved));
  const nonzero=await collectCaptures(f.captures,source);
  assert.equal(nonzero.inventory.references["firefox/phone-light-detail-long-title.png"].scrollY,1);
  const key=matrix[0];assert.equal(digest(await readFile(join(f.output,key))),c.inventory.references[key].sha256);
  await assert.rejects(stageCaptures(c,f.output),/EEXIST/);
  assert.throws(()=>validateReview(c.inventory),/Explicit human visual review/);
});
test("F09 reject missing or extra manifests, stale candidate, cropped or corrupted bytes",async t=>{
  const f=await fixture(t);
  const file=join(f.captures,"chromium","phone","visual-capture-manifest.json");
  const original=await readFile(file,"utf8");
  const write=async mutator=>{const m=JSON.parse(original);mutator(m);await writeFile(file,JSON.stringify(m));};
  await write(m=>{m.candidate="c".repeat(64);});
  await assert.rejects(collectCaptures(f.captures,source),/Invalid capture manifest/);
  await write(m=>{m.browserVersion="mixed";});
  await assert.rejects(collectCaptures(f.captures,source),/Mixed browser environment/);
  await write(m=>{m.records.pop();});
  await assert.rejects(collectCaptures(f.captures,source),/Invalid capture manifest/);
  await write(m=>{m.records[0].metrics.scrollY=999;});
  await assert.rejects(collectCaptures(f.captures,source),/Invalid settled capture/);
  await write(m=>{m.records[0].height=844;});
  await assert.rejects(collectCaptures(f.captures,source),/Invalid settled capture/);
  await writeFile(file,original);
  const path=join(dirname(file),"phone-light-empty.png");
  await writeFile(path,header(390,900));
  await assert.rejects(collectCaptures(f.captures,source),/Capture bytes\/dimensions mismatch/);
  await rm(file);
  await assert.rejects(collectCaptures(f.captures,source),/Expected nine actual capture manifests/);
});
test("F09 validated approval format is independent of capture; hash mismatch and incomplete review fail",async t=>{
  const f=await fixture(t),c=await collectCaptures(f.captures,source);await stageCaptures(c,f.output);
  // Synthetic approval fixture only; not a real reviewer or repository approval.
  const review={...c.inventory,approval:{reviewedBy:"Synthetic reviewer fixture",reviewedAt:"2026-01-01T00:00:00Z",evidenceUrl:"https://github.com/danilo-aversa/session-companion/issues/4#issuecomment-1",humanReview:true,maxDiffPixelRatio:0.005}};
  await validateReferences(review,f.output);
  assert.throws(()=>validateReview({...review,approval:{...review.approval,humanReview:false}}),/Explicit human visual review/);
  assert.throws(()=>validateReview({...review,approval:{...review.approval,maxDiffPixelRatio:0.05}}),/Explicit human visual review/);
  const missing={...review.references};delete missing[matrix[0]];
  assert.throws(()=>validateReview({...review,references:missing}),/matrix incomplete/);
  await writeFile(join(f.output,matrix[0]),header(1440,999));
  await assert.rejects(validateReferences(review,f.output),/Reviewed reference mismatch/);
  assert.throws(()=>pngSize(Buffer.alloc(24)),/Invalid PNG/);
});
