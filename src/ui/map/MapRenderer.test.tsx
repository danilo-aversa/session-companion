import {describe,it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {MapRenderer,shapePath,crateHatch,crateBatches} from "./MapRenderer";
import type {CompiledShape,ProjectionShape} from "../../domain/map/contracts";
const shape:CompiledShape={closed:true,outer:[{x:0,y:0},{x:4000,y:0},{x:4000,y:4000},{x:0,y:4000}],holes:[[{x:1000,y:1000},{x:1000,y:2000},{x:2000,y:2000},{x:2000,y:1000}]],bounds:{x:0,y:0,width:4000,height:4000}};
describe("Shared compiled map renderer",()=>{
 it("serializes adapter rings and holes without reconstructing geometry",()=>expect(shapePath(shape)).toBe("M0 0 L4000 0 L4000 4000 L0 4000ZM1000 1000 L1000 2000 L2000 2000 L2000 1000Z"));
 it("renders sanitized projection shapes with evenodd holes and no interactive or metadata DOM",()=>{
  const item:ProjectionShape={kind:"room",layer:"architecture",shape,material:"stone"};
  const html=renderToStaticMarkup(<MapRenderer items={[item]} view={shape.bounds} theme="blueprint" gridMm={1000} grid width={600} height={600} projection/>);
  expect(html).toContain('aria-label="Projected map"');expect(html).toContain('fill-rule="evenodd"');expect(html).not.toContain("sc-map-selectable");expect(html).not.toContain("<script");expect(html).not.toContain("data-region");
 });
 it("keeps shape path identical when theme changes",()=>{
  const item:ProjectionShape={kind:"stairs",layer:"infrastructure",shape,material:"metal"};
  const output=(theme:"blueprint"|"obsidian")=>renderToStaticMarkup(<MapRenderer items={[item]} view={shape.bounds} theme={theme} gridMm={1000} grid width={600} height={600}/>);
  for(const theme of ["blueprint","obsidian"] as const)expect(output(theme)).toContain('d="'+shapePath(shape)+'"');
 });
});

describe("Crate pattern paint optimization",()=>{
 const rectangle:CompiledShape={closed:true,outer:[{x:100,y:100},{x:800,y:100},{x:800,y:800},{x:100,y:800}],holes:[],bounds:{x:100,y:100,width:700,height:700}};
 it("uses the same global 600 mm diagonal families clipped to rectangular footprint",()=>{
  expect(crateHatch(rectangle)).toBe("M100 700L200 800M100 100L800 800M700 100L800 200M100 500L500 100M400 800L800 400");
  expect(crateHatch(shape)).toBeNull();
  expect(crateHatch({...rectangle,outer:[{x:100,y:100},{x:800,y:100},{x:800,y:700},{x:100,y:800}]})).toBeNull();
 });
 it("keeps all rectangular crate base paths and public projection metadata isolation",()=>{
  const item:ProjectionShape={kind:"crate",layer:"furnishing",shape:rectangle,material:"wood"};
  const html=renderToStaticMarkup(<MapRenderer items={[item]} view={rectangle.bounds} theme="blueprint" gridMm={1000} grid width={600} height={600} projection/>);
  expect(html).toContain('d="'+shapePath(rectangle)+'"');expect(html).toContain('d="'+crateHatch(rectangle)+'"');
  expect(html).not.toContain("sc-map-selectable");
 });
});

 describe("Disjoint crate paint batches",()=>{
 const rectangle=(x:number):CompiledShape=>({closed:true,outer:[{x,y:100},{x:x+700,y:100},{x:x+700,y:800},{x,y:800}],holes:[],bounds:{x,y:100,width:700,height:700}});
 const item=(x:number):ProjectionShape=>({kind:"crate",layer:"furnishing",shape:rectangle(x),material:"wood"});
 it("keeps all exact base paths and only batches disjoint hatch paths",()=>{
  const items=[item(100),item(1100),item(2100)];
  const batches=crateBatches(items,256);expect(batches).toHaveLength(1);
  expect(batches[0]?.hatch).toBe(items.map(i=>crateHatch(i.shape)).join(""));
  expect(crateBatches(items,512)).toHaveLength(3);
  expect(crateBatches([item(100),item(500)],256)).toHaveLength(2);
  expect(crateBatches([item(100),{...item(1100),selected:true},item(2100)],256)).toHaveLength(3);
  expect(crateBatches([item(100),{...item(1100),undisclosed:true}],256)).toHaveLength(2);
  const html=renderToStaticMarkup(<MapRenderer items={items} view={{x:0,y:0,width:4000,height:1000}} theme="blueprint" gridMm={1000} grid width={800} height={200} projection/>);
  for(const i of items)expect(html).toContain('d="'+shapePath(i.shape)+'"');
  expect(html).toContain('d="'+items.map(i=>crateHatch(i.shape)).join("")+'"');
 });
});
