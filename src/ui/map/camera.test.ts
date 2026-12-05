import {describe,it,expect} from "vitest";
import {fitView,normalizeView,zoomView,panView,scaleBar} from "./camera";
const fit=fitView({x:-5000,y:1000,width:20000,height:10000},{width:1000,height:500});
describe("Map presentation camera (not geometry kernel)",()=>{
 it("fits authored bounds with equal physical units on both axes",()=>{
  expect(fit.width/fit.height).toBe(2);expect(fit.x).toBeLessThan(-5000);expect(fit.y).toBeLessThan(1000);
  expect(fit.x+fit.width).toBeGreaterThan(15000);expect(fit.y+fit.height).toBeGreaterThan(11000);
 });
 it("keeps anchor stable through zoom and bounds repeated zoom",()=>{
  const a={x:.25,y:.75},z=zoomView(fit,fit,2,a);
  expect(z.x+z.width*a.x).toBeCloseTo(fit.x+fit.width*a.x);
  expect(z.y+z.height*a.y).toBeCloseTo(fit.y+fit.height*a.y);
  let v=fit;for(let i=0;i<100;i++)v=zoomView(v,fit,2);
  expect(v.width).toBeCloseTo(fit.width/32);expect(v.height).toBeCloseTo(fit.height/32);
 });
 it("pans in viewport fractions and rejects nonfinite presentation state",()=>{
  const v=panView(fit,fit,.1,-.2);expect(v.x).toBeCloseTo(fit.x-fit.width*.1);expect(v.y).toBeCloseTo(fit.y+fit.height*.2);
  const n=normalizeView({x:NaN,y:Infinity,width:NaN,height:NaN},fit);
  expect(Object.values(n).every(Number.isFinite)).toBe(true);
 });
 it("scale represents actual distance with no geometry mutation",()=>{
  const b=scaleBar(20000,1000)!;expect(b.mm).toBe(2000);expect(b.pixels).toBe(100);expect(b.label).toBe("2 m");
  expect(scaleBar(20000,0)).toBeNull();
 });
});
