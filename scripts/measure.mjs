import {readFile,readdir} from "node:fs/promises";
import {gzipSync} from "node:zlib";
let js=0,css=0;
for(const f of await readdir("dist/assets")){if(!/\.(js|css)$/.test(f))continue;const bytes=gzipSync(await readFile("dist/assets/"+f)).byteLength;console.log(f,bytes);if(f.endsWith(".js"))js+=bytes;else css+=bytes;}
console.log(JSON.stringify({gzipJsBytes:js,gzipCssBytes:css}));
if(js>250*1024||css>60*1024)process.exitCode=1;
