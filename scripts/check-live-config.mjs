// Read-only reproducible configuration/preview preflight. Never contacts a service.
import {readFile,lstat,realpath} from "node:fs/promises";
import {resolve,basename,join} from "node:path";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {pathToFileURL} from "node:url";
import {validateLiveConfig} from "../src/domain/live/validate.ts";
import {parseStrictJson} from "../src/domain/adventure/json.ts";
import {verifyPreview} from "./preview-local.mjs";
const root=resolve(import.meta.dirname,".."),sha=b=>createHash("sha256").update(b).digest("hex");
const loopbacks=new Set(["localhost","127.0.0.1","[::1]"]);
export function checkPublicConfig(raw,mode){
 const cfg=validateLiveConfig(raw),url=new URL(cfg.url),loopback=loopbacks.has(url.hostname);
 if(mode==="local"&&(!loopback||url.protocol!=="http:")||mode==="hosted"&&(loopback||url.protocol!=="https:")||!["local","hosted"].includes(mode))throw Error("Configuration mode mismatch");
 return {mode,keyKind:cfg.publishableKey.startsWith("sb_publishable_")?"publishable":"legacy-anon"};
}
async function smallFile(path,max){const info=await lstat(path);if(!info.isFile()||info.size>max)throw Error("Configuration file size/type");const bytes=await readFile(path);if(bytes.length!==info.size)throw Error("Configuration file changed");return bytes;}
export async function inspectCandidate(preview){
 const commit=execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim();
 if(!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit)||execFileSync("git",["status","--porcelain","--untracked-files=no"],{cwd:root,encoding:"utf8"}).trim())throw Error("Exact clean source required");
 const node=(await readFile(join(root,".nvmrc"),"utf8")).trim().replace(/^v/,"");
 if(process.versions.node!==node)throw Error("Pinned Node version required");
 const migrations={};for(const path of ["001_live_authority.sql","002_session_tools.sql"])migrations[path]=sha(await readFile(join(root,"backend/migrations",path)));
 let previewVerified=false;if(preview){const {manifest}=await verifyPreview(preview);if(manifest.commit!==commit)throw Error("Preview/source commit mismatch");previewVerified=true;}
 return {commit,node,migrations,previewVerified};
}
async function fromLocal(){
 const work=process.env.SC_D_LOCAL_ROOT;if(!work||!/^sc-d-isolated\.[A-Za-z0-9]+$/.test(basename(work)))throw Error("Disposable stack required");
 const path=join(await realpath(work),"status.env"),status=new TextDecoder().decode(await smallFile(path,65536));
 const values=Object.fromEntries(status.split(/\r?\n/).flatMap(line=>{const m=/^([A-Z_]+)=(?:"([^"]*)"|([^\r\n]*))$/.exec(line);return m?[[m[1],m[2]??m[3]]]:[];}));
 if(!(values.API_URL??values.SUPABASE_URL))throw Error("Missing actual local API origin");
 return {url:values.API_URL??values.SUPABASE_URL,publishableKey:values.PUBLISHABLE_KEY??values.ANON_KEY};
}
export async function main(args){
 const [flag,...rest]=args,mode=flag==="--hosted"?"hosted":flag==="--local"?"local":null;
 if(!mode)throw Error("Usage: --hosted config.json [--preview directory] OR --local [--preview directory]");
 const raw=mode==="hosted"?parseStrictJson(await smallFile(rest.shift()??"",8192),"config"):await fromLocal();
 let preview;if(rest.length){if(rest.length!==2||rest[0]!=="--preview")throw Error("Invalid arguments");preview=rest[1];}
 const result={...checkPublicConfig(raw,mode),...await inspectCandidate(preview),network:"NOT_RUN",hostedProvisioning:"NOT_RUN"};
 console.log(JSON.stringify(result));return result;
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){try{await main(process.argv.slice(2));}catch{console.error("Configuration/candidate preflight failed. Check mode, exact source, Node, public key, and preview integrity. No service contacted.");process.exitCode=1;}}
