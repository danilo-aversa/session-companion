#!/usr/bin/env node
import {lstat,readFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {compileConstruction,CONSTRUCTION_LIMITS} from "../src/domain/map/construction-runtime.mjs";
import {diffConstructionMaps} from "../src/domain/map/construction-diff.mjs";
const [command,input,output,...rest]=process.argv.slice(2);
const digest=b=>createHash("sha256").update(b).digest("hex");
async function load(path){
 const file=resolve(path),st=await lstat(file);if(!st.isFile()||st.size>CONSTRUCTION_LIMITS.bytes)throw Error("Recipe must be a regular file <= 4 MiB");
 const bytes=await readFile(file);if(bytes.length!==st.size||bytes.length>CONSTRUCTION_LIMITS.bytes)throw Error("Recipe changed during read");
 const source=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)),map=compileConstruction(source),result=Buffer.from(JSON.stringify(map,null,2)+"\n","utf8");
 return {source,map,result,recipeDigest:digest(bytes),mapDigest:digest(result)};
}
try{
 if(rest.length||!input||!(command==="check"&&!output||(command==="compile"||command==="diff")&&output))throw Error("Usage: node scripts/map-construction.mjs check recipe.json | compile recipe.json new-map.json | diff before.recipe.json after.recipe.json");
 const a=await load(input);
 if(command==="diff"){
  const b=await load(output);
  console.log(JSON.stringify({ok:true,before:{recipeDigest:a.recipeDigest,mapDigest:a.mapDigest},after:{recipeDigest:b.recipeDigest,mapDigest:b.mapDigest},review:diffConstructionMaps(a.map,b.map)},null,2));
 }else{
  if(output)await writeFile(resolve(output),a.result,{flag:"wx"});
  const map=a.map;
  console.log(JSON.stringify({ok:true,id:map.id,recipeVersion:a.source.schemaVersion,mapSchemaVersion:map.schemaVersion,recipeDigest:a.recipeDigest,mapDigest:a.mapDigest,floors:map.floors.length,regions:map.floors.reduce((n,x)=>n+x.regions.length,0),elements:map.floors.reduce((n,x)=>n+x.elements.length,0),connections:map.connections.length,...(output?{output}: {})},null,2));
 }
}catch(error){console.error(JSON.stringify({ok:false,diagnostic:error?.diagnostic??{code:"CONSTRUCTION_CLI",path:input??"",message:error instanceof Error?error.message:String(error)}},null,2));process.exitCode=1;}
