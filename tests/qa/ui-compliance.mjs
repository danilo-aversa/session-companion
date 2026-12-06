import {createRequire} from "node:module";
import {readFile,readdir} from "node:fs/promises";
import {resolve,relative} from "node:path";
const require=createRequire(import.meta.url);
const ts=require(process.env.QA_TYPESCRIPT_MODULE||"typescript");
const native=new Set(["a","button","input","select","textarea","dialog","details","summary","option","label"]);
const interactiveRoles=new Set(["button","link","checkbox","radio","switch","tab","menuitem","combobox","textbox","slider","spinbutton"]);
function literal(node){return node&&ts.isStringLiteralLike(node)?node.text:null;}
function enclosingFunction(node){for(let p=node.parent;p;p=p.parent)if(ts.isFunctionDeclaration(p))return p.name?.text;return undefined;}
export function checkSource(path,source){
  const filename=path.replaceAll("\\","/");
  const ui=filename.startsWith("src/ui/");
  const file=ts.createSourceFile(filename,source,ts.ScriptTarget.Latest,true,filename.endsWith(".tsx")?ts.ScriptKind.TSX:ts.ScriptKind.TS);
  const violations=[];
  function report(n,rule){const {line,character}=file.getLineAndCharacterOfPosition(n.getStart(file));violations.push({path:filename,line:line+1,column:character+1,rule});}
  function visit(n){
    if(ts.isJsxOpeningElement(n)||ts.isJsxSelfClosingElement(n)){
      const tag=n.tagName.getText(file);
      if(!ui&&native.has(tag))report(n,"native interactive JSX outside src/ui");
      for(const prop of n.attributes.properties){
        if(!ts.isJsxAttribute(prop))continue;
        const key=prop.name.getText(file);
        if(key==="dangerouslySetInnerHTML")report(prop,"raw HTML forbidden");
        if(!ui&&/^[a-z]/.test(tag)&&(/^(onClick|onKeyDown|onPointerDown|onTouchStart|onMouseDown)$/.test(key)||(key==="role"&&interactiveRoles.has(literal(prop.initializer)))))report(prop,"interactive semantic bypass outside src/ui");
      }
    }
    if(ts.isCallExpression(n)){
      const callee=n.expression.getText(file);
      const tag=literal(n.arguments[0]);
      const allowedDownload=filename==="src/views/Workspace.tsx"&&enclosingFunction(n)==="downloadBackup"&&callee==="document.createElement"&&tag==="a";
      if(!ui&&native.has(tag)&&/(^|\.)createElement$/.test(callee)&&!allowedDownload)report(n,"native interactive element factory outside src/ui");
    }
    ts.forEachChild(n,visit);
  }
  visit(file);return violations;
}
export async function scanSource(root){
  const paths=[];
  async function walk(dir){
    for(const entry of await readdir(dir,{withFileTypes:true})){
      const path=resolve(dir,entry.name);
      if(entry.isDirectory())await walk(path);
      else if(/\.tsx?$/.test(entry.name))paths.push(path);
    }
  }
  for(const name of ["app","views","ui"])await walk(resolve(root,"src",name));
  const result=[];
  for(const p of paths)result.push(...checkSource(relative(root,p),await readFile(p,"utf8")));
  return {files:paths.length,violations:result};
}
export function contrast(a,b){
  const luminance=hex=>{
    if(!/^#[\da-f]{6}$/i.test(hex))throw new Error("Non-hex token: "+hex);
    const channels=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
  };
  const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
const tokenPairs=[
  ["text","canvas",4.5],["text","surface",4.5],["muted","canvas",4.5],["muted","surface",4.5],
  ["on-accent","accent",4.5],["on-danger","danger",4.5],["info-text","info-bg",4.5],["success-text","success-bg",4.5],["error-text","error-bg",4.5],
  ["control-line","canvas",3],["control-line","surface",3],["focus","canvas",3],["focus","surface",3]
];
export function checkTokens(css){
  const root=css.match(/\.sc-theme\s*\{([^}]+)\}/)?.[1];
  const dark=css.match(/\.sc-theme\[data-theme="dark"\]\s*\{([^}]+)\}/)?.[1];
  if(!root||!dark)throw Error("Both application theme declarations required");
  const map=text=>Object.fromEntries([...text.matchAll(/--sc-([\w-]+):\s*(#[\da-f]{6})(?![\da-f])/gi)].map(m=>[m[1],m[2]]));
  const light=map(root);
  return Object.entries({light,dark:{...light,...map(dark)}}).flatMap(([theme,tokens])=>tokenPairs.map(([fg,bg,min])=>{
    const ratio=contrast(tokens[fg],tokens[bg]);return {theme,fg,bg,ratio,min,pass:ratio>=min};
  }));
}
