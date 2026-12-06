import {describe,it,expect} from "vitest";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {renderToStaticMarkup} from "react-dom/server";
import {validatePackageBytes} from "../../domain/adventure/package";
import {validateMap,compileFloor} from "../../domain/map/geometry";
import {initialMapState,reduceMapState} from "../../domain/map/state";
import {projectMap,validateProjectionDTO} from "../../domain/map/projection";
import type {MapSessionState,ProjectionDTO} from "../../domain/map/contracts";
import {MapRenderer,type MapTheme} from "./MapRenderer";
import {fitView} from "./camera";

const fixture="fixtures/iteration-b/meridian-observatory.scadventure";
const sha=(text:string)=>createHash("sha256").update(text).digest("hex");
const escapeText=(text:string)=>text.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
function page(title:string,css:string,body:string){
 return "<!doctype html><html lang='en'><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>"+escapeText(title)+"</title><style>"+css+
 "\nhtml{color-scheme:dark}body{margin:0;padding:24px;background:#0c1020;color:#e5e9f2;font:16px/1.5 system-ui,sans-serif}main{max-width:1320px;margin:auto}h1{font-size:1.75rem}h2{font-size:1rem;margin:0 0 8px}article{min-width:0}article,.public-reference{max-width:100%;overflow:auto}figure{position:relative;margin:0;width:960px;height:540px;overflow:hidden;border-radius:10px;box-shadow:0 0 0 1px #303b54}.gallery{display:grid;grid-template-columns:minmax(0,1fr);gap:20px}p{color:#adb9d0}"+ 
 "</style><main><h1>"+escapeText(title)+"</h1>"+body+"</main></html>";
}
describe("B actual fixture renderer and projection reference",()=>{
 it("renders both floors/themes from the real validated package and only projected disclosed geometry",async()=>{
  const bytes=Uint8Array.from(await readFile(fixture));
  const parsed=await validatePackageBytes(bytes);
  const source=parsed.adventure.maps?.find(map=>map.id==="meridian");
  expect(source).toBeDefined();
  const map=validateMap(source);
  expect(map.floors.map(f=>f.id)).toEqual(["ground","upper"]);
  const scope={id:parsed.adventure.manifest.id,revision:parsed.adventure.manifest.revision,mapId:map.id,sessionId:"renderer-reference"};
  let state:MapSessionState=initialMapState(scope,map);
  state=reduceMapState(state,map,{kind:"reveal",floorId:"ground",regionId:"hall"});
  state=reduceMapState(state,map,{kind:"send",floorId:"ground",camera:null});
  state=reduceMapState(state,map,{kind:"blackout",value:false});
  const projected:ProjectionDTO=validateProjectionDTO(projectMap(map,state));
  expect(projected.blackout).toBe(false);expect(projected.bounds).not.toBeNull();expect(projected.shapes.length).toBeGreaterThan(0);
  expect(JSON.stringify(projected)).not.toMatch(/PRIVATE ECLIPSE|hidden-room|regionId|label/);
  const cards:string[]=[];
  for(const floor of map.floors){
   const compiled=compileFloor(map,floor.id);
   expect(compiled.elements.length).toBeGreaterThan(0);
   for(const theme of ["blueprint","obsidian"] as const satisfies readonly MapTheme[]){
    const size={width:960,height:540};
    const items=compiled.elements.map(element=>({kind:element.kind,layer:element.layer,shape:element.shape,material:element.material,undisclosed:!state.revealed.includes(JSON.stringify([floor.id,element.regionId]))}));
    const html=renderToStaticMarkup(<MapRenderer items={items} view={fitView(compiled.bounds,size)} theme={theme} gridMm={map.gridMm} grid width={size.width} height={size.height}/>,{identifierPrefix:floor.id+"-"+theme+"-"});
    expect(html).toContain('aria-label="Map plan"');expect(html).toContain('fill-rule="evenodd"');
    cards.push("<article><h2>"+escapeText(floor.label+" · "+theme)+"</h2><figure>"+html+"</figure></article>");
   }
  }
  const size={width:960,height:540};
  const player=renderToStaticMarkup(<MapRenderer projection items={projected.shapes} view={fitView(projected.bounds!,size)} theme="obsidian" gridMm={projected.gridMm} grid width={size.width} height={size.height}/>,{identifierPrefix:"public-"});
  expect(player).toContain('aria-label="Projected map"');expect(player).not.toMatch(/PRIVATE ECLIPSE|hidden-room|data-region|sc-map-selectable/);
  expect(projectMap(map,{...state,blackout:true}).shapes).toEqual([]);
  // Real SSR output, not a browser screenshot or a full interactive qualification.
  if(process.env.QA_CANDIDATE_SHA||process.env.SC_MAP_PREVIEW==="1"){
   const css=await readFile("src/ui/map/map.css","utf8");
   const dir="qa-evidence/map-renderer-reference";await mkdir(dir,{recursive:true});
   const dm=page("Meridian Observatory — DM renderer",css,"<p>Original synthetic v2 package · actual compiled SVG · reference only (not the interactive app).</p><div class='gallery'>"+cards.join("")+"</div>");
   const publicPage=page("Meridian Observatory — player renderer",css,"<p>Actual sanitized projection DTO · only the explicitly revealed hall.</p><div class='public-reference'><figure>"+player+"</figure></div>");
   await writeFile(dir+"/dm.html",dm);await writeFile(dir+"/projection.html",publicPage);
   await writeFile(dir+"/manifest.json",JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA??"LOCAL",fixtureDigest:parsed.digest,files:{"dm.html":sha(dm),"projection.html":sha(publicPage)},projectedShapes:projected.shapes.length,mode:"actual React SSR; not browser screenshot or baseline approval"},null,2));
  }
 },30000);
});
