import test from "node:test";import assert from "node:assert/strict";
import {mkdtemp,cp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";import {join} from "node:path";
import {checkPublicConfig,inspectCandidate} from "../../scripts/check-live-config.mjs";
import {verifyPreview,PUBLIC_FILES} from "../../scripts/preview-local.mjs";
const key="sb_publishable_synthetic_configuration_only",jwt=role=>"eyJhbGciOiJIUzI1NiJ9."+Buffer.from(JSON.stringify({role})).toString("base64url")+".synthetic";
test("read-only hosted/local configuration uses actual runtime validator and refuses privileged/ambiguous inputs",()=>{
 assert.deepEqual(checkPublicConfig({url:"https://synthetic.example.invalid",publishableKey:key},"hosted"),{mode:"hosted",keyKind:"publishable"});
 assert.deepEqual(checkPublicConfig({url:"http://127.0.0.1:54321",publishableKey:jwt("anon")},"local"),{mode:"local",keyKind:"legacy-anon"});
 for(const bad of [{url:"https://synthetic.example.invalid",publishableKey:jwt("service_role")},{url:"https://synthetic.example.invalid",publishableKey:"sb_secret_example"},{url:"http://127.0.0.1:54321",publishableKey:key},{url:"https://synthetic.example.invalid/path",publishableKey:key},{url:"https://user:pass@synthetic.example.invalid",publishableKey:key},{url:"https://synthetic.example.invalid",publishableKey:key,secret:"unexpected"}])assert.throws(()=>checkPublicConfig(bad,"hosted"));
 assert.throws(()=>checkPublicConfig({url:"https://synthetic.example.invalid",publishableKey:key},"local"));
});
test("actual preview matches exact source; notice files and tamper rejection",async()=>{
 const preview=process.env.SC_PREFLIGHT_PREVIEW;assert.ok(preview,"Actual generated preview required");
 const result=await inspectCandidate(preview);assert.equal(result.previewVerified,true);
 const {files}=await verifyPreview(preview);for(const name of PUBLIC_FILES)assert.ok(files.has("dist/"+name));
 const work=await mkdtemp(join(tmpdir(),"sc-preflight-"));try{
 const dest=join(work,"copy");await cp(preview,dest,{recursive:true});
 const manifest=JSON.parse(await readFile(join(dest,"candidate.json"),"utf8"));
 const target=join(dest,"dist","character-rules-notice.txt"),original=await readFile(target);await writeFile(target,Buffer.concat([original,Buffer.from("tampered")]));await assert.rejects(verifyPreview(dest));await writeFile(target,original);
 manifest.files.push({path:"private.json",bytes:0,sha256:"0".repeat(64)});await writeFile(join(dest,"candidate.json"),JSON.stringify(manifest));await assert.rejects(verifyPreview(dest));
 }finally{await rm(work,{recursive:true,force:true});}
});
