import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
import {checkSource,scanSource,checkTokens,contrast} from "./ui-compliance.mjs";
const root=resolve(process.env.QA_SOURCE_ROOT??fileURLToPath(new URL("../..",import.meta.url)));
test("checker accepts shared primitives and semantic container",()=>{
  assert.deepEqual(checkSource("src/views/fixture.tsx",'export const V=()=> <section><Button onClick={()=>{}}>OK</Button></section>'),[]);
  assert.deepEqual(checkSource("src/ui/primitives.tsx",'export const B=()=> <button type="button">OK</button>'),[]);
});
test("checker rejects native JSX, raw HTML and fake role",()=>{
  for(const source of ['const V=()=> <button>Bad</button>','const V=()=> <div dangerouslySetInnerHTML={{__html:"x"}}/>','const V=()=> <div role="button">Bad</div>','const V=()=> <div onClick={()=>{}}>Bad</div>','const V=()=> React.createElement("button")'])
    assert.ok(checkSource("src/views/fixture.tsx",source).length>0,source);
});
test("checker allows only audited transient download anchor",()=>{
  assert.deepEqual(checkSource("src/views/Workspace.tsx",'function downloadBackup(){document.createElement("a")}'),[]);
  assert.ok(checkSource("src/views/Workspace.tsx",'function other(){document.createElement("a")}').length);
});
test("contrast oracle: black/white 21:1, same color 1:1",()=>{
  assert.equal(contrast("#000000","#ffffff"),21);assert.equal(contrast("#ffffff","#ffffff"),1);
});
test("F09 integrated source shared-component compliance",async()=>{
  const results=await scanSource(root);
  console.log(JSON.stringify(results));
  assert.ok(results.files>=4,"production source incomplete");
  assert.deepEqual(results.violations,[]);
});
test("F08 light/dark token contrast: 26 independent pairs",async()=>{
  const results=checkTokens(await readFile(resolve(root,"src/ui/styles.css"),"utf8"));
  assert.equal(results.length,26);console.log(JSON.stringify(results));
  assert.deepEqual(results.filter(x=>!x.pass),[]);
});
