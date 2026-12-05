import {describe,it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {MapRenderer,shapePath} from "./MapRenderer";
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
