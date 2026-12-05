#!/usr/bin/env node
import {readFile,lstat,writeFile} from "node:fs/promises";
import {importCharacterBytes,nativeBytes} from "../src/domain/character/importer.ts";
import {deriveCharacter} from "../src/domain/character/rules.ts";
import {CHARACTER_LIMITS} from "../src/domain/character/contracts.ts";
const [command,input,...args]=process.argv.slice(2);
try{
 if(!input||!["validate","normalize"].includes(command))throw Error("Usage: node scripts/character.mjs validate file.json [id revision] | normalize file.json output.json [id revision]");
 const output=command==="normalize"?args.shift():undefined;if(command==="normalize"&&!output||args.length!==0&&args.length!==2)throw Error("Invalid arguments");
 const stat=await lstat(input);if(!stat.isFile()||stat.size>CHARACTER_LIMITS.file)throw Error("Invalid or oversized input");const bytes=await readFile(input);if(bytes.length!==stat.size)throw Error("Source changed during read");
 const options=args.length===2?{id:args[0],revision:args[1],rules:"2024"}:undefined;
 const record=await importCharacterBytes(bytes,options);
 if(output)await writeFile(output,nativeBytes(record.source),{flag:"wx"});
 const stats=deriveCharacter(record.source);console.log(JSON.stringify({ok:true,id:record.source.id,revision:record.source.revision,digest:record.digest,origin:record.origin,diagnostics:record.diagnostics,derived:stats},null,2));
}catch(error){console.error(JSON.stringify({ok:false,diagnostic:error?.diagnostic??{code:"CLI",path:input??"",message:String(error)}},null,2));process.exitCode=1;}
