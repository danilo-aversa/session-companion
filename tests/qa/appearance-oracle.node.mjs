import test from "node:test";
import assert from "node:assert/strict";
import {rgba,composite,contrastRatio,textContrast,motionBudget,seconds} from "./appearance-oracle.mjs";
const sample=(color,layers,fontSize=16,fontWeight=400)=>({color,layers:layers.map(background=>({background,complex:false})),fontSize,fontWeight});
test("color oracle handles computed rgb/rgba and rejects unsupported formats",()=>{
  assert.deepEqual(rgba("rgb(255, 0, 0)"),[255,0,0,1]);assert.deepEqual(rgba("rgba(10, 20, 30, 0.5)"),[10,20,30,.5]);
  assert.deepEqual(rgba("rgb(1 2 3 / 25%)"),[1,2,3,.25]);assert.equal(rgba("color(display-p3 1 0 0)"),null);assert.equal(rgba("rgb(256,0,0)"),null);
  assert.deepEqual(composite([255,0,0,.5],[0,0,255,1]),[127.5,0,127.5,1]);assert.equal(contrastRatio([255,255,255],[0,0,0]),21);
});
test("actual text contrast thresholds, alpha and opaque shielding",()=>{
  assert.equal(textContrast(sample("rgb(118,118,118)",["rgb(255,255,255)"])).status,"PASS");
  assert.equal(textContrast(sample("rgb(119,119,119)",["rgb(255,255,255)"])).status,"FAIL");
  assert.equal(textContrast(sample("rgb(119,119,119)",["rgb(255,255,255)"],24)).status,"PASS");
  assert.equal(textContrast(sample("rgba(0,0,0,.2)",["rgb(255,255,255)"])).status,"FAIL");
  assert.equal(textContrast(sample("rgb(255,255,255)",["rgba(0,0,0,.5)","rgb(0,0,0)"])).status,"PASS");
  const opaque=sample("rgb(255,255,255)",["rgb(0,0,0)","rgb(255,255,255)"]);opaque.layers[1].complex=true;
  assert.equal(textContrast(opaque).status,"PASS");
  opaque.layers[1].group=true;assert.equal(textContrast(opaque).status,"REVIEW");
});
test("unknown/gradient backdrops require review instead of fake solid contrast",()=>{
  const s=sample("rgb(0,0,0)",["rgba(0,0,0,0)","rgb(255,255,255)"]);s.layers[1].complex=true;
  assert.equal(textContrast(s).status,"REVIEW");
  assert.equal(textContrast(sample("rgb(0,0,0)",["transparent"])).status,"REVIEW");
  assert.equal(textContrast(sample("oklch(0.5 0.2 0)",["rgb(255,255,255)"])).status,"REVIEW");
});
test("motion duration oracle handles lists, delay, repetitions, disabled and infinite effects",()=>{
  const s={transitionProperty:"color, transform",transitionDuration:"120ms, 0.2s",transitionDelay:"0s",animationName:"pulse",animationDuration:"200ms",animationDelay:"100ms",animationIterationCount:"2"};
  assert.deepEqual(motionBudget(s),{transition:.2,animation:.5,infinite:false,unknown:false});
  assert.equal(motionBudget({...s,animationIterationCount:"infinite"}).infinite,true);
  assert.deepEqual(motionBudget({...s,transitionProperty:"none",animationName:"none"}),{transition:0,animation:0,infinite:false,unknown:false});
  assert.equal(seconds("0.001s"),.001);assert.equal(seconds("auto"),null);
});
