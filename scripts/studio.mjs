#!/usr/bin/env node
import {lstat,readFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {PackageError,LIMITS} from "../src/domain/adventure/contracts.ts";
import {STUDIO_LIMITS} from "../src/domain/studio/contracts.ts";
import {forkDraft,packDraft} from "../src/domain/studio/source.ts";
import {stagePatch} from "../src/domain/studio/patch.ts";
import {validatePackageArchive} from "../src/domain/adventure/package.ts";
async function bounded(path,max){const full=resolve(path),s=await lstat(full);if(!s.isFile()||s.size>max)throw Error("Invalid input size/type");const b=await readFile(full);if(b.length!==s.size)throw Error("Input changed during read");return new Uint8Array(b);}
try{
 const [command,base,patch,target,output,...rest]=process.argv.slice(2);
 if(command==="validate"&&base&&!patch){const p=await validatePackageArchive(await bounded(base,LIMITS.archive));console.log(JSON.stringify({ok:true,id:p.adventure.manifest.id,revision:p.adventure.manifest.revision,digest:p.digest}));}
 else if((command==="review"||command==="apply")&&base&&patch&&target&&!rest.length&&(command==="review"?!output:!!output)){
  const d=await forkDraft(await bounded(base,LIMITS.archive),target),s=await stagePatch(d,await bounded(patch,STUDIO_LIMITS.patchBytes));const p=await packDraft(s.draft);
  if(command==="apply")await writeFile(resolve(output),p.bytes,{flag:"wx"});
  const {adventure,candidateFiles,...review}=s.review;void adventure;void candidateFiles;console.log(JSON.stringify({ok:true,review,packageDigest:p.digest,exported:command==="apply"},null,2));
 }else throw Error("Usage: node scripts/studio.mjs validate package | review base.scadventure patch.json targetRevision | apply base.scadventure patch.json targetRevision new.scadventure");
}catch(e){console.error(JSON.stringify({ok:false,diagnostic:e instanceof PackageError?e.diagnostic:{code:"CLI",path:"studio",message:e instanceof Error?e.message:String(e)}}));process.exitCode=1;}
