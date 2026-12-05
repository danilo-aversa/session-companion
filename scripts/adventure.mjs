#!/usr/bin/env node
import {readdir,readFile,writeFile,lstat,realpath} from "node:fs/promises";
import {resolve,join,relative,sep} from "node:path";
import {LIMITS,PackageError} from "../src/domain/adventure/contracts.ts";
import {canonicalPath,writeZip,packageZipLimits} from "../src/domain/adventure/zip.ts";
import {validatePackageBytes} from "../src/domain/adventure/package.ts";
const [command,input,output,...rest]=process.argv.slice(2);
async function pack(directory,destination){
 const root=await realpath(resolve(directory)),files=new Map();let total=0;
 async function walk(dir,depth=0){
  if(depth>32)throw Error("Source directory nesting limit");
  for(const name of (await readdir(dir)).sort()){
   const full=join(dir,name),stat=await lstat(full);
   if(stat.isSymbolicLink())throw Error("Symlink rejected: "+relative(root,full));
   if(stat.isDirectory()){await walk(full,depth+1);continue;}
   const path=relative(root,full).split(sep).join("/");
   if(!stat.isFile()||!canonicalPath(path))throw Error("Invalid source entry: "+path);
   if(files.size>=LIMITS.entries||stat.size>packageZipLimits.entry(path)||(total+=stat.size)>LIMITS.total)throw Error("Source limits exceeded: "+path);
   const data=await readFile(full);if(data.length!==stat.size)throw Error("Source changed during read: "+path);
   files.set(path,data);
  }
 }
 await walk(root);
 const bytes=writeZip(files),p=await validatePackageBytes(bytes);
 await writeFile(resolve(destination),bytes,{flag:"wx"});
 return p;
}
async function validate(path){
 const stat=await lstat(resolve(path));if(!stat.isFile()||stat.size>LIMITS.archive)throw Error("Invalid or oversized package");
 const bytes=await readFile(resolve(path));if(bytes.length!==stat.size)throw Error("File changed during read");
 return validatePackageBytes(bytes);
}
try{
 if(rest.length||!input||!(command==="validate"&&!output||command==="pack"&&output))throw Error("Usage: node scripts/adventure.mjs validate file.scadventure | pack source-directory new-file.scadventure");
 const p=command==="pack"?await pack(input,output):await validate(input);
 console.log(JSON.stringify({ok:true,id:p.adventure.manifest.id,revision:p.adventure.manifest.revision,digest:p.digest,bytes:p.bytes.length,chapters:p.adventure.chapters.length,entities:p.adventure.entities.length,assets:p.adventure.assets.length},null,2));
}catch(error){console.error(JSON.stringify({ok:false,diagnostic:error instanceof PackageError?error.diagnostic:{code:"CLI",path:input??"",message:error instanceof Error?error.message:String(error)}},null,2));process.exitCode=1;}
