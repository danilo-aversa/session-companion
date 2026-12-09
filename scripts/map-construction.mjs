#!/usr/bin/env node
import {open,lstat,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {compileConstructionDetailed,CONSTRUCTION_LIMITS} from "../src/domain/map/construction-runtime.mjs";
import {diffConstructionMaps} from "../src/domain/map/construction-diff.mjs";
import {attachConstructionModule} from "../src/domain/map/construction-module.mjs";
import {decompileConstructionMap} from "../src/domain/map/construction-decompile.mjs";
const [command,input,output,...rest]=process.argv.slice(2);
const digest=b=>createHash("sha256").update(b).digest("hex");
async function readJson(path){
 const file=resolve(path),st=await lstat(file);if(!st.isFile()||st.size>CONSTRUCTION_LIMITS.bytes)throw Error("Input must be a regular file <= 4 MiB");
 const h=await open(file,"r");let bytes;
 try{
  const stat=await h.stat();if(!stat.isFile()||stat.size!==st.size||stat.ino!==st.ino||stat.dev!==st.dev)throw Error("Recipe changed during open");
  const buffer=Buffer.alloc(stat.size+1);let n=0;while(n<buffer.length){const {bytesRead}=await h.read(buffer,n,buffer.length-n,n);if(!bytesRead)break;n+=bytesRead;}
  const after=await h.stat();if(n!==stat.size||after.size!==stat.size||after.mtimeMs!==stat.mtimeMs)throw Error("Recipe changed during read");bytes=buffer.subarray(0,n);
 }finally{await h.close();}
 return {source:JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)),bytes};
}
async function load(path){
 const {source,bytes}=await readJson(path),{map,report}=compileConstructionDetailed(source),result=Buffer.from(JSON.stringify(map,null,2)+"\n","utf8");
 return {source,map,report,result,recipeDigest:digest(bytes),mapDigest:digest(result)};
}
try{
 if(command==="attach-module"){
  const [alias,expectedDigest,target]=rest;if(!input||!output||rest.length!==3||! /^[a-f0-9]{64}$/.test(expectedDigest))throw Error("Usage: attach-module recipe.json module.json alias expected-sha256 new-recipe.json");
  const a=await readJson(input),b=await readJson(output);if(digest(b.bytes)!==expectedDigest)throw Error("Module digest mismatch");const attached=attachConstructionModule(a.source,b.source,alias),result=Buffer.from(JSON.stringify(attached.recipe,null,2)+"\n","utf8");if(result.length>CONSTRUCTION_LIMITS.bytes)throw Error("Recipe exceeds 4 MiB output limit");await writeFile(resolve(target),result,{flag:"wx"});console.log(JSON.stringify({ok:true,moduleId:attached.moduleId,version:attached.version,alias,moduleDigest:expectedDigest,imported:attached.imported,recipeDigest:digest(result),output:target},null,2));
 }else{
 if(rest.length||!input||!((command==="check"||command==="inspect")&&!output||(command==="compile"||command==="diff"||command==="from-map")&&output))throw Error("Usage: node scripts/map-construction.mjs check recipe.json | inspect recipe.json | compile recipe.json new-map.json | diff before.recipe.json after.recipe.json | from-map source-map.json new-recipe.json");
 if(command==="from-map"){
  const {source,bytes}=await readJson(input),{recipe,sourceMapSchemaVersion,outputMapSchemaVersion,comparison}=decompileConstructionMap(source);
  let result=Buffer.from(JSON.stringify(recipe,null,2)+"\n","utf8");if(result.length>CONSTRUCTION_LIMITS.bytes)result=Buffer.from(JSON.stringify(recipe)+"\n","utf8");if(result.length>CONSTRUCTION_LIMITS.bytes)throw Error("Recipe exceeds 4 MiB output limit");
  await writeFile(resolve(output),result,{flag:"wx"});
  console.log(JSON.stringify({ok:true,id:recipe.id,sourceMapSchemaVersion,outputMapSchemaVersion,sourceDigest:digest(bytes),recipeDigest:digest(result),roundtripEqual:!comparison.changed,output},null,2));
 }else{
 const a=await load(input);
 if(command==="diff"){
  const b=await load(output);
  console.log(JSON.stringify({ok:true,before:{recipeDigest:a.recipeDigest,mapDigest:a.mapDigest},after:{recipeDigest:b.recipeDigest,mapDigest:b.mapDigest},recipeChanged:a.recipeDigest!==b.recipeDigest,review:diffConstructionMaps(a.map,b.map)},null,2));
 }else{
  if(output)await writeFile(resolve(output),a.result,{flag:"wx"});
  const map=a.map;
  console.log(JSON.stringify({ok:true,id:map.id,recipeVersion:a.source.schemaVersion,mapSchemaVersion:map.schemaVersion,recipeDigest:a.recipeDigest,mapDigest:a.mapDigest,...a.report.counts,...(command==="inspect"?{report:a.report}:{}),...(output?{output}: {})},null,2));
 }
 }
 }
}catch(error){console.error(JSON.stringify({ok:false,diagnostic:error?.diagnostic??{code:"CONSTRUCTION_CLI",path:input??"",message:error instanceof Error?error.message:String(error)}},null,2));process.exitCode=1;}
