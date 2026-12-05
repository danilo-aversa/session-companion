import {readFile,readdir} from "node:fs/promises";
import {resolve,relative} from "node:path";
import {gzipSync} from "node:zlib";
// Foundation budget is initial JS/CSS, not all lazy routes. Report both totals;
// independent browser F10 verifies actual requests, including runtime imports.
const root=resolve(process.argv[2]??"dist"),manifest=JSON.parse(await readFile(resolve(root,".vite/manifest.json"),"utf8"));
const initial=new Set(),visited=new Set();
function asset(file){if(typeof file!=="string"||!/^assets\/[A-Za-z0-9_.-]+\.(?:js|css)$/.test(file))throw Error("Invalid initial asset path");initial.add(file);}
function visit(key){if(visited.has(key))return;visited.add(key);const chunk=manifest[key];if(!chunk)throw Error("Missing static chunk "+key);asset(chunk.file);for(const f of chunk.css??[])asset(f);for(const dependency of chunk.imports??[])visit(dependency);}
const entry=manifest["index.html"];if(!entry?.isEntry)throw Error("Missing HTML entry");visit("index.html");
const html=await readFile(resolve(root,"index.html"),"utf8");
for(const match of html.matchAll(/(?:src|href)=["'](?:\/session-companion\/|\.\/)?(assets\/[A-Za-z0-9_.-]+\.(?:js|css))["']/g))asset(match[1]);
const all=(await readdir(resolve(root,"assets"))).filter(f=>/\.(js|css)$/.test(f)).map(f=>"assets/"+f).sort();
let js=0,css=0,totalJs=0,totalCss=0;const measured=new Set();
for(const f of all){const p=resolve(root,f);if(relative(root,p)!==f)throw Error("Invalid output asset");const n=gzipSync(await readFile(p)).byteLength;measured.add(f);if(f.endsWith(".js")){totalJs+=n;if(initial.has(f))js+=n;}else{totalCss+=n;if(initial.has(f))css+=n;}console.log(initial.has(f)?"initial":"lazy",f,n);}
if([...initial].some(f=>!measured.has(f))||js===0)throw Error("Incomplete initial build asset inventory");
console.log(JSON.stringify({gzipJsBytes:js,gzipCssBytes:css,totalGzipJsBytes:totalJs,totalGzipCssBytes:totalCss,initialAssets:[...initial].sort(),method:"Vite static import graph plus HTML assets; browser F10 independently verifies actual requests"}));
if(js>250*1024||css>60*1024)process.exitCode=1;
