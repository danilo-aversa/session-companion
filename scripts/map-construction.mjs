#!/usr/bin/env node
import {lstat,readFile,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {compileConstruction,CONSTRUCTION_LIMITS} from "../src/domain/map/construction-runtime.mjs";
const [command,input,output,...rest]=process.argv.slice(2);
const digest=b=>createHash("sha256").update(b).digest("hex");
try{
 if(rest.length||!input||!(command==="check"&&!output||command==="compile"&&output))throw Error("Usage: node scripts/map-construction.mjs check recipe.json | compile recipe.json new-map.json");
 const file=resolve(input),st=await lstat(file);if(!st.isFile()||st.size>CONSTRUCTION_LIMITS.bytes)throw Error("Recipe must be a regular file <= 4 MiB");
 const bytes=await readFile(file);if(bytes.length!==st.size||bytes.length>CONSTRUCTION_LIMITS.bytes)throw Error("Recipe changed during read");
 const source=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)),map=compileConstruction(source),result=Buffer.from(JSON.stringify(map,null,2)+"\n","utf8");
 if(output)await writeFile(resolve(output),result,{flag:"wx"});
 console.log(JSON.stringify({ok:true,id:map.id,recipeVersion:source.schemaVersion,mapSchemaVersion:map.schemaVersion,recipeDigest:digest(bytes),mapDigest:digest(result),floors:map.floors.length,regions:map.floors.reduce((n,x)=>n+x.regions.length,0),elements:map.floors.reduce((n,x)=>n+x.elements.length,0),connections:map.connections.length,...(output?{output}: {})},null,2));
}catch(error){console.error(JSON.stringify({ok:false,diagnostic:error?.diagnostic??{code:"CONSTRUCTION_CLI",path:input??"",message:error instanceof Error?error.message:String(error)}},null,2));process.exitCode=1;}
