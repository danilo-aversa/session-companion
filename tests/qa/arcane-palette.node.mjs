import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {rgba,composite,contrastRatio} from "./appearance-oracle.mjs";

// A conservative sampled model of the software-owned Arcane palette. This is
// independent static evidence, not a raster or WCAG conformance certificate.
const css=await readFile(new URL("../../src/ui/styles.css",import.meta.url),"utf8");
const tokens=s=>Object.fromEntries([...s.matchAll(/--sc-([\w-]+):\s*(#[0-9a-f]{6}|rgba?\([^)]*\))/gi)].map(m=>[m[1],m[2]]));
const lightRule=css.match(/\.sc-theme\s*\{([^}]+)\}/);
const darkRule=css.match(/\.sc-theme\[data-theme="dark"\]\s*\{([^}]+)\}/);
assert.ok(lightRule&&darkRule,"Both application themes must be present");
const light=tokens(lightRule[1]),dark={...light,...tokens(darkRule[1])};
const parse=c=>typeof c==="string"&&c.startsWith("#")?[...c.slice(1).matchAll(/../g)].map(x=>parseInt(x[0],16)).concat(1):rgba(c);
const interpolate=(a,b,t)=>a.map((v,i)=>v*(1-t)+b[i]*t);
const grid=Array.from({length:21},(_,i)=>i/20);

for(const [theme,t] of Object.entries({light,dark}))test("F08-ARCANE "+theme+" palette: solid, gradient, glow overlay and feedback entry model",()=>{
  const c=k=>{const value=parse(t[k]);assert.ok(value,"Missing/invalid Arcane token "+k);return value;};
  const values=[];
  const add=(name,fg,bg,min=4.5)=>values.push({name,ratio:contrastRatio(fg,bg),min});
  for(const fg of ["text","muted"])for(const bg of ["canvas","surface","elevated","surface-hover","selected"])add(fg+"/"+bg,c(fg),c(bg));
  for(const bg of ["canvas","surface","elevated","surface-hover","selected","hero-a","hero-b","atmosphere-a","atmosphere-b"])for(const fg of ["control-line","focus"])add(fg+"/"+bg,c(fg),c(bg),3);
  for(const p of grid){
    const hero=interpolate(c("hero-a"),c("hero-b"),p);
    const seal=composite([...c("ornament").slice(0,3),.11],hero);
    for(const fg of ["text","muted"]){add(fg+"/hero gradient",c(fg),hero);add(fg+"/hero seal",c(fg),seal);}
    const accent=interpolate(c("accent"),c("accent-end"),p);
    add("on-accent/gradient",c("on-accent"),accent);add("on-accent/sheen",c("on-accent"),composite(c("sheen"),accent));
  }
  for(const p of grid)for(const q of grid){
    const bg=composite([...c("atmosphere-a").slice(0,3),p],composite([...c("atmosphere-b").slice(0,3),q],composite(c("texture"),c("canvas"))));
    for(const fg of ["text","muted"])add(fg+"/atmosphere",c(fg),bg);
  }
  for(const kind of ["info","success","error"]){
    add(kind,c(kind+"-text"),c(kind+"-bg"));
    for(const surface of ["canvas","surface","elevated","atmosphere-a","atmosphere-b"]){
      const back=c(surface);
      add(kind+"/entry fade",composite([...c(kind+"-text").slice(0,3),.86],back),composite([...c(kind+"-bg").slice(0,3),.86],back));
    }
  }
  add("danger",c("on-danger"),c("danger"));
  const textMin=values.filter(x=>x.min===4.5).sort((a,b)=>a.ratio-b.ratio)[0];
  const uiMin=values.filter(x=>x.min===3).sort((a,b)=>a.ratio-b.ratio)[0];
  console.log("QA_ARCANE_PALETTE "+JSON.stringify({theme,comparisons:values.length,textMin,uiMin}));
  assert.equal(values.length,1055);
  assert.deepEqual(values.filter(x=>x.ratio<x.min),[]);
});
