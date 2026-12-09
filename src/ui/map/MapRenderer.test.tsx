import {describe,it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {MapRenderer,shapePath,crateHatch,crateBatches} from "./MapRenderer";
import {buildWallNetwork,wallSection} from "./wall-network";
import {WALL_VARIANTS,DOOR_VARIANTS} from "../../domain/map/variants";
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

 describe("Rev. 3 architectural family sections",()=>{
 const wall=(x:number,y:number,X:number,Y:number,variant:typeof WALL_VARIANTS[number]="masonry"):ProjectionShape=>({kind:"wall",layer:"architecture",material:"stone",variant,shape:{closed:false,outer:[{x,y},{x:X,y:Y}],holes:[],bounds:{x:Math.min(x,X),y:Math.min(y,Y),width:Math.abs(X-x),height:Math.abs(Y-y)}}});
 const {width,border}=wallSection(1500);
 const network=(items:ProjectionShape[])=>buildWallNetwork(items,width,border,true);
 // The generated footprint consists solely of positive-winding polygons.
 const covers=(path:string,x:number,y:number)=>path.split("Z").filter(Boolean).some(ring=>{const points=ring.slice(1).split("L").map(pair=>pair.split(" ").map(Number));let inside=false;for(let i=0,j=points.length-1;i<points.length;j=i++){const [a,b]=points[i]!,[c,d]=points[j]!;if(a===undefined||b===undefined||c===undefined||d===undefined)continue;if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;}return inside;});
 it("all 125 mixed variants share exact outer and core footprints",()=>{
  const base=network([wall(0,0,5000,0),wall(2500,0,2500,3500),wall(5000,0,5000,3000)]);
  for(const a of WALL_VARIANTS)for(const b of WALL_VARIANTS)for(const c of WALL_VARIANTS){const actual=network([wall(0,0,5000,0,a),wall(2500,0,2500,3500,b),wall(5000,0,5000,3000,c)]);expect(actual.outer).toBe(base.outer);expect(actual.core).toBe(base.core);}
 });
 it("deduplicates coincident wall spans and cuts only collinear hosted openings",()=>{
  const a=wall(0,0,5000,0),cross=wall(2500,-2000,2500,2000),cut=wall(2000,0,3000,0);
  const door:ProjectionShape={kind:"door",layer:"openings",material:"metal",variant:"bulkhead",shape:cut.shape};
  expect(network([a,a]).outer).toBe(network([a]).outer);
  const actual=network([a,cross,door]);expect(covers(actual.outer,2100,0)).toBe(false);expect(covers(actual.core,2500,100)).toBe(true);expect(covers(actual.outer,1900,0)).toBe(true);expect(covers(actual.outer,3100,0)).toBe(true);
 });
 it("renders hinged doors in their saved position with the dashed arc hidden when closed",()=>{
  const shape=wall(2000,0,3500,0).shape;
  const door:ProjectionShape={kind:"door",layer:"openings",material:"wood",variant:"hinged",shape};
  const render=(item:ProjectionShape)=>renderToStaticMarkup(<MapRenderer items={[item]} view={{x:0,y:-2000,width:5000,height:5000}} theme="basalt" gridMm={1500} grid width={800} height={800} projection/>);
  const closed=render(door),opened=render({...door,doorOpen:true});
  expect(closed).toMatch(/<path[^>]*data-door-swing=""[^>]*stroke-dasharray="[^"]+"[^>]*opacity="0"/);
  expect(opened).toMatch(/<path[^>]*data-door-swing=""[^>]*opacity="1"/);
  expect(closed).toContain('class="sc-map-door-leaf" transform="rotate(0)"');
  expect(opened).toContain('class="sc-map-door-leaf" transform="rotate(-90)"');
 });
 it("renders all registered door symbols and the same composed wall network",()=>{
  const a=wall(0,0,5000,0),opening=wall(2000,0,3000,0).shape;
  for(const variant of DOOR_VARIANTS){const door:ProjectionShape={kind:"door",layer:"openings",material:"metal",variant,shape:opening};const html=renderToStaticMarkup(<MapRenderer items={[a,door]} view={{x:-500,y:-500,width:6000,height:4000}} theme="basalt" gridMm={1500} grid width={800} height={600} projection/>);expect(html).toContain('data-opening-variant="'+variant+'"');expect(html).toContain('data-wall-network="uniform"');}
 });
});

it("renders an asymmetric double hinged door with independent opposite rotations",()=>{
 const shape:CompiledShape={closed:false,outer:[{x:1000,y:1000},{x:3000,y:1000}],holes:[],bounds:{x:1000,y:1000,width:2000,height:0}};
 const door:ProjectionShape={kind:"door",layer:"openings",material:"wood",shape,swing:{hinge:"both",side:"positive",angleDeg:60,splitPermille:350},doorOpen:true};
 const html=renderToStaticMarkup(<MapRenderer items={[door]} view={{x:0,y:0,width:4000,height:4000}} theme="basalt" gridMm={1000} grid width={800} height={800} projection/>);
 expect(html.match(/data-door-leaf=""/g)).toHaveLength(2);expect(html).toContain('transform="rotate(60)"');expect(html).toContain('transform="rotate(-60)"');
});

it("renders curved opening glazing and does not subtract its straight chord from unrelated walls",()=>{
 const pts=[{x:1000,y:1000},{x:1500,y:1200},{x:2000,y:1000}];
 const shape:CompiledShape={closed:false,outer:pts,holes:[],bounds:{x:1000,y:1000,width:1000,height:200}};
 const window:ProjectionShape={kind:"window",layer:"openings",material:"glass",shape};
 const html=renderToStaticMarkup(<MapRenderer items={[window]} view={{x:0,y:0,width:4000,height:4000}} theme="basalt" gridMm={1000} grid width={800} height={800} projection/>);
 expect(html).toContain('data-curved-glazing=""');
 const chord:ProjectionShape={kind:"wall",layer:"architecture",material:"stone",shape:{...shape,outer:[pts[0]!,pts[2]!],bounds:{x:1000,y:1000,width:1000,height:0}}};
 const {width,border}=wallSection(1000);
 expect(buildWallNetwork([chord,window],width,border,true).outer).toBe(buildWallNetwork([chord],width,border,true).outer);
});

it("composes identical ordered wall footprints for reversed shared curves and shuffled junctions",()=>{
 const make=(outer:CompiledShape["outer"],variant:ProjectionShape["variant"]="masonry"):ProjectionShape=>({kind:"wall",layer:"architecture",material:"stone",...(variant?{variant}:{}),shape:{closed:false,outer,holes:[],bounds:{x:Math.min(...outer.map(p=>p.x)),y:Math.min(...outer.map(p=>p.y)),width:Math.max(...outer.map(p=>p.x))-Math.min(...outer.map(p=>p.x)),height:Math.max(...outer.map(p=>p.y))-Math.min(...outer.map(p=>p.y))}}});
 const curve=[{x:0,y:0},{x:1000,y:100},{x:2000,y:400},{x:3000,y:900}],a=make(curve),b=make([{x:1000,y:100},{x:1000,y:1600}],"brick"),c=make([{x:2000,y:400},{x:2800,y:-800}],"rock");
 const {width,border}=wallSection(1000),paint=(xs:ProjectionShape[])=>buildWallNetwork(xs,width,border,true);
 expect(paint([a,b,c])).toEqual(paint([c,make([...curve].reverse()),b,a]));
 expect(paint([a,b,c]).outer).not.toMatch(/NaN|Infinity/);
});

it("world-anchored room finishes share one pattern and suppress fine detail at distant zoom",()=>{
 const surface={pattern:"brick" as const,moduleMm:600,angleDeg:45,intensityPermille:220};
 const shape:CompiledShape={closed:true,outer:[{x:0,y:0},{x:4000,y:0},{x:4000,y:4000},{x:0,y:4000}],holes:[[{x:1000,y:1000},{x:1000,y:2000},{x:2000,y:2000},{x:2000,y:1000}]],bounds:{x:0,y:0,width:4000,height:4000}};
 const item:ProjectionShape={kind:"room",layer:"architecture",material:"stone",shape,surface};
 const render=(size:number)=>renderToStaticMarkup(<MapRenderer items={[item,item]} view={shape.bounds} theme="basalt" gridMm={1000} grid={false} width={size} height={size} projection/>);
 const near=render(800),far=render(40);
 expect(near.match(/data-floor-pattern="brick"/g)).toHaveLength(1);
 expect(near).toContain('patternUnits="userSpaceOnUse"');expect(near).toContain('patternTransform="rotate(45)"');
 expect(near).toContain('fill-rule="evenodd"');expect(far).not.toContain('data-floor-pattern="brick"');
});

it("renders explicit directed flight and bounded tread geometry instead of a generic floor hatch",()=>{
 const shape:CompiledShape={closed:true,outer:[{x:1000,y:1000},{x:2200,y:1000},{x:2200,y:4000},{x:1000,y:4000}],holes:[],bounds:{x:1000,y:1000,width:1200,height:3000}};
 const item:ProjectionShape={kind:"stairs",layer:"infrastructure",material:"stone",shape,stair:{start:{x:1600,y:4000},end:{x:1600,y:1000},widthMm:1200,steps:12}};
 const render=(size:number)=>renderToStaticMarkup(<MapRenderer items={[item]} view={{x:0,y:0,width:5000,height:5000}} theme="basalt" gridMm={1000} grid={false} width={size} height={size} projection/>);
 const near=render(1000),far=render(80);
 expect(near).toContain('data-stair-flight="straight"');expect(near).toContain('data-stair-treads="12"');expect(near).toContain('data-stair-ascent=""');
 expect(far).not.toContain('data-stair-treads=');
});

it("renders composite stairs with two directed flights and a visible landing",()=>{
 const shape:CompiledShape={closed:true,outer:[{x:0,y:0},{x:3000,y:0},{x:3000,y:3000},{x:2000,y:3000},{x:2000,y:1000},{x:1000,y:1000},{x:1000,y:3000},{x:0,y:3000}],holes:[],bounds:{x:0,y:0,width:3000,height:3000}};
 const item:ProjectionShape={kind:"stairs",layer:"infrastructure",material:"stone",shape,stairRoute:{flights:[{start:{x:500,y:3000},end:{x:500,y:1000},widthMm:1000,steps:8,riseMm:1500},{start:{x:2500,y:1000},end:{x:2500,y:3000},widthMm:1000,steps:8,riseMm:1500}],landings:[{outer:[{x:0,y:0},{x:3000,y:0},{x:3000,y:1000},{x:0,y:1000}]}]}};
 const html=renderToStaticMarkup(<MapRenderer items={[item]} view={{x:0,y:0,width:4000,height:4000}} theme="basalt" gridMm={1000} grid={false} width={1000} height={1000} projection/>);
 expect(html).toContain('data-stair-flight="composite"');expect(html.match(/data-stair-ascent=""/g)).toHaveLength(2);expect(html.match(/data-stair-treads="8"/g)).toHaveLength(2);expect(html).toContain('data-stair-landing=""');
});

it("paints occupied solid volumes from lower to higher and renders raised deck finish",()=>{
 const shape:CompiledShape={closed:true,outer:[{x:0,y:0},{x:2000,y:0},{x:2000,y:2000},{x:0,y:2000}],holes:[],bounds:{x:0,y:0,width:2000,height:2000}};
 const deck:ProjectionShape={kind:"platform",layer:"architecture",material:"metal",shape,volume:{z:1800,height:200},surface:{pattern:"grating",moduleMm:500,angleDeg:0}};
 const low:ProjectionShape={kind:"crate",layer:"furnishing",material:"wood",shape,volume:{z:0,height:1000}},high:ProjectionShape={kind:"crate",layer:"furnishing",material:"stone",shape,volume:{z:2000,height:800}};
 const html=renderToStaticMarkup(<MapRenderer items={[high,deck,low]} view={{x:0,y:0,width:4000,height:4000}} theme="basalt" gridMm={1000} grid={false} width={1000} height={1000} projection/>);
 expect(html).toContain('data-platform-top="2000"');expect(html).toContain('data-floor-pattern="grating"');
 expect(html.indexOf('fill="#bca080"')).toBeLessThan(html.indexOf('data-platform-top="2000"'));
 expect(html.indexOf('data-platform-top="2000"')).toBeLessThan(html.indexOf('fill="#30363a"'));
});

it("renders each barrier independently and keeps physical thickness out of paint widths",()=>{
 const shape:CompiledShape={closed:false,outer:[{x:0,y:1000},{x:3000,y:1000}],holes:[],bounds:{x:0,y:1000,width:3000,height:0}};
 const item:ProjectionShape={kind:"barrier",layer:"architecture",material:"stone",shape,variant:"parapet",section:{z:0,height:1100,thicknessMm:100}};
 const render=(i:ProjectionShape)=>renderToStaticMarkup(<MapRenderer items={[i]} view={{x:0,y:0,width:4000,height:4000}} theme="basalt" gridMm={1000} grid={false} width={1000} height={1000} projection/>);
 expect(render(item)).toContain('data-barrier-variant="parapet"');
 expect(render({...item,variant:"balustrade"})).toContain('data-barrier-variant="balustrade"');
 expect(render({...item,variant:"railing"})).toContain('data-barrier-variant="railing"');
 const strokes=(html:string)=>html.match(/stroke-width="[^"]+"/g);
 expect(strokes(render(item))).toEqual(strokes(render({...item,section:{z:0,height:1100,thicknessMm:900}})));
});

it("renders moving bridge endpoints, stowed deck fraction and fixed hinge without private metadata",()=>{
 const shape:CompiledShape={closed:true,outer:[{x:0,y:1000},{x:4000,y:1000},{x:4000,y:2200},{x:0,y:2200}],holes:[],bounds:{x:0,y:1000,width:4000,height:1200}};
 const bridge:ProjectionShape={kind:"bridge",layer:"infrastructure",material:"wood",shape,bridgeMotion:{kind:"retract",start:{x:0,y:1600},end:{x:4000,y:1600},widthMm:1200,stowedPermille:250},bridgeStowed:true};
 const render=(item:ProjectionShape)=>renderToStaticMarkup(<MapRenderer items={[item]} view={{x:0,y:0,width:5000,height:5000}} theme="basalt" gridMm={1000} grid={false} width={1000} height={1000} projection/>);
 expect(render(bridge)).toContain('data-bridge-state="stowed"');expect(render(bridge)).toContain('transform="scale(0.25 1)"');
 const deployed={...bridge};delete deployed.bridgeStowed;expect(render(deployed)).toContain('transform="scale(1 1)"');
 expect(render({...bridge,bridgeMotion:{kind:"drawbridge",start:{x:0,y:1600},end:{x:4000,y:1600},widthMm:1200,raisedAngleDeg:90}})).toContain('transform="scale(0 1)"');
});

it("renders all mechanism variants without public interactive affordances",()=>{for(const variant of ["lever","valve","pressure-plate","trap","generator","pump","panel","container"] as const){const item:ProjectionShape={kind:"mechanism",layer:"infrastructure",shape,material:"metal",variant};const html=renderToStaticMarkup(<MapRenderer items={[item]} view={shape.bounds} theme="blueprint" gridMm={1000} grid width={600} height={600} projection/>);expect(html).toContain('data-mechanism="'+variant+'"');expect(html).not.toContain('role="button"');}});

it("renders cabin and empty shaft as ordinary public geometry",()=>{const render=(kind:"lift"|"shaft")=>renderToStaticMarkup(<MapRenderer items={[{kind,layer:"infrastructure",shape,material:"metal"}]} view={shape.bounds} theme="blueprint" gridMm={1000} grid width={600} height={600} projection/>);expect(render("lift")).not.toEqual(render("shaft"));expect(render("shaft")).not.toContain('role="button"');expect(render("lift")).not.toContain("liftInitial");});

it("draws portcullis and retractable wall with distinct open endpoints",()=>{const opening:CompiledShape={closed:false,outer:[{x:0,y:1000},{x:3000,y:1000}],holes:[],bounds:{x:0,y:1000,width:3000,height:0}};const render=(variant:"portcullis"|"sliding-wall",open:boolean)=>renderToStaticMarkup(<MapRenderer items={[{kind:"door",layer:"openings",material:"metal",variant,shape:opening,...(open?{doorOpen:true as const}:{})}]} view={{x:-1000,y:-1000,width:5000,height:4000}} theme="basalt" gridMm={1000} grid={false} width={1000} height={1000} projection/>);expect(render("portcullis",true)).toContain('data-moving-barrier="portcullis" opacity="0"');expect(render("portcullis",false)).toContain('data-moving-barrier="portcullis" opacity="1"');expect(render("sliding-wall",true)).toContain('data-moving-barrier="sliding-wall" opacity="1" transform="scale(0 1)"');expect(render("sliding-wall",false)).toContain('data-moving-barrier="sliding-wall" opacity="1" transform="scale(1 1)"');});

it("renders disclosed hatch state with no policy metadata",()=>{const render=(hatchState:"open"|"closed")=>renderToStaticMarkup(<MapRenderer items={[{kind:"vertical-opening",layer:"infrastructure",shape,material:"metal",hatchState}]} view={shape.bounds} theme="blueprint" gridMm={1000} grid width={600} height={600} projection/>);expect(render("open")).toContain('data-hatch-state="open"');expect(render("closed")).toContain('data-hatch-state="closed"');expect(render("open")).not.toEqual(render("closed"));expect(render("closed")).not.toContain("hatchPolicy");});

it("renders semantic terrain as local world-anchored finish and keeps low-zoom fill",()=>{for(const pattern of ["water","magma","mud","rubble","arcane","chasm"] as const){const item:ProjectionShape={kind:"terrain",layer:"architecture",material:"neutral",shape,surface:{pattern,moduleMm:700,angleDeg:0,intensityPermille:400}};const render=(width:number)=>renderToStaticMarkup(<MapRenderer items={[item]} view={shape.bounds} theme="blueprint" gridMm={1000} grid={false} width={width} height={width} projection/>);const near=render(600);expect(near).toContain('data-terrain-pattern="'+pattern+'"');expect(near).toContain('data-floor-pattern="'+pattern+'"');expect(near).toContain('patternUnits="userSpaceOnUse"');expect(near).toContain('fill-rule="evenodd"');const far=render(20);expect(far).toContain('data-terrain-pattern="'+pattern+'"');expect(far).not.toContain('data-floor-pattern="'+pattern+'"');}});

it("renders explicit conduit sections without graph identifiers",()=>{const line:CompiledShape={closed:false,outer:[{x:0,y:1000},{x:4000,y:1000}],holes:[],bounds:{x:0,y:1000,width:4000,height:0}};for(const variant of ["pipe","channel","duct","cable"] as const){const html=renderToStaticMarkup(<MapRenderer items={[{kind:"conduit",layer:"infrastructure",material:"metal",variant,shape:line,section:{z:500,height:200,thicknessMm:200}}]} view={{x:0,y:0,width:4000,height:4000}} theme="basalt" gridMm={1000} grid width={600} height={600} projection/>);expect(html).toContain('data-conduit-variant="'+variant+'"');expect(html).toContain('stroke-width="200"');expect(html).not.toContain("conduitLinks");}});

import {spiralFootprint} from "../../domain/map/spiral-stair";
import {compileGeometry} from "../../domain/map/curves";
import {newBudget} from "../../domain/map/kernel";
it("renders spiral treads and ascent while preserving the annular opening",()=>{const spiralStair={center:{x:2000,y:2000},innerRadiusMm:700,outerRadiusMm:1800,startMilliDeg:0,sweepMilliDeg:360000,steps:18};const shape=compileGeometry(spiralFootprint(spiralStair),"test",newBudget());const item:ProjectionShape={kind:"stairs",layer:"infrastructure",material:"stone",shape,spiralStair};const render=(width:number)=>renderToStaticMarkup(<MapRenderer items={[item]} view={{x:0,y:0,width:4000,height:4000}} theme="basalt" gridMm={1000} grid={false} width={width} height={width} projection/>);const html=render(1000);expect(html).toContain('data-stair-flight="spiral"');expect(html).toContain('data-stair-treads="18"');expect(html).toContain('data-stair-ascent=""');expect(html).toContain('clip-rule="evenodd"');expect(render(40)).not.toContain('data-stair-treads="18"');});

it("paints current liquid surface over the bed and below raised platforms",()=>{const shape:CompiledShape={closed:true,outer:[{x:0,y:0},{x:4000,y:0},{x:4000,y:4000},{x:0,y:4000}],holes:[],bounds:{x:0,y:0,width:4000,height:4000}};const bed:ProjectionShape={kind:"terrain",layer:"architecture",material:"stone",shape,surface:{pattern:"rock",moduleMm:500,angleDeg:0}},wet:ProjectionShape={...bed,surface:{pattern:"water",moduleMm:500,angleDeg:0},liquidSurfaceZ:0},deck:ProjectionShape={kind:"platform",layer:"architecture",material:"metal",shape,volume:{z:1000,height:200}};const html=renderToStaticMarkup(<MapRenderer items={[wet,deck,bed]} view={{x:0,y:0,width:4000,height:4000}} theme="basalt" gridMm={1000} grid={false} width={600} height={600} projection/>);expect(html.indexOf('data-terrain-pattern="rock"')).toBeLessThan(html.indexOf('data-liquid-surface-z="0"'));expect(html.indexOf('data-liquid-surface-z="0"')).toBeLessThan(html.indexOf('data-platform-top="1200"'));});

it("renders only authorized local conduit riser ends",()=>{const line:CompiledShape={closed:false,outer:[{x:1000,y:3000},{x:3000,y:3000}],holes:[],bounds:{x:1000,y:3000,width:2000,height:0}},pipe:ProjectionShape={kind:"conduit",layer:"infrastructure",material:"metal",variant:"pipe",shape:line,section:{z:700,height:200,thicknessMm:200}};const render=(item:ProjectionShape)=>renderToStaticMarkup(<MapRenderer items={[item]} view={{x:0,y:0,width:6000,height:6000}} theme="basalt" gridMm={1000} grid={false} width={600} height={600} projection/>);expect(render(pipe)).not.toContain("data-riser-end");const html=render({...pipe,riserEnds:["end"]});expect(html).toContain('data-riser-end="end"');expect(html).toContain('cx="3000"');expect(html).not.toContain('data-riser-end="start"');});

it("renders distinct mechanism state glyphs without source metadata",()=>{const body:CompiledShape={closed:true,outer:[{x:1000,y:1000},{x:2000,y:1000},{x:2000,y:2000},{x:1000,y:2000}],holes:[],bounds:{x:1000,y:1000,width:1000,height:1000}},device:ProjectionShape={kind:"mechanism",layer:"infrastructure",material:"metal",variant:"valve",shape:body};const render=(item:ProjectionShape)=>renderToStaticMarkup(<MapRenderer items={[item]} view={{x:0,y:0,width:4000,height:4000}} theme="basalt" gridMm={1000} grid={false} width={600} height={600} projection/>);const a=render({...device,mechanismState:"closed"}),b=render({...device,mechanismState:"open"});expect(a).toContain('data-mechanism-state="closed"');expect(b).toContain('data-mechanism-state="open"');expect(a).toContain("M5 5L19 19");expect(b).toContain("M4 12H20M16 8");expect(render(device)).not.toContain("data-mechanism-state");});

it("renders rotating and translating decks at their actual stowed poses",()=>{const deck:CompiledShape={closed:true,outer:[{x:4000,y:5600},{x:8000,y:5600},{x:8000,y:6400},{x:4000,y:6400}],holes:[],bounds:{x:4000,y:5600,width:4000,height:800}},bridge:ProjectionShape={kind:"bridge",layer:"infrastructure",material:"metal",shape:deck,bridgeStowed:true,bridgeMotion:{kind:"rotate",start:{x:4000,y:6000},end:{x:8000,y:6000},widthMm:800,angleDeg:-90}};const render=(item:ProjectionShape)=>renderToStaticMarkup(<MapRenderer items={[item]} view={{x:0,y:0,width:12000,height:14000}} theme="basalt" gridMm={1000} grid={false} width={600} height={600} projection/>);expect(render(bridge)).toContain('data-bridge-deck="" transform="rotate(-90)"');expect(render({...bridge,bridgeMotion:{kind:"translate",start:{x:4000,y:6000},end:{x:8000,y:6000},widthMm:800,stowedStart:{x:4000,y:4000}}})).toContain('data-bridge-deck="" transform="translate(0 -2000)"');});

it("clips natural relief contours and solid symbols to authored geometry",()=>{const terrain:ProjectionShape={kind:"terrain",layer:"architecture",material:"stone",shape,surface:{pattern:"rock",moduleMm:500,angleDeg:0},terrainSlope:{start:{x:0,y:3000},end:{x:4000,y:3000},bottomZ:-1000,riseMm:2000,contours:3}};const html=renderToStaticMarkup(<MapRenderer items={[terrain,{kind:"column",layer:"architecture",material:"stone",variant:"stalactite",shape}]} view={shape.bounds} theme="basalt" gridMm={1000} grid={false} width={1000} height={1000} projection/>);expect(html).toContain('data-terrain-slope=""');expect(html).toContain('data-slope-bottom="-1000"');expect(html).toContain('data-slope-top="1000"');expect(html).toContain('data-terrain-contours="3"');expect(html).toContain('clip-rule="evenodd"');expect(html).toContain('data-natural-solid="stalactite"');});

it("renders clipped parameterized arcane glyphs and distinct confirmed state",()=>{const item:ProjectionShape={kind:"terrain",layer:"architecture",material:"stone",shape,surface:{pattern:"arcane",moduleMm:500,angleDeg:0},arcaneMotif:{kind:"portal",center:{x:3000,y:3000},radiusMm:800,angleMilliDeg:45000,spokes:8},arcaneEffect:{state:"latent",z:0,height:1500}};const render=(x:ProjectionShape)=>renderToStaticMarkup(<MapRenderer items={[x]} view={shape.bounds} theme="basalt" gridMm={1000} grid={false} width={1000} height={1000} projection/>);const a=render(item),b=render({...item,arcaneEffect:{state:"active",z:0,height:1500}});expect(a).toContain('data-arcane-motif="portal"');expect(a).toContain('data-arcane-state="latent"');expect(a).toContain('rotate(45)');expect(a).toContain('clip-rule="evenodd"');expect(b).toContain('data-arcane-state="active"');expect(b).not.toContain('data-arcane-state="latent"');});
