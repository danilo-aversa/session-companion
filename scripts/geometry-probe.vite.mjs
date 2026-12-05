import {resolve} from "node:path";
export default {build:{lib:{entry:resolve(process.cwd(),"probe.mjs"),formats:["es"],fileName:"probe"},minify:true},logLevel:"info"};
