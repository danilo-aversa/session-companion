import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {rgba,composite,contrastRatio} from "./appearance-oracle.mjs";

// Conservative source-level paint envelope, not raster certification. The
// SVG group opacity caps the contribution even at intersecting strokes.
const css=await readFile(new URL("../../src/ui/styles.css",import.meta.url),"utf8");
const tokens=s=>Object.fromEntries([...s.matchAll(/--sc-([\w-]+):\s*(#[0-9a-f]{6}|rgba?\([^)]*\))/gi)].map(m=>[m[1],m[2]]));
const lightRule=css.match(/\.sc-theme\s*\{([^}]+)\}/);
const darkRule=css.match(/\.sc-theme\[data-theme="dark"\]\s*\{([^}]+)\}/);
assert.ok(lightRule&&darkRule,"Both themes required");
const light=tokens(lightRule[1]),dark={...light,...tokens(darkRule[1])};
const parse=c=>typeof c==="string"&&c.startsWith("#")?[...c.slice(1).matchAll(/../g)].map(x=>parseInt(x[0],16)).concat(1):rgba(c);
const maxAlpha=theme=>{
  const rules=[...css.matchAll(/(\.sc-drafting-field|\.sc-theme\[data-theme="dark"\] \.sc-drafting-field)\s*\{([^}]+)\}/g)];
  const values=rules.filter(m=>theme==="dark"||m[1]===".sc-drafting-field").flatMap(m=>[...m[2].matchAll(/(?:^|;)\s*opacity\s*:\s*([\d.]+)/g)].map(x=>Number(x[1])));
  assert.ok(values.length&&values.every(x=>Number.isFinite(x)&&x>=0&&x<=.15),"Missing/excessive drafting opacity");
  return Math.max(...values);
};
for(const [theme,t] of Object.entries({light,dark}))test("F08-MINIMAL "+theme+" maximum drafting opacity and icon/tooltip contrast envelope",()=>{
  const c=k=>{const value=parse(t[k]);assert.ok(value,"Missing/invalid token "+k);return value;};
  const alpha=maxAlpha(theme),results=[];
  // Only the standalone page-heading export is on the drafted canvas. Its
  // normal and hover border must use the stronger focus token. All other
  // control-line borders sit on opaque nav/header/sidebar/detail/settings surfaces.
  assert.match(css,/\.sc-page-heading>\.sc-icon-button\s*,\s*\.sc-page-heading>\.sc-icon-button:hover:not\(:disabled\)\s*\{[^}]*border-color:var\(--sc-focus\)/,"Standalone canvas control boundary must be contrast-safe");
  const add=(name,fg,bg,min)=>results.push({name,ratio:contrastRatio(fg,bg),min});
  for(let i=0;i<=20;i++)for(let j=0;j<=20;j++){
    const bg=composite([...c("atmosphere-a").slice(0,3),i/20],composite([...c("atmosphere-b").slice(0,3),j/20],c("canvas")));
    const painted=composite([...c("ornament").slice(0,3),alpha],bg);
    for(const fg of ["text","muted"])add(fg+"/drafted background",c(fg),painted,4.5);
    add("focus and standalone export border/drafted background",c("focus"),painted,3);
  }
  for(const bg of ["surface","elevated","surface-hover","selected","canvas"])add("control-line/"+bg,c("control-line"),c(bg),3);
  for(const bg of ["surface","elevated","surface-hover","error-bg"])add("delete glyph/"+bg,c("error-text"),c(bg),3);
  add("keyboard tooltip",c("canvas"),c("text"),4.5);
  add("native file button",c("on-accent"),c("accent"),4.5);
  const minima=Object.fromEntries([4.5,3].map(threshold=>[threshold,results.filter(x=>x.min===threshold).sort((a,b)=>a.ratio-b.ratio)[0]]));
  const failures=results.filter(x=>x.ratio<x.min);
  console.log("QA_MINIMAL_PALETTE "+JSON.stringify({theme,alpha,comparisons:results.length,minima,failures:failures.length}));
  assert.equal(results.length,1334);
  assert.equal(failures.length,0,JSON.stringify(failures.sort((a,b)=>a.ratio-b.ratio).slice(0,3)));
});
