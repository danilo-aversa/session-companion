/** Authoring only. Attaches immutable definitions; never places architecture. */
import {compileConstruction,CONSTRUCTION_LIMITS,ConstructionError} from "./construction-runtime.mjs";
import {diffConstructionMaps} from "./construction-diff.mjs";
const fail=(p,m)=>{throw new ConstructionError("MODULE",p,m);};
const own=(o,k)=>Object.hasOwn(o,k),plain=o=>o!==null&&typeof o==="object"&&!Array.isArray(o)&&Object.getPrototypeOf(o)===Object.prototype;
const stable=(v,p)=>{if(typeof v!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(v)||v.includes("--")||["__proto__","prototype","constructor"].includes(v))fail(p,"Invalid module identifier");return v;};
const keys=["profiles","templates","assemblies"];
function inspect(value){
 let count=0;const work=[[value,0]];
 while(work.length){const [v,d]=work.pop();if(++count>CONSTRUCTION_LIMITS.nodes||d>CONSTRUCTION_LIMITS.depth)fail("module","Module resource limit exceeded");if(v===null||typeof v==="string"||typeof v==="boolean"||typeof v==="number"&&Number.isFinite(v))continue;if(!Array.isArray(v)&&!plain(v))fail("module","JSON objects only");for(const [k,x] of Object.entries(v)){if(["__proto__","constructor","prototype"].includes(k))fail("module","Reserved key");work.push([x,d+1]);}}
 if(Buffer.byteLength(JSON.stringify(value),"utf8")>CONSTRUCTION_LIMITS.bytes)fail("module","Module too large");
}
export function attachConstructionModule(recipe,module,alias){
 inspect(module);if(!plain(module)||Object.keys(module).some(k=>!["format","schemaVersion","id","version",...keys].includes(k))||module.format!=="sc-map-module"||module.schemaVersion!==1||!Number.isInteger(module.version)||module.version<1||module.version>1000000)fail("module","Invalid module format/version");
 stable(module.id,"module/id");const prefix=stable(alias,"module/alias")+"-v"+module.version+"-";
 const names={};for(const k of keys){const list=module[k];if(!Array.isArray(list)||list.length>CONSTRUCTION_LIMITS[k])fail("module/"+k,"Expected bounded definitions");const map=new Map();for(const d of list){if(!plain(d))fail("module/"+k,"Definition must be an object");const id=stable(d.id,"module/"+k+"/id");if(map.has(id))fail("module/"+k,"Duplicate definition");map.set(id,stable(prefix+id,"module/"+k+"/qualified-id"));}names[k]=map;}
 if(!module.assemblies.length||!module.templates.length)fail("module","At least one template and assembly required");
 const ref=(kind,id,path)=>{const target=names[kind].get(id);if(!target)fail(path,"Module reference must resolve within the same bundle");return target;};
 function rewrite(v){
  if(Array.isArray(v))return v.map(rewrite);
  if(!plain(v))return v;
  const out=Object.fromEntries(Object.entries(v).map(([k,x])=>[k,rewrite(x)]));
  if(v.op==="profile")out.id=ref("profiles",v.id,"module/profile-reference");
  if(own(v,"template"))out.template=ref("templates",v.template,"module/template-reference");
  return out;
 }
 const before=compileConstruction(recipe),result=JSON.parse(JSON.stringify(recipe)),imported={};
 for(const k of keys){
  const existing=result[k]??[],used=new Set(existing.map(d=>d.id));const definitions=module[k].map(d=>{const out=rewrite(d);out.id=names[k].get(d.id);if(used.has(out.id))fail("module/"+k,"Definition already exists: "+out.id);return out;});result[k]=[...existing,...definitions];imported[k]=definitions.map(d=>d.id);
 }
 const after=compileConstruction(result);if(diffConstructionMaps(before,after).changed)fail("module","Attaching definitions changed placed architecture");
 return {recipe:result,imported,moduleId:module.id,version:module.version,alias};
}
export function moduleDemo(module){
 const rect={kind:"rectangle",bounds:{x:0,y:0,width:12000,height:8000}},base={format:"sc-map-construction",schemaVersion:1,id:"module-"+module.id,title:"Module "+module.id,gridMm:1000,floors:[{id:"ground",label:"Ground",elevation:0,height:3000,bounds:{...rect.bounds},regions:[{id:"hall",label:"Hall",geometry:rect,isolated:true}],elements:[{id:"room",kind:"room",regionId:"hall",label:"Hall",geometry:{op:"region",id:"hall"},z:0,height:3000,material:"stone"}]}],connections:[]};
 const {recipe,imported}=attachConstructionModule(base,module,"demo");
 const a=recipe.assemblies.find(x=>x.id===imported.assemblies[0]);recipe.floors[0].assemblies=[{id:"bay",assembly:a.id,version:a.version,regionId:"hall",origin:{x:3000,y:4000,z:0},repeat:{kind:"linear",keys:["west","east"],step:{x:6000,y:0,z:0}}}];
 return recipe;
}
