import assert from "node:assert/strict";
import {test} from "node:test";
import {readFile} from "node:fs/promises";
import {compileConstruction,compileConstructionDetailed} from "../src/domain/map/construction-runtime.mjs";
import {diffConstructionMaps} from "../src/domain/map/construction-diff.mjs";
import {compileFloor,validateMap} from "../src/domain/map/geometry.ts";
import {initialMapState,reduceMapState} from "../src/domain/map/state.ts";
import {projectMap} from "../src/domain/map/projection.ts";
import {compileGeometry} from "../src/domain/map/curves.ts";
import {filledArea2,newBudget} from "../src/domain/map/kernel.ts";
const fixture=async name=>JSON.parse(await readFile(new URL("../examples/construction/"+name+".recipe.json",import.meta.url),"utf8"));
const pilot=await fixture("pilot"),ops=await fixture("operators"),vertical=await fixture("vertical");
const copy=x=>JSON.parse(JSON.stringify(x));
const e=(m,id)=>m.floors.flatMap(x=>x.elements).find(x=>x.id===id);
const reject=(source,edit,code)=>{const r=copy(source);edit(r);assert.throws(()=>compileConstruction(r),error=>error?.diagnostic?.code===code);};
test("canonical pilot, deterministic expansion, intentional door and unchanged source",()=>{
 const before=JSON.stringify(pilot),a=compileConstruction(copy(pilot)),b=compileConstruction(copy(pilot));
 assert.deepEqual(a,b);assert.equal(JSON.stringify(pilot),before);assert.equal(a.floors[0].elements.length,15);
 assert.equal(a.floors[0].elements.filter(x=>x.kind==="door").length,1);
 assert.deepEqual(e(a,"door-a-b").geometry.start,{x:6000,y:2400});assert.deepEqual(a.connections[0].from.point,{x:6000,y:2900});
 assert.deepEqual(e(a,"col--east").geometry.center,{x:4500,y:1500});
 assert.deepEqual(e(a,"col-upper--east").geometry.center,{x:4500,y:4500});
 assert.deepEqual(validateMap(JSON.parse(JSON.stringify(a))),a);
 assert.ok(compileFloor(a,"ground").elements.some(x=>x.id==="door-a-b"));
});
test("private door and other room not disclosed until both ends revealed",()=>{
 const map=compileConstruction(copy(pilot)),scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"test"};
 let s=initialMapState(scope,map);s=reduceMapState(s,map,{kind:"reveal",floorId:"ground",regionId:"a"});s=reduceMapState(s,map,{kind:"blackout",value:false});
 const first=projectMap(map,s);assert.equal(first.shapes.filter(x=>x.kind==="door").length,0);
 s=reduceMapState(s,map,{kind:"reveal",floorId:"ground",regionId:"b"});
 const second=projectMap(map,s);assert.equal(second.shapes.filter(x=>x.kind==="door").length,1);
 assert.ok(!JSON.stringify(second).includes("door-a-b"));
});
test("boolean operators and offset through actual shared kernel",()=>{
 const map=compileConstruction(copy(ops)),regions=map.floors[0].regions;
 const area=g=>filledArea2(compileGeometry(g,"test",newBudget()))/2;
 assert.equal(area(regions[0].geometry),55_000_000);assert.equal(regions[0].geometry.holes.length,1);
 assert.equal(area(regions[1].geometry),20_000_000);
 assert.equal(area(regions[2].geometry),4_000_000);
 assert.equal(area(e(map,"offset-crate").geometry),1_440_000);
});
test("reflection, rotation, local z and stable repeat IDs",()=>{
 const r=copy(pilot);r.floors[0].frames.push({id:"mirror",origin:{x:5500,y:3500,z:500},mirrorX:true,rotateMilliDeg:90000});
 r.floors[0].elements.push({id:"rotated",kind:"crate",label:"Rotated",regionId:"a",frame:"mirror",geometry:{kind:"rectangle",bounds:{x:200,y:200,width:300,height:500}},z:0,height:100,material:"wood"});
 const a=compileConstruction(r);assert.equal(e(a,"rotated").z,500);assert.deepEqual(e(a,"rotated").geometry.bounds,{x:4800,y:3000,width:500,height:300});
 const next=copy(pilot);next.floors[0].elements[2].repeat={kind:"linear",keys:["west","middle","east"],step:{x:1500,y:0,z:0}};
 const b=compileConstruction(next);assert.ok(e(b,"col--west")&&e(b,"col--east")&&e(b,"col--middle"));
});
test("radial and matrix repetitions with explicit names",()=>{
 const r=copy(pilot);r.floors[0].elements=r.floors[0].elements.filter(x=>!x.template);r.floors[0].frames.push({id:"center",origin:{x:3000,y:3000,z:0}},{id:"matrix-in-b",parent:"east-room",origin:{x:1000,y:1000,z:0}});
 r.floors[0].elements.push({id:"radial",template:"column-template",version:1,label:"Radial",regionId:"a",frame:"center",repeat:{kind:"radial",keys:["a","b","c","d"],radiusMm:1500,startMilliDeg:0,stepMilliDeg:90000}},
 {id:"matrix",template:"column-template",version:1,label:"Matrix",regionId:"b",frame:"matrix-in-b",values:{radiusMm:200},repeat:{kind:"matrix",rows:["r1","r2"],columns:["c1","c2"],rowStep:{x:0,y:2000,z:0},columnStep:{x:2000,y:0,z:0}}});
 const m=compileConstruction(r);assert.deepEqual(e(m,"radial--b").geometry.center,{x:3000,y:4500});assert.deepEqual(e(m,"matrix--r2--c2").geometry.center,{x:9000,y:3000});
});
test("invalid inputs rejected by authoring layer and canonical validator",()=>{
 reject(pilot,x=>x.floors[0].perimeters[1].edges.push({id:"duplicate",index:3}),"WALL_OVERLAP");
 reject(pilot,x=>x.floors[0].elements[4].host.wallId="absent","HOST");
 reject(pilot,x=>x.floors[0].elements[4].host.end=7000,"HOST_INTERVAL");
 reject(pilot,x=>x.floors[0].frames[0].parent="east-room","CYCLE");
 reject(pilot,x=>x.floors[0].constraints[1].minMm=3100,"INTEGER");
 reject(pilot,x=>{x.floors[0].constraints[1].minMm=3100;x.floors[0].constraints[1].maxMm=4000},"CONSTRAINT");
 reject(pilot,x=>x.extra=true,"UNKNOWN_FIELD");
 reject(pilot,x=>x.floors[0].elements[2].version=2,"TEMPLATE_VERSION");
 reject(pilot,x=>x.floors[0].frames[0].origin.z=100,"REGION_Z");
 reject(pilot,x=>x.profiles[0].geometry={op:"profile",id:"room-profile"},"CYCLE");
 reject(pilot,x=>x.floors[0].elements[2].repeat.keys=["west","west"],"DUPLICATE_ID");
 reject(pilot,x=>x.connections=[],"MAP_VALIDATION");
 reject(pilot,x=>x.floors[0].elements[4].height=4000,"MAP_VALIDATION");
 reject(ops,x=>x.profiles[2].geometry={op:"difference",left:{op:"profile",id:"outer"},right:{op:"profile",id:"outer"}},"BOOLEAN_COMPONENTS");
});

test("typed parameters, local profile transform and placement keys",()=>{
 const a=compileConstruction(copy(pilot));assert.equal(e(a,"col-upper--east").geometry.radius,200);assert.equal(e(a,"col-upper--east").material,"metal");
 reject(pilot,x=>x.floors[0].elements[2].values={radiusMm:600},"INTEGER");
 reject(pilot,x=>x.floors[0].elements[2].values={unknown:12},"UNKNOWN_FIELD");
 reject(pilot,x=>x.floors[0].elements[2].overrides={geometry:{kind:"circle",center:{x:0,y:0},radius:200}},"PARAMETER_OVERRIDE");
 reject(pilot,x=>x.templates[0].parameters[0].default=300,"PARAMETER_DEFAULT");
 reject(pilot,x=>x.floors[0].frames=null,"COLLECTION_LIMIT");
 const r=copy(pilot);r.floors[0].elements[2].repeat={kind:"placements",instances:[{key:"east",origin:{x:3000,y:0,z:0}},{key:"west",origin:{x:0,y:0,z:0}}]};
 const m=compileConstruction(r);assert.deepEqual(e(m,"col--east").geometry.center,{x:4500,y:1500});assert.deepEqual(e(m,"col--west").geometry.center,{x:1500,y:1500});
});

test("multilevel recipe and explicit XYZ constraints",()=>{
 const m=compileConstruction(copy(vertical));
 assert.deepEqual(m.floors.map(f=>f.elevation),[0,3000]);
 assert.equal(e(m,"upper-aperture").z,3000);assert.equal(e(m,"lift").height,3000);
 assert.deepEqual(m.connections[0].from.point,{x:3000,y:3000});assert.deepEqual(m.connections[0].to.point,{x:3000,y:3000});
 reject(vertical,x=>x.floors[0].constraints[0].b="lower-room","EXTRUSION_OVERLAP");
 reject(vertical,x=>x.floors[0].constraints[1].minMm=4001,"CLEARANCE");
 reject(vertical,x=>x.floors[0].constraints[0].b="unknown","CONSTRAINT_REFERENCE");
});
test("read-only revision diff respects stable IDs and order",()=>{
 const before=compileConstruction(copy(pilot)),r=copy(pilot);r.floors[0].elements[3].values.radiusMm=300;
 const after=compileConstruction(r),delta=diffConstructionMaps(before,after);
 assert.equal(delta.changed,true);assert.deepEqual(delta.elements.added,[]);assert.deepEqual(delta.elements.removed,[]);
 assert.deepEqual(delta.elements.changed.map(x=>x.id),["col-upper--east","col-upper--west"]);assert.ok(delta.elements.changed.every(x=>x.fields.includes("geometry")));
 assert.equal(diffConstructionMaps(before,before).changed,false);
 assert.throws(()=>diffConstructionMaps(before,compileConstruction(copy(vertical))),/identities/);
});

test("authored local edge and oriented anchors survive a region transform",async()=>{
 const recipe=await fixture("oriented"),map=compileConstruction(copy(recipe));
 assert.deepEqual(e(map,"front").geometry.start,{x:8000,y:1000});
 assert.deepEqual(e(map,"front").geometry.segments[0].to,{x:8000,y:7000});
 assert.deepEqual(e(map,"partial").geometry.segments[0].to,{x:6000,y:7000});
 assert.deepEqual(e(map,"edge-column").geometry.center,{x:7000,y:4000});
 assert.deepEqual(e(map,"local-column").geometry.center,{x:6000,y:3000});
 assert.deepEqual(e(map,"window").host,{wallId:"front",start:2500,end:3500});
 const changed=copy(recipe);changed.floors[0].frames[0].origin={x:1000,y:1000,z:0};changed.floors[0].frames[0].rotateMilliDeg=0;
 const after=compileConstruction(changed);assert.deepEqual(e(after,"front").geometry.start,{x:1000,y:1000});assert.deepEqual(e(after,"front").geometry.segments[0].to,{x:7000,y:1000});assert.deepEqual(e(after,"window").host,e(map,"window").host);
 reject(recipe,x=>x.floors[0].perimeters[0].edges[1].segment.end={x:5000,y:2000},"BOUNDARY_SEGMENT");
 reject(recipe,x=>x.floors[0].elements[3].host.placement.widthMm=7000,"HOST_INTERVAL");
 reject(recipe,x=>x.floors[0].frames[1].anchor.edge.atMm=7000,"ANCHOR_DISTANCE");
 reject(recipe,x=>x.floors[0].frames[1].anchor.at="center","ANCHOR");
});

test("version-pinned reusable assemblies with named children and explicit omissions",async()=>{
 const recipe=await fixture("assembly"),map=compileConstruction(copy(recipe));
 assert.equal(map.floors[0].elements.length,6);
 assert.deepEqual(e(map,"pair--north--left").geometry.center,{x:2000,y:2000});
 assert.deepEqual(e(map,"pair--south--right").geometry.center,{x:4000,y:6000});
 assert.equal(e(map,"pair--south--right").geometry.radius,350);
 assert.equal(e(map,"pair--south--right").material,"metal");
 assert.deepEqual(e(map,"single--right").geometry.center,{x:9000,y:5000});
 assert.equal(e(map,"single--left"),undefined);
 reject(recipe,x=>x.floors[0].assemblies[0].version=2,"ASSEMBLY_VERSION");
 reject(recipe,x=>x.floors[0].assemblies[0].omit=["missing"],"ASSEMBLY_CHILD");
 reject(recipe,x=>x.floors[0].assemblies[0].omit=["right"],"ASSEMBLY_CHILD");
 reject(recipe,x=>x.floors[0].assemblies[0].children.right.values.radiusMm=600,"INTEGER");
 reject(recipe,x=>x.floors[0].assemblies[1].omit=["left","right"],"ASSEMBLY_EMPTY");
 reject(recipe,x=>x.assemblies[0].children[0].version=2,"TEMPLATE_VERSION");
});

test("inspect provides complete stable provenance; canonical errors point back to authored source",async()=>{
 const recipe=await fixture("assembly"),{map,report}=compileConstructionDetailed(copy(recipe));
 assert.equal(report.counts.elements,6);assert.equal(report.sourceMap.length,8);
 assert.equal(report.sourceMap.find(x=>x.id==="pair--south--right").sourcePath,"construction/floor/ground/assemblies/0/children/right");
 const r=copy(recipe);r.floors[0].assemblies[0].origin={x:-4000,y:1000,z:0};
 assert.throws(()=>compileConstructionDetailed(r),error=>error.diagnostic?.code==="MAP_VALIDATION"&&error.diagnostic?.canonicalPath?.includes("/element/")&&error.diagnostic?.path?.includes("/assemblies/0/children/"));
 assert.equal(map.id,recipe.id);
});

test("local perimeter direction and relative window offsets after reflection",async()=>{
 const recipe=await fixture("oriented");
 recipe.floors[0].frames[0].origin={x:8000,y:7000,z:0};
 recipe.floors[0].frames[0].mirrorX=true;
 const m=compileConstruction(copy(recipe));
 assert.deepEqual(e(m,"front").geometry.start,{x:8000,y:7000});
 assert.deepEqual(e(m,"front").geometry.segments[0].to,{x:8000,y:1000});
 const placement=recipe.floors[0].elements[3].host.placement;
 placement.from="end";placement.offsetMm=500;
 assert.deepEqual(e(compileConstruction(copy(recipe)),"window").host,{wallId:"front",start:4500,end:5500});
 placement.from="start";
 assert.deepEqual(e(compileConstruction(copy(recipe)),"window").host,{wallId:"front",start:500,end:1500});
});
test("duplicate assembly IDs and semantic revision order",async()=>{
 const a=await fixture("assembly");
 reject(a,x=>x.floors[0].assemblies[1].id="pair","DUPLICATE_ID");
 const m=compileConstruction(copy(pilot)),r=copy(m),b=r.floors[0].bounds;
 r.floors[0].bounds={height:b.height,width:b.width,y:b.y,x:b.x};
 assert.equal(diffConstructionMaps(m,r).changed,false);
 r.floors[0].elements.reverse();
 assert.equal(diffConstructionMaps(m,r).changed,true);
});

test("shared dimensions and forward cross-floor frame references",async()=>{
 const recipe=await fixture("parametric"),before=JSON.stringify(recipe),m=compileConstruction(recipe);
 assert.equal(JSON.stringify(recipe),before);
 assert.deepEqual(m.floors.map(f=>[f.id,f.elevation,f.height]),[["upper",3600,3600],["lower",0,3600]]);
 assert.deepEqual(m.connections[0].from.point,{x:3200,y:3000});
 assert.deepEqual(m.connections[0].to.point,{x:3200,y:3000});
 assert.equal(e(m,"lift").height,3600);assert.equal(e(m,"upper-aperture").z,3600);
 reject(recipe,x=>x.dimensions[0].value=6000,"INTEGER");
 reject(recipe,x=>x.dimensions[0].bindings[0].offset=1,"DIMENSION_DEFAULT");
 reject(recipe,x=>x.dimensions[0].bindings.push({...x.dimensions[0].bindings[0]}),"DIMENSION_CONFLICT");
 reject(recipe,x=>x.floors[1].frames[0].anchor={floorId:"upper",frameId:"lift-top"},"CYCLE");
 reject(recipe,x=>x.floors[0].frames[0].anchor.floorId="missing","FLOOR_ANCHOR");
});
test("duplicate authored identities rejected even when repeat keys differ",()=>{
 reject(pilot,x=>{const a=copy(x.floors[0].elements[2]);a.repeat.keys=["other"];x.floors[0].elements.push(a);},"DUPLICATE_ID");
});

test("path guides reuse canonical curve tessellation and explicit station direction",async()=>{
 const recipe=await fixture("path-guides"),m=compileConstruction(recipe);
 assert.deepEqual(e(m,"walk-columns--first").geometry.center,{x:2000,y:1000});
 assert.deepEqual(e(m,"walk-columns--corner").geometry.center,{x:4500,y:1000});
 assert.deepEqual(e(m,"walk-columns--last").geometry.center,{x:5000,y:4000});
 assert.deepEqual(e(m,"curve-column").geometry.center,{x:12000,y:4000});
 reject(recipe,x=>x.floors[0].elements[1].repeat.stations[0].distanceMm=8001,"PATH_DISTANCE");
 reject(recipe,x=>x.floors[0].elements[1].repeat.guide.ring=1,"PATH_RING");
 const r=copy(recipe);r.floors[0].elements[1].repeat.guide.reverse=true;
 const reversed=compileConstruction(r);assert.deepEqual(e(reversed,"walk-columns--first").geometry.center,{x:5000,y:4000});
});

test("disconnected result must be explicitly selected by an interior point",async()=>{
 const recipe=await fixture("components"),m=compileConstruction(recipe);
 const area=g=>filledArea2(compileGeometry(g,"test",newBudget()))/2;
 assert.deepEqual(m.floors[0].regions.map(r=>area(r.geometry)),[9_000_000,9_000_000]);
 reject(recipe,x=>delete x.floors[0].regions[0].geometry.componentAt,"BOOLEAN_COMPONENTS");
 reject(recipe,x=>x.floors[0].regions[0].geometry.componentAt={x:3000,y:1500},"BOOLEAN_SELECTOR");
 reject(recipe,x=>x.floors[0].regions[0].geometry.componentAt={x:4000,y:1500},"BOOLEAN_SELECTOR");
});
test("opening connection anchor is stable under path reversal",()=>{
 const a=copy(pilot);a.floors[0].elements[4].host.end=3401;
 const before=compileConstruction(copy(a));a.floors[0].elements[4].reverse=true;
 const after=compileConstruction(a);assert.deepEqual(before.connections,after.connections);
});

test("canonical maps convert to explicit recipes with exact stable geometry, IDs and order",async()=>{
 const {decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");
 for(const name of ["pilot","operators","vertical","oriented","assembly","parametric","path-guides","components"]){
  const map=compileConstruction(await fixture(name)),before=JSON.stringify(map),{recipe,comparison}=decompileConstructionMap(map);
  assert.equal(comparison.changed,false);assert.equal(JSON.stringify(map),before);
  assert.equal(diffConstructionMaps(map,compileConstruction(recipe)).changed,false);
 }
 const map=compileConstruction(copy(pilot)),legacy=copy(map);legacy.schemaVersion=1;for(const f of legacy.floors)for(const e of f.elements)delete e.variant;
 const result=decompileConstructionMap(legacy);assert.equal(result.sourceMapSchemaVersion,1);assert.equal(result.outputMapSchemaVersion,2);assert.equal(result.comparison.changed,false);
});
test("explicit element ordering preserves early hosted openings",async()=>{
 const {decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");
 const map=compileConstruction(copy(pilot)),r=copy(map),f=r.floors[0],door=f.elements.splice(f.elements.findIndex(e=>e.id==="door-a-b"),1)[0];f.elements.unshift(door);
 const result=decompileConstructionMap(r);assert.equal(result.map.floors[0].elements[0].id,"door-a-b");assert.equal(result.comparison.changed,false);
 reject(result.recipe,x=>x.floors[0].elementOrder.pop(),"ELEMENT_ORDER");
});

test("intentional hinged swing is preserved in compilation, public disclosure and roundtrip",async()=>{
 const recipe=await fixture("door-swing"),map=compileConstruction(recipe),door=e(map,"door-a-b");
 assert.deepEqual(door.swing,{hinge:"both",side:"positive",angleDeg:60,splitPermille:350});
 assert.deepEqual(compileFloor(map,"ground").elements.find(x=>x.id===door.id).swing,door.swing);
 const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"swing-test"};
 let state=initialMapState(scope,map);state=reduceMapState(state,map,{kind:"reveal",floorId:"ground",regionId:"a"});state=reduceMapState(state,map,{kind:"blackout",value:false});
 assert.ok(!projectMap(map,state).shapes.some(x=>x.swing));
 state=reduceMapState(state,map,{kind:"reveal",floorId:"ground",regionId:"b"});
 state=reduceMapState(state,map,{kind:"set-door",doorId:door.id,open:true});
 const visible=projectMap(map,state).shapes.find(x=>x.kind==="door");assert.deepEqual(visible.swing,door.swing);assert.equal(visible.doorOpen,true);
 const {decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");
 assert.equal(decompileConstructionMap(map).comparison.changed,false);
 reject(recipe,x=>x.floors[0].elements.find(e=>e.kind==="door").swing.angleDeg=181,"MAP_VALIDATION");
 reject(recipe,x=>x.floors[0].elements.find(e=>e.kind==="door").swing.hinge="start","MAP_VALIDATION");
 reject(recipe,x=>x.floors[0].elements.find(e=>e.kind==="door").variant="sliding","MAP_VALIDATION");
 const {doorLeaves}=await import("../src/domain/map/door-swing.ts");
 assert.deepEqual(doorLeaves(0,1000,door.swing),[{pivot:0,direction:1,length:350,angle:60},{pivot:1000,direction:-1,length:650,angle:-60}]);
});

test("curved shared-wall opening follows exact host chain, cuts only when disclosed, and roundtrips",async()=>{
 const recipe=await fixture("curved-host"),map=compileConstruction(recipe),door=e(map,"arc-door");
 assert.equal(door.geometry.segments.length,6);
 const {measureHostPath,openingConnectionPoint}=await import("../src/domain/map/host-path.ts");
 const host=compileGeometry(e(map,"arc-wall").geometry,"host",newBudget()),measure=measureHostPath(host,"test",newBudget()),span=measure.slice(measure.at(door.host.start),measure.at(door.host.end));
 assert.deepEqual(span,host.outer.slice(6,13));
 assert.deepEqual(map.connections[0].from.point,openingConnectionPoint(span));assert.deepEqual(map.connections[0].from.point,map.connections[0].to.point);
 const hidden=compileFloor(map,"ground",new Set([JSON.stringify(["ground","a"])])),shown=compileFloor(map,"ground");
 assert.deepEqual(hidden.elements.find(x=>x.id==="arc-wall").shape.outer,host.outer);assert.ok(!hidden.elements.some(x=>x.id==="arc-door"));
 assert.deepEqual(shown.elements.find(x=>x.id==="arc-wall:0").shape.outer,host.outer.slice(0,7));
 assert.deepEqual(shown.elements.find(x=>x.id==="arc-wall:1").shape.outer,host.outer.slice(12));
 const {decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");
 assert.equal(decompileConstructionMap(map).comparison.changed,false);
 const r=copy(recipe);r.floors[0].elements[1].reverse=true;assert.deepEqual(compileConstruction(r).connections,map.connections);
 const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"curved-test"};let state=initialMapState(scope,map);
 state=reduceMapState(state,map,{kind:"reveal",floorId:"ground",regionId:"a"});state=reduceMapState(state,map,{kind:"blackout",value:false});
 assert.ok(!projectMap(map,state).shapes.some(x=>x.kind==="door"));state=reduceMapState(state,map,{kind:"reveal",floorId:"ground",regionId:"b"});
 assert.deepEqual(projectMap(map,state).shapes.find(x=>x.kind==="door").shape.outer,span);
 reject(recipe,x=>x.floors[0].elements[1].host.start=1,"MAP_VALIDATION");
});

test("construction rejects duplicate curved host geometry rather than creating a second shared wall",async()=>{
 const recipe=await fixture("curved-host");
 const wall=recipe.floors[0].elements.find(e=>e.kind==="wall");
 const reversed=copy(wall);reversed.id="duplicate-curve";reversed.geometry={...wall.geometry,start:wall.geometry.end,end:wall.geometry.start,clockwise:!wall.geometry.clockwise};
 recipe.floors[0].elements.push(reversed);
 reject(recipe,()=>{},"WALL_OVERLAP");
});

test("eight authored floor finishes compile, preserve topology, and disclose only the selected surface",async()=>{
 const recipe=await fixture("floor-surfaces"),map=compileConstruction(recipe),floor=map.floors[0];
 assert.equal(floor.elements.length,8);assert.equal(new Set(floor.elements.map(e=>e.surface.pattern)).size,8);
 assert.deepEqual(map.connections,[]);assert.deepEqual(compileFloor(map,"ground").elements.map(e=>e.surface),floor.elements.map(e=>e.surface));
 const {decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");
 assert.equal(decompileConstructionMap(map).comparison.changed,false);
 const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"floor-finish-test"};let state=initialMapState(scope,map);
 state=reduceMapState(state,map,{kind:"reveal",floorId:"ground",regionId:"brick"});state=reduceMapState(state,map,{kind:"blackout",value:false});
 const publicMap=projectMap(map,state);assert.equal(publicMap.schemaVersion,2);assert.equal(publicMap.shapes.length,1);assert.deepEqual(publicMap.shapes[0].surface,floor.elements[1].surface);
 assert.ok(!JSON.stringify(publicMap).includes("parquet"));
 reject(recipe,x=>x.floors[0].elements[0].surface.moduleMm=99,"MAP_VALIDATION");
 reject(recipe,x=>x.floors[0].elements[0].surface.angleDeg=360,"MAP_VALIDATION");
 reject(recipe,x=>x.floors[0].elements[0].surface.intensityPermille=501,"MAP_VALIDATION");
 reject(recipe,x=>x.floors[0].elements[0].surface.pattern="url(evil)","MAP_VALIDATION");
 const invalid=copy(map);invalid.schemaVersion=1;assert.throws(()=>validateMap(invalid),/floor finish require map schema 2/);
});

test("straight stair flight compiles through local frames, binds vertical endpoints and roundtrips",async()=>{
 const recipe=await fixture("straight-stair"),map=compileConstruction(recipe),stair=e(map,"lift");
 assert.deepEqual(stair.stair,{start:{x:3000,y:1500},end:{x:3000,y:4500},widthMm:1200,steps:12});
 assert.equal(stair.z,0);assert.equal(stair.height,3000);assert.deepEqual(map.connections[0].from.point,stair.stair.start);assert.deepEqual(map.connections[0].to.point,stair.stair.end);
 const {flightGeometry}=await import("../src/domain/map/stair-flight.ts");assert.equal(flightGeometry(stair.stair).length,3000);
 const {decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");assert.equal(decompileConstructionMap(map).comparison.changed,false);
 const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"stair-test"};let state=initialMapState(scope,map);
 state=reduceMapState(state,map,{kind:"reveal",floorId:"lower",regionId:"lower-hall"});state=reduceMapState(state,map,{kind:"blackout",value:false});
 assert.ok(!projectMap(map,state).shapes.some(x=>x.stair));state=reduceMapState(state,map,{kind:"reveal",floorId:"upper",regionId:"upper-hall"});
 assert.deepEqual(projectMap(map,state).shapes.find(x=>x.kind==="stairs").stair,stair.stair);
 reject(recipe,x=>x.floors[0].elements.find(e=>e.id==="lift").stair.widthMm=1500,"MAP_VALIDATION");
 reject(recipe,x=>x.floors[0].elements.find(e=>e.id==="lift").stair.steps=257,"MAP_VALIDATION");
 reject(recipe,x=>x.connections[0].from.point.y=-1400,"MAP_VALIDATION");
 const rotated=copy(recipe);rotated.floors[0].frames[0].rotateMilliDeg=90000;rotated.floors[1].frames[0].rotateMilliDeg=90000;
 const rotatedMap=compileConstruction(rotated);assert.deepEqual(e(rotatedMap,"lift").stair.start,{x:4500,y:3000});assert.deepEqual(e(rotatedMap,"lift").stair.end,{x:1500,y:3000});
});

test("L and U stairs preserve explicit landings, ordered rise and stable topology",async()=>{
 for(const name of ["l-stair","u-stair"]){
  const recipe=await fixture(name),map=compileConstruction(recipe),stair=e(map,"lift"),route=stair.stairRoute;
  assert.equal(route.flights.length,2);assert.equal(route.landings.length,1);assert.equal(route.flights.reduce((n,f)=>n+f.riseMm,0),stair.height);
  assert.deepEqual(map.connections[0].from.point,route.flights[0].start);assert.deepEqual(map.connections[0].to.point,route.flights[1].end);
  const {decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");
  assert.equal(decompileConstructionMap(map).comparison.changed,false);
  const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"composite-stair-test"};let state=initialMapState(scope,map);
  state=reduceMapState(state,map,{kind:"reveal",floorId:"lower",regionId:"lower-hall"});state=reduceMapState(state,map,{kind:"blackout",value:false});
  assert.ok(!projectMap(map,state).shapes.some(x=>x.stairRoute));state=reduceMapState(state,map,{kind:"reveal",floorId:"upper",regionId:"upper-hall"});
  assert.deepEqual(projectMap(map,state).shapes.find(x=>x.kind==="stairs").stairRoute,route);
  reject(recipe,x=>x.floors[0].elements.find(e=>e.id==="lift").stairRoute.flights[0].riseMm=1499,"MAP_VALIDATION");
  reject(recipe,x=>x.floors[0].elements.find(e=>e.id==="lift").stairRoute.flights[0].widthMm=1300,"MAP_VALIDATION");
  reject(recipe,x=>x.floors[0].elements.find(e=>e.id==="lift").stairRoute.landings[0].outer[0].x+=100,"MAP_VALIDATION");
  reject(recipe,x=>x.connections[0].to.point.y-=100,"MAP_VALIDATION");
 }
});

test("raised platform permits vertically separate solids but rejects actual volume intersection",async()=>{
 const recipe=await fixture("raised-platform"),map=compileConstruction(recipe),floor=compileFloor(map,"ground");
 assert.deepEqual(floor.elements.find(x=>x.id==="deck").volume,{z:1800,height:200});
 assert.deepEqual(floor.elements.find(x=>x.id==="above-crate").volume,{z:2000,height:800});
 const {decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");
 assert.equal(decompileConstructionMap(map).comparison.changed,false);
 const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"raised-platform-test"};let state=initialMapState(scope,map);
 state=reduceMapState(state,map,{kind:"reveal",floorId:"ground",regionId:"hall"});state=reduceMapState(state,map,{kind:"blackout",value:false});
 const pub=projectMap(map,state);assert.equal(pub.schemaVersion,2);assert.equal(pub.shapes.filter(x=>x.kind==="platform").length,1);assert.deepEqual(pub.shapes.find(x=>x.kind==="platform").volume,{z:1800,height:200});
 assert.ok(!JSON.stringify(pub).includes("private-deck"));
 reject(recipe,x=>{x.floors[0].constraints=[];x.floors[0].elements.find(e=>e.id==="above-crate").z=1999},"MAP_VALIDATION");
 reject(recipe,x=>{x.floors[0].constraints=[];x.floors[0].elements.find(e=>e.id==="under-crate").height=1801},"MAP_VALIDATION");
 const legacy=copy(map);legacy.schemaVersion=1;assert.throws(()=>validateMap(legacy),/schema 2|positive-area overlap/);
});

test("physical sections survive authoring, host cuts and disclosure without changing plan geometry",async()=>{
 const recipe=await fixture("architectural-sections"),map=compileConstruction(recipe),door=e(map,"door-a-b"),compiled=compileFloor(map,"ground");
 assert.equal(e(map,"shared-wall").thicknessMm,450);assert.equal(e(map,"north-a").thicknessMm,250);
 assert.deepEqual(compiled.elements.find(e=>e.id===door.id).section,{z:door.z,height:door.height,thicknessMm:450});
 assert.ok(compiled.elements.filter(e=>e.id.startsWith("shared-wall:")).every(e=>e.section.thicknessMm===450));
 assert.equal(compiled.elements.filter(e=>e.kind==="barrier").length,3);
 const {decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");
 assert.equal(decompileConstructionMap(map).comparison.changed,false);
 const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"physical-section-test"};let state=initialMapState(scope,map);
 state=reduceMapState(state,map,{kind:"reveal",floorId:"ground",regionId:"a"});state=reduceMapState(state,map,{kind:"blackout",value:false});
 assert.ok(!projectMap(map,state).shapes.some(x=>x.kind==="door"));assert.equal(projectMap(map,state).shapes.filter(x=>x.kind==="barrier").length,3);
 state=reduceMapState(state,map,{kind:"reveal",floorId:"ground",regionId:"b"});
 assert.equal(projectMap(map,state).shapes.find(x=>x.kind==="door").section.thicknessMm,450);
 reject(recipe,x=>delete x.floors[0].elements.find(e=>e.kind==="barrier").thicknessMm,"MAP_VALIDATION");
 reject(recipe,x=>x.floors[0].elements.find(e=>e.kind==="barrier").thicknessMm=19,"MAP_VALIDATION");
 reject(recipe,x=>x.floors[0].elements.find(e=>e.kind==="door").thicknessMm=300,"MAP_VALIDATION");
 const changed=copy(recipe);changed.floors[0].perimeters.flatMap(p=>p.edges).find(e=>e.id==="shared-wall").thicknessMm=900;
 assert.deepEqual(compileFloor(compileConstruction(changed),"ground").elements.map(e=>e.shape),compiled.elements.map(e=>e.shape));
});

test("secret door lock and discovery are independent, persisted and filtered before wall cuts",async()=>{
 const recipe=await fixture("secret-door"),map=compileConstruction(recipe),door=e(map,"door-a-b");
 const {doorIsLocked,doorIsDiscovered}=await import("../src/domain/map/door-policy.ts");
 const {validateMapState}=await import("../src/domain/map/state.ts");
 const {decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");
 assert.equal(decompileConstructionMap(map).comparison.changed,false);
 const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"secret-door-test"};let state=initialMapState(scope,map);
 const act=a=>{state=reduceMapState(state,map,a);};const snapshot=()=>projectMap(map,state);
 assert.equal(doorIsLocked(door,state),true);assert.equal(doorIsDiscovered(door,state),false);
 assert.throws(()=>act({kind:"set-door",doorId:door.id,open:true}),/Unlock door/);
 act({kind:"reveal",floorId:"ground",regionId:"a"});act({kind:"reveal",floorId:"ground",regionId:"b"});act({kind:"blackout",value:false});
 const hidden=snapshot();assert.ok(!hidden.shapes.some(x=>x.kind==="door"));assert.ok(compileFloor(map,"ground",new Set(state.revealed)).elements.some(x=>x.id==="shared-wall"));
 act({kind:"set-door-lock",doorId:door.id,locked:false});act({kind:"set-door",doorId:door.id,open:true});
 assert.deepEqual(snapshot().shapes,hidden.shapes);assert.throws(()=>act({kind:"set-door-lock",doorId:door.id,locked:true}),/Close door/);
 act({kind:"set-door-discovery",doorId:door.id,discovered:true});
 const shown=snapshot();assert.equal(shown.shapes.find(x=>x.kind==="door").doorOpen,true);
 assert.ok(!JSON.stringify(shown).includes("doorPolicy"));assert.ok(!JSON.stringify(shown).includes("door-a-b"));assert.ok(!JSON.stringify(shown).includes("lockOverrides"));
 state=validateMapState(JSON.parse(JSON.stringify(state)),scope,map);assert.equal(doorIsLocked(door,state),false);assert.equal(doorIsDiscovered(door,state),true);
 act({kind:"set-door-discovery",doorId:door.id,discovered:false});assert.deepEqual(snapshot().shapes,hidden.shapes);
 act({kind:"set-door-discovery",doorId:door.id,discovered:true});act({kind:"hide",floorId:"ground",regionId:"b"});assert.ok(!snapshot().shapes.some(x=>x.kind==="door"));
 act({kind:"reset"});assert.equal(state.discoveredDoors,undefined);assert.equal(doorIsLocked(door,state),false);assert.deepEqual(state.openDoors,[door.id]);
 act({kind:"set-door",doorId:door.id,open:false});act({kind:"set-door-lock",doorId:door.id,locked:true});assert.equal(state.lockOverrides,undefined);
 reject(recipe,x=>x.floors[0].elements.find(e=>e.kind==="door").variant="archway","MAP_VALIDATION");
 reject(recipe,x=>x.floors[0].elements.find(e=>e.kind==="door").doorPolicy.initiallyLocked="true","MAP_VALIDATION");
});

test("retractable and drawbridge motion preserves authored topology and filters public state",async()=>{
 const recipe=await fixture("mobile-bridges"),map=compileConstruction(recipe),{bridgePlanFraction,connectionAvailable}=await import("../src/domain/map/bridge-motion.ts"),{validateMapState}=await import("../src/domain/map/state.ts");
 const {decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");
 assert.equal(decompileConstructionMap(map).comparison.changed,false);
 const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"bridge-test"};let state=initialMapState(scope,map);
 const act=a=>{state=reduceMapState(state,map,a);};assert.equal(connectionAvailable(map,state,map.connections[0]),true);
 act({kind:"set-bridge",bridgeId:"retract-deck",stowed:true});act({kind:"set-bridge",bridgeId:"draw-deck",stowed:true});
 assert.equal(connectionAvailable(map,state,map.connections[0]),false);assert.equal(connectionAvailable(map,state,map.connections[1]),false);
 assert.equal(bridgePlanFraction(e(map,"retract-deck").bridgeMotion,true),.25);assert.ok(Math.abs(bridgePlanFraction(e(map,"draw-deck").bridgeMotion,true)-Math.cos(75*Math.PI/180))<1e-10);
 act({kind:"reveal",floorId:"ground",regionId:"west"});act({kind:"blackout",value:false});assert.ok(!projectMap(map,state).shapes.some(x=>x.bridgeMotion));
 act({kind:"reveal",floorId:"ground",regionId:"east-north"});let shapes=projectMap(map,state).shapes.filter(x=>x.bridgeMotion);
 assert.equal(shapes.length,1);assert.equal(shapes[0].bridgeStowed,true);assert.equal(shapes[0].bridgeMotion.kind,"retract");
 assert.ok(!JSON.stringify(shapes).includes("retract-deck"));
 state=validateMapState(JSON.parse(JSON.stringify(state)),scope,map);act({kind:"set-bridge",bridgeId:"retract-deck",stowed:false});
 assert.equal(connectionAvailable(map,state,map.connections[0]),true);assert.equal(projectMap(map,state).shapes.find(x=>x.bridgeMotion).bridgeStowed,undefined);
 act({kind:"reset"});assert.deepEqual(state.stowedBridges,["draw-deck"]);assert.equal(connectionAvailable(map,state,map.connections[1]),false);
 assert.throws(()=>act({kind:"set-bridge",bridgeId:"missing",stowed:true}));
 reject(recipe,x=>x.floors[0].elements[0].bridgeMotion.widthMm=1300,"MAP_VALIDATION");
 reject(recipe,x=>x.floors[0].elements[0].bridgeMotion.stowedPermille=501,"MAP_VALIDATION");
 reject(recipe,x=>x.connections[0].from.point.x+=100,"MAP_VALIDATION");
 reject(recipe,x=>x.floors[0].elements[1].bridgeMotion.raisedAngleDeg=91,"MAP_VALIDATION");
});

test("mechanisms are explicit, private by default, and survive construction",async()=>{const recipe=await fixture("mechanisms"),map=compileConstruction(recipe);assert.deepEqual(validateMap(copy(map)),map);const privateFloor=compileFloor(map,"ground"),publicFloor=compileFloor(map,"ground",new Set([JSON.stringify(["ground","west"])]));assert.equal(privateFloor.elements.filter(e=>e.kind==="mechanism").length,8);assert.equal(publicFloor.elements.filter(e=>e.kind==="mechanism").length,7);assert.ok(!publicFloor.elements.some(e=>e.variant==="trap"));assert.equal(compileFloor(map,"ground",new Set()).elements.filter(e=>e.kind==="mechanism").length,0);const malformed=copy(map);delete malformed.floors[0].elements.find(e=>e.kind==="mechanism").variant;assert.throws(()=>validateMap(malformed));});


test("moving lift uses one durable stop and filters both landing projections",async()=>{
 const recipe=await fixture("moving-lift"),map=compileConstruction(recipe),{liftPosition,liftLandingKind}=await import("../src/domain/map/lift-motion.ts"),{connectionAvailable}=await import("../src/domain/map/bridge-motion.ts"),{validateMapState}=await import("../src/domain/map/state.ts"),{decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");
 assert.equal(decompileConstructionMap(map).comparison.changed,false);
 const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"lift-test"};let state=initialMapState(scope,map);const act=a=>{state=reduceMapState(state,map,a);};
 const lower=compileFloor(map,"lower").elements.find(e=>e.id==="lift"),upper=compileFloor(map,"upper").elements.find(e=>e.id==="lift");assert.equal(lower.liftStop,"lower");assert.equal(upper.liftStop,"upper");assert.equal(liftLandingKind(lower,state),"lift");assert.equal(liftLandingKind(upper,state),"shaft");assert.equal(liftPosition(map,"lift",state).elevation,0);
 const connection=map.connections[0];assert.equal(connectionAvailable(map,state,connection,"lower"),true);assert.equal(connectionAvailable(map,state,connection,"upper"),false);
 act({kind:"reveal",floorId:"lower",regionId:"lower-hall"});act({kind:"blackout",value:false});assert.ok(!projectMap(map,state).shapes.some(x=>x.kind==="lift"||x.kind==="shaft"));
 act({kind:"reveal",floorId:"upper",regionId:"upper-hall"});assert.ok(projectMap(map,state).shapes.some(x=>x.kind==="lift"));act({kind:"set-lift",liftId:"lift",stop:"upper"});assert.equal(liftPosition(map,"lift",state).elevation,3000);assert.equal(connectionAvailable(map,state,connection,"lower"),false);assert.equal(connectionAvailable(map,state,connection,"upper"),true);assert.ok(projectMap(map,state).shapes.some(x=>x.kind==="shaft"));assert.ok(!projectMap(map,state).shapes.some(x=>x.kind==="lift"));
 act({kind:"send",floorId:"upper",camera:null});assert.ok(projectMap(map,state).shapes.some(x=>x.kind==="lift"));assert.ok(!JSON.stringify(projectMap(map,state)).includes("liftInitial"));assert.ok(!JSON.stringify(projectMap(map,state)).includes("lower-hall"));
 state=validateMapState(JSON.parse(JSON.stringify(state)),scope,map);assert.equal(liftPosition(map,"lift",state).stop,"upper");act({kind:"hide",floorId:"lower",regionId:"lower-hall"});assert.ok(!projectMap(map,state).shapes.some(x=>x.kind==="lift"||x.kind==="shaft"));act({kind:"reset"});assert.equal(liftPosition(map,"lift",state).stop,"upper");act({kind:"set-lift",liftId:"lift",stop:"lower"});assert.equal(state.liftOverrides,undefined);assert.throws(()=>act({kind:"set-lift",liftId:"unknown",stop:"upper"}));assert.throws(()=>act({kind:"set-lift",liftId:"lift",stop:"middle"}));
 const invalid=copy(map);invalid.floors[1].elements.find(e=>e.id==="upper-aperture").geometry.bounds.width=1500;assert.throws(()=>validateMap(invalid),/complete cabin footprint/);
 const legacy=await fixture("vertical"),legacyMap=compileConstruction(legacy);assert.throws(()=>reduceMapState(initialMapState({...scope,mapId:legacyMap.id},legacyMap),legacyMap,{kind:"set-lift",liftId:"lift",stop:"upper"}));
 const high=copy(recipe);high.floors[0].elements.find(e=>e.id==="lift").liftInitial="upper";const highMap=compileConstruction(high);assert.equal(liftPosition(highMap,"lift",initialMapState(scope,highMap)).stop,"upper");
});


test("moving barriers reuse authored door topology, lock, discovery and persisted open state",async()=>{
 const recipe=await fixture("moving-barriers"),map=compileConstruction(recipe),{connectionAvailable}=await import("../src/domain/map/bridge-motion.ts"),{validateMapState}=await import("../src/domain/map/state.ts"),{decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");assert.equal(decompileConstructionMap(map).comparison.changed,false);
 const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"barrier-test"};let state=initialMapState(scope,map);const act=a=>{state=reduceMapState(state,map,a);};const gate=map.connections.find(c=>c.elementId==="portcullis"),wall=map.connections.find(c=>c.elementId==="door-a-b");
 act({kind:"reveal",floorId:"ground",regionId:"a"});act({kind:"blackout",value:false});assert.ok(!projectMap(map,state).shapes.some(x=>x.variant==="portcullis"||x.variant==="sliding-wall"));
 act({kind:"reveal",floorId:"ground",regionId:"b"});assert.ok(projectMap(map,state).shapes.some(x=>x.variant==="portcullis"));assert.ok(!projectMap(map,state).shapes.some(x=>x.variant==="sliding-wall"));
 assert.equal(connectionAvailable(map,state,gate),false);act({kind:"set-door",doorId:"portcullis",open:true});assert.equal(connectionAvailable(map,state,gate),true);assert.equal(projectMap(map,state).shapes.find(x=>x.variant==="portcullis").doorOpen,true);
 assert.throws(()=>act({kind:"set-door",doorId:"door-a-b",open:true}));act({kind:"set-door-lock",doorId:"door-a-b",locked:false});act({kind:"set-door",doorId:"door-a-b",open:true});assert.equal(connectionAvailable(map,state,wall),true);assert.ok(!projectMap(map,state).shapes.some(x=>x.variant==="sliding-wall"));act({kind:"set-door-discovery",doorId:"door-a-b",discovered:true});assert.equal(projectMap(map,state).shapes.find(x=>x.variant==="sliding-wall").doorOpen,true);
 state=validateMapState(JSON.parse(JSON.stringify(state)),scope,map);assert.deepEqual(state.openDoors,["door-a-b","portcullis"]);act({kind:"hide",floorId:"ground",regionId:"b"});assert.ok(!projectMap(map,state).shapes.some(x=>x.variant==="portcullis"||x.variant==="sliding-wall"));
 const invalid=copy(recipe);invalid.floors[0].elements.find(e=>e.id==="portcullis").swing={hinge:"start",side:"positive",angleDeg:90};assert.throws(()=>compileConstruction(invalid));
 const curved=await fixture("curved-host");const curveDoor=curved.floors.flatMap(f=>f.elements??[]).find(e=>e.kind==="door");if(curveDoor){curveDoor.variant="portcullis";delete curveDoor.swing;assert.throws(()=>compileConstruction(curved));}
});


test("hatch controls an explicitly matched vertical connection without exposing hidden floors",async()=>{
 const recipe=await fixture("hatch"),map=compileConstruction(recipe),{connectionAvailable}=await import("../src/domain/map/bridge-motion.ts"),{validateMapState}=await import("../src/domain/map/state.ts"),{validateProjectionDTO}=await import("../src/domain/map/projection.ts"),{decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");assert.equal(decompileConstructionMap(map).comparison.changed,false);
 const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"hatch-test"};let state=initialMapState(scope,map);const act=a=>{state=reduceMapState(state,map,a);};const link=map.connections[0],hatch=map.floors[1].elements.find(e=>e.hatchPolicy);assert.equal(connectionAvailable(map,state,link),false);
 act({kind:"reveal",floorId:"upper",regionId:"upper-hall"});act({kind:"send",floorId:"upper",camera:null});act({kind:"blackout",value:false});assert.ok(!projectMap(map,state).shapes.some(x=>x.hatchState));
 act({kind:"reveal",floorId:"lower",regionId:"lower-hall"});assert.equal(projectMap(map,state).shapes.find(x=>x.hatchState).hatchState,"closed");act({kind:"set-hatch",hatchId:hatch.id,open:true});assert.equal(connectionAvailable(map,state,link),true);assert.equal(projectMap(map,state).shapes.find(x=>x.hatchState).hatchState,"open");assert.ok(!JSON.stringify(projectMap(map,state)).includes("hatchPolicy"));assert.ok(!JSON.stringify(projectMap(map,state)).includes(link.id));
 const badProjection=copy(projectMap(map,state));badProjection.shapes.find(x=>x.kind==="room").hatchState="open";assert.throws(()=>validateProjectionDTO(badProjection));
 state=validateMapState(JSON.parse(JSON.stringify(state)),scope,map);assert.equal(connectionAvailable(map,state,link),true);act({kind:"hide",floorId:"lower",regionId:"lower-hall"});assert.ok(!projectMap(map,state).shapes.some(x=>x.hatchState));act({kind:"reset"});assert.equal(connectionAvailable(map,state,link),true);act({kind:"set-hatch",hatchId:hatch.id,open:false});assert.equal(state.hatchOverrides,undefined);assert.throws(()=>act({kind:"set-hatch",hatchId:"missing",open:true}));
 const bad=copy(map);bad.floors[1].elements.find(x=>x.hatchPolicy).hatchPolicy.connectionId="missing";assert.throws(()=>validateMap(bad));const badLift=copy(map);badLift.floors[0].elements.find(x=>x.kind==="shaft").kind="lift";badLift.connections[0].kind="lift";assert.throws(()=>validateMap(badLift));
});


test("local terrain footprints roundtrip, remain non-solid and respect region disclosure",async()=>{
 const recipe=await fixture("terrain"),map=compileConstruction(recipe),{decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs"),{validateProjectionDTO}=await import("../src/domain/map/projection.ts");assert.equal(decompileConstructionMap(map).comparison.changed,false);assert.equal(map.floors[0].elements.filter(x=>x.kind==="terrain").length,7);
 const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"terrain-test"};let state=initialMapState(scope,map);const act=a=>{state=reduceMapState(state,map,a);};act({kind:"reveal",floorId:"ground",regionId:"gallery"});act({kind:"blackout",value:false});let dto=projectMap(map,state);assert.equal(dto.schemaVersion,2);const terrain=dto.shapes.filter(x=>x.kind==="terrain");assert.equal(terrain.length,6);assert.ok(terrain.every(x=>!x.volume));assert.ok(!JSON.stringify(dto).includes("hidden-water"));assert.deepEqual(validateProjectionDTO(dto),dto);
 const bad=copy(dto);delete bad.shapes.find(x=>x.kind==="terrain").surface;assert.throws(()=>validateProjectionDTO(bad));const invalid=copy(map);delete invalid.floors[0].elements.find(x=>x.kind==="terrain").surface;assert.throws(()=>validateMap(invalid));assert.throws(()=>validateMap({...map,schemaVersion:1}));
 act({kind:"reveal",floorId:"ground",regionId:"secret"});assert.equal(projectMap(map,state).shapes.filter(x=>x.kind==="terrain").length,7);act({kind:"hide",floorId:"ground",regionId:"gallery"});assert.equal(projectMap(map,state).shapes.filter(x=>x.kind==="terrain").length,1);
});


test("industrial network is explicit, elevation aware and private",async()=>{
 const recipe=await fixture("industrial-network"),map=compileConstruction(recipe),{industrialNeighbors}=await import("../src/domain/map/industrial-network.ts"),{decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");assert.equal(decompileConstructionMap(map).comparison.changed,false);assert.deepEqual(industrialNeighbors(map,"pipe-a"),["pipe-b","pump"]);assert.deepEqual(industrialNeighbors(map,"crossing"),[]);assert.deepEqual(industrialNeighbors(map,"tank"),["pipe-b"]);assert.equal(map.connections.length,0);
 const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"network-test"};let state=initialMapState(scope,map);state=reduceMapState(state,map,{kind:"reveal",floorId:"ground",regionId:"workshop"});state=reduceMapState(state,map,{kind:"blackout",value:false});const dto=projectMap(map,state);assert.equal(dto.shapes.filter(x=>x.kind==="conduit").length,5);assert.equal(dto.shapes.filter(x=>x.kind==="mechanism").length,1);assert.ok(!JSON.stringify(dto).includes("conduitLinks"));assert.ok(!JSON.stringify(dto).includes("pipe-a"));assert.ok(!JSON.stringify(dto).includes("tank"));
 for(const mutate of [m=>{e(m,"pipe-b").z+=100;},m=>{e(m,"pipe-b").variant="duct";},m=>{e(m,"pipe-a").conduitLinks.end.elementId="missing";},m=>{e(m,"pipe-a").conduitLinks.end.port="body";},m=>{e(m,"pipe-a").conduitLinks.start.elementId="pipe-a";}]){const bad=copy(map);mutate(bad);assert.throws(()=>validateMap(bad));}
});


test("spiral stair compiles canonical tread footprint, directed connection and hidden projection",async()=>{
 const recipe=await fixture("spiral-stair"),map=compileConstruction(recipe),{spiralEnds,spiralFootprint}=await import("../src/domain/map/spiral-stair.ts"),{decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");assert.equal(decompileConstructionMap(map).comparison.changed,false);const spiral=e(map,"spiral");assert.deepEqual(spiral.geometry,spiralFootprint(spiral.spiralStair));assert.deepEqual(map.connections[0].from.point,spiralEnds(spiral.spiralStair).start);assert.deepEqual(map.connections[0].to.point,spiralEnds(spiral.spiralStair).end);
 const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"spiral-test"};let state=initialMapState(scope,map);const act=a=>{state=reduceMapState(state,map,a);};act({kind:"reveal",floorId:"lower",regionId:"lower-hall"});act({kind:"blackout",value:false});assert.ok(!projectMap(map,state).shapes.some(x=>x.spiralStair));act({kind:"reveal",floorId:"upper",regionId:"upper-hall"});assert.equal(projectMap(map,state).shapes.find(x=>x.spiralStair).spiralStair.steps,24);
 const bad=copy(map);e(bad,"spiral").spiralStair.steps=25;assert.throws(()=>validateMap(bad));const reversed=copy(recipe);const s=e(reversed,"spiral").spiralStair;s.sweepMilliDeg=-360000;const ends=spiralEnds(s);reversed.connections[0].from.point=ends.start;reversed.connections[0].to.point=ends.end;const full=compileConstruction(reversed);assert.equal(e(full,"spiral").geometry.holes.length,1);assert.equal(decompileConstructionMap(full).comparison.changed,false);
});


test("portable modules attach definitions without implicit placement and compose explicit repeated bays",async()=>{
 const {attachConstructionModule,moduleDemo}=await import("../src/domain/map/construction-module.mjs"),{decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");
 const base={format:"sc-map-construction",schemaVersion:1,id:"module-test",title:"Module test",gridMm:1000,floors:[{id:"ground",label:"Ground",elevation:0,height:3000,bounds:{x:0,y:0,width:12000,height:8000},regions:[{id:"hall",label:"Hall",isolated:true,geometry:{kind:"rectangle",bounds:{x:0,y:0,width:12000,height:8000}}}],elements:[]}],connections:[]};
 for(const name of ["fortification","temple","bridge","forge"]){const def=JSON.parse(await readFile(new URL("../examples/modules/"+name+".module.json",import.meta.url),"utf8")),before=JSON.stringify(base),attached=attachConstructionModule(base,def,"test");assert.equal(JSON.stringify(base),before);assert.equal(diffConstructionMaps(compileConstruction(base),compileConstruction(attached.recipe)).changed,false);assert.throws(()=>attachConstructionModule(attached.recipe,def,"test"),/already exists/);const demo=moduleDemo(def),map=compileConstruction(demo);assert.equal(map.floors[0].elements.filter(x=>x.id.startsWith("bay--")).length,def.assemblies[0].children.length*2);assert.equal(decompileConstructionMap(map).comparison.changed,false);const bad=copy(def);bad.assemblies[0].children[0].template="external";assert.throws(()=>attachConstructionModule(base,bad,"test"),/same bundle/);}
});


test("multi-stop lift has one cabin, aligned explicit landings and independent persisted floor selection",async()=>{
 const recipe=await fixture("multi-stop-lift"),map=compileConstruction(recipe),{liftPosition,liftLandingKind}=await import("../src/domain/map/lift-motion.ts"),{validateMapState}=await import("../src/domain/map/state.ts"),{connectionAvailable}=await import("../src/domain/map/bridge-motion.ts"),{decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");assert.equal(decompileConstructionMap(map).comparison.changed,false);
 const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"lift-route"};let state=initialMapState(scope,map);const act=a=>{state=reduceMapState(state,map,a);};assert.equal(liftPosition(map,"cargo-lift",state).floorId,"ground");assert.equal(liftPosition(map,"cargo-lift",state).stops.length,4);
 const cabins=()=>map.floors.filter(f=>liftLandingKind(compileFloor(map,f.id).elements.find(e=>e.id==="cargo-lift"),state)==="lift").map(f=>f.id);assert.deepEqual(cabins(),["ground"]);
 act({kind:"set-lift-floor",liftId:"cargo-lift",floorId:"tower"});assert.deepEqual(cabins(),["tower"]);state=validateMapState(JSON.parse(JSON.stringify(state)),scope,map);assert.equal(liftPosition(map,"cargo-lift",state).elevation,6000);assert.equal(connectionAvailable(map,state,map.connections[2],"tower"),true);assert.equal(connectionAvailable(map,state,map.connections[0],"tower"),false);assert.equal(connectionAvailable(map,state,map.connections[2],"basement"),false);
 act({kind:"reveal",floorId:"tower",regionId:"tower-hall"});act({kind:"send",floorId:"tower",camera:null});act({kind:"blackout",value:false});assert.ok(!projectMap(map,state).shapes.some(x=>x.kind==="lift"));act({kind:"reveal",floorId:"basement",regionId:"basement-hall"});const dto=projectMap(map,state);assert.ok(dto.shapes.some(x=>x.kind==="lift"));assert.ok(!JSON.stringify(dto).includes("cargo-lift"));assert.ok(!JSON.stringify(dto).includes("liftInitialFloorId"));
 act({kind:"reset"});assert.deepEqual(cabins(),["tower"]);assert.throws(()=>act({kind:"set-lift",liftId:"cargo-lift",stop:"upper"}));assert.throws(()=>act({kind:"set-lift-floor",liftId:"cargo-lift",floorId:"missing"}));act({kind:"set-lift-floor",liftId:"cargo-lift",floorId:"ground"});assert.equal(state.liftFloorOverrides,undefined);assert.deepEqual(cabins(),["ground"]);
 for(const edit of [r=>{r.connections.pop();r.connections[0].to=r.connections[1].to;},r=>{r.floors[0].elements[0].liftInitialFloorId="missing";},r=>{r.floors[1].elements=[];},r=>{r.connections.splice(1,1);r.floors[2].regions[0].isolated=true;},r=>{r.connections[1].to.point.x+=100;},r=>{r.floors[2].elements.push({id:"block",label:"Block",kind:"column",regionId:"gallery-hall",geometry:{kind:"rectangle",bounds:{x:2500,y:2500,width:500,height:500}},z:0,height:3000,material:"stone"});}]){const bad=copy(recipe);edit(bad);assert.throws(()=>compileConstruction(bad));}
});


test("liquid basins expose only current nested wet geometry, preserve depth and reject invalid profiles",async()=>{
 const recipe=await fixture("liquid-basins"),map=compileConstruction(recipe),{validateMapState}=await import("../src/domain/map/state.ts"),{decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");assert.equal(decompileConstructionMap(map).comparison.changed,false);const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"basin-test"};let state=initialMapState(scope,map);const act=a=>{state=reduceMapState(state,map,a);};act({kind:"blackout",value:false});assert.deepEqual(projectMap(map,state).shapes,[]);act({kind:"reveal",floorId:"ground",regionId:"hall"});const water=()=>projectMap(map,state).shapes.find(s=>s.surface?.pattern==="water");assert.equal(water().liquidSurfaceZ,-750);assert.equal(water().shape.bounds.width,2000);act({kind:"set-basin-depth",basinId:"reservoir",depthMm:1000});assert.equal(water().shape.bounds.width,3000);assert.equal(water().liquidSurfaceZ,0);state=validateMapState(JSON.parse(JSON.stringify(state)),scope,map);assert.deepEqual(state.basinDepthOverrides,[{basinId:"reservoir",depthMm:1000}]);assert.ok(!JSON.stringify(projectMap(map,state)).includes("profiles"));assert.ok(!JSON.stringify(projectMap(map,state)).includes("reservoir"));act({kind:"set-basin-depth",basinId:"reservoir",depthMm:0});assert.equal(water(),undefined);assert.ok(projectMap(map,state).shapes.some(x=>x.surface?.pattern==="rock"));assert.ok(projectMap(map,state).shapes.some(x=>x.surface?.pattern==="magma"));assert.throws(()=>act({kind:"set-basin-depth",basinId:"reservoir",depthMm:1501}));act({kind:"reset"});assert.deepEqual(state.basinDepthOverrides,[{basinId:"reservoir",depthMm:0}]);act({kind:"set-basin-depth",basinId:"reservoir",depthMm:250});assert.equal(state.basinDepthOverrides,undefined);
 for(const edit of [r=>{e(r,"reservoir").basin.profiles[0].depthMm=2;},r=>{e(r,"reservoir").basin.profiles[1].geometry.bounds.x=10000;},r=>{e(r,"reservoir").basin.profiles[1].geometry.bounds.width=500;},r=>{e(r,"reservoir").surface.pattern="arcane";},r=>{e(r,"reservoir").basin.initialDepthMm=9999;},r=>{e(r,"lava-pool").geometry.bounds.x=1500;}]){const bad=copy(recipe);edit(bad);assert.throws(()=>compileConstruction(bad));}
});


test("typed industrial ports preserve transformed XYZ and reject mismatched or duplicate endpoints",async()=>{
 const recipe=await fixture("typed-industrial-ports"),map=compileConstruction(recipe),{industrialNeighbors}=await import("../src/domain/map/industrial-network.ts"),{decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");assert.equal(decompileConstructionMap(map).comparison.changed,false);const pump=e(map,"pump");assert.deepEqual(pump.mechanismPorts.map(p=>[p.id,p.point,p.z]),[["inlet",{x:2000,y:2500},-300],["outlet",{x:2000,y:3500},-300]]);assert.deepEqual(industrialNeighbors(map,"pump"),["delivery","intake"]);assert.equal(map.connections.length,0);
 const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"port-test"};let state=initialMapState(scope,map);state=reduceMapState(state,map,{kind:"reveal",floorId:"ground",regionId:"workshop"});state=reduceMapState(state,map,{kind:"blackout",value:false});const dto=projectMap(map,state);assert.ok(dto.shapes.some(s=>s.variant==="pump"));for(const value of ["mechanismPorts","portId","inlet","outlet","conduitLinks"])assert.ok(!JSON.stringify(dto).includes(value));
 for(const edit of [m=>{e(m,"pump").mechanismPorts[0].point.x+=100;},m=>{e(m,"pump").mechanismPorts[0].z+=100;},m=>{e(m,"pump").mechanismPorts[0].thicknessMm+=100;},m=>{e(m,"pump").mechanismPorts[0].medium="duct";},m=>{e(m,"intake").conduitLinks.end={elementId:"pump",port:"body"};},m=>{e(m,"intake").conduitLinks.end.portId="unknown";},m=>{e(m,"pump").mechanismPorts[0].id="outlet";},m=>{const x=copy(e(m,"intake"));x.id="duplicate";m.floors[0].elements.push(x);},m=>{e(m,"pump").mechanismPorts[0].point.x=9000;}]){const bad=copy(map);edit(bad);assert.throws(()=>validateMap(bad));}
});


test("industrial risers validate explicit full-section apertures across floors without revealing hidden endpoints",async()=>{
 const recipe=await fixture("industrial-riser"),map=compileConstruction(recipe),{industrialNeighbors}=await import("../src/domain/map/industrial-network.ts"),{decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");assert.equal(decompileConstructionMap(map).comparison.changed,false);assert.deepEqual(industrialNeighbors(map,"lower"),["upper"]);assert.equal(map.connections.length,0);assert.deepEqual(compileFloor(map,"lower").elements.find(e=>e.id==="lower").riserEnds,["end"]);assert.deepEqual(compileFloor(map,"upper").elements.find(e=>e.id==="upper").riserEnds,["start"]);
 const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"riser-test"};let state=initialMapState(scope,map);const act=a=>{state=reduceMapState(state,map,a);};act({kind:"blackout",value:false});act({kind:"reveal",floorId:"lower",regionId:"lower-hall"});const marks=()=>projectMap(map,state).shapes.find(s=>s.kind==="conduit").riserEnds;assert.equal(marks(),undefined);act({kind:"reveal",floorId:"upper",regionId:"upper-hall"});assert.equal(marks(),undefined);act({kind:"reveal",floorId:"middle",regionId:"middle-hall"});assert.deepEqual(marks(),["end"]);assert.ok(!JSON.stringify(projectMap(map,state)).includes("sleeve-"));act({kind:"hide",floorId:"middle",regionId:"middle-hall"});assert.equal(marks(),undefined);
 for(const edit of [m=>{delete e(m,"lower").conduitLinks.end.riserApertures;},m=>{e(m,"lower").conduitLinks.end.riserApertures.reverse();},m=>{e(m,"lower").conduitLinks.end.riserApertures.pop();},m=>{e(m,"sleeve-middle").geometry.bounds.width=150;},m=>{e(m,"upper").geometry.start.x+=100;},m=>{e(m,"upper").thicknessMm=300;},m=>{m.floors[1].elements.push({id:"block",label:"Block",kind:"column",regionId:"middle-hall",geometry:{kind:"rectangle",bounds:{x:2900,y:2900,width:200,height:200}},z:3200,height:500,material:"stone"});},m=>{e(m,"upper").conduitLinks={start:{elementId:"lower",port:"end"}};}]){const bad=copy(map);edit(bad);assert.throws(()=>validateMap(bad));}
});


test("mechanism state families remain optional, persistent and independent from visibility",async()=>{
 const recipe=await fixture("mechanism-states"),map=compileConstruction(recipe),{MECHANISM_STATES,currentMechanismState}=await import("../src/domain/map/mechanism-state.ts"),{validateMapState}=await import("../src/domain/map/state.ts"),{decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");assert.equal(decompileConstructionMap(map).comparison.changed,false);const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"mech-test"};let state=initialMapState(scope,map);const act=a=>{state=reduceMapState(state,map,a);};act({kind:"blackout",value:false});act({kind:"reveal",floorId:"ground",regionId:"workshop"});assert.ok(!projectMap(map,state).shapes.some(x=>x.variant==="trap"));
 for(const [variant,values] of Object.entries(MECHANISM_STATES)){const device=e(map,"device-"+variant);for(const value of values){act({kind:"set-mechanism-state",mechanismId:device.id,state:value});assert.equal(currentMechanismState(device,state),value);if(variant!=="trap")assert.equal(projectMap(map,state).shapes.find(s=>s.variant===variant).mechanismState,value);else assert.ok(!projectMap(map,state).shapes.some(s=>s.variant==="trap"));}}
 assert.equal(state.mechanismOverrides.length,8);state=validateMapState(JSON.parse(JSON.stringify(state)),scope,map);act({kind:"reset"});assert.equal(currentMechanismState(e(map,"device-valve"),state),"open");assert.throws(()=>act({kind:"set-mechanism-state",mechanismId:"device-valve",state:"fault"}));assert.throws(()=>act({kind:"set-mechanism-state",mechanismId:"missing",state:"on"}));act({kind:"set-mechanism-state",mechanismId:"device-valve",state:"closed"});assert.equal(state.mechanismOverrides.length,7);assert.throws(()=>validateMapState({...state,mechanismOverrides:[{mechanismId:"device-valve",state:"closed"}]},scope,map));const legacy=copy(map);delete e(legacy,"device-lever").mechanismInitial;const old=validateMap(legacy);assert.throws(()=>reduceMapState(initialMapState(scope,old),old,{kind:"set-mechanism-state",mechanismId:"device-lever",state:"engaged"}));const bad=copy(map);e(bad,"device-pump").mechanismInitial="armed";assert.throws(()=>validateMap(bad));
});


test("planar bridges validate full continuous clearance, preserve mechanical authority and sanitize projection",async()=>{
 const recipe=await fixture("planar-bridges"),map=compileConstruction(recipe),{bridgeSweepBounds,bridgePose,connectionAvailable}=await import("../src/domain/map/bridge-motion.ts"),{validateMapState}=await import("../src/domain/map/state.ts"),{decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");assert.equal(decompileConstructionMap(map).comparison.changed,false);const swing=e(map,"swing-deck"),slide=e(map,"slide-deck");assert.equal(bridgePose(swing.bridgeMotion,1),"rotate(-90)");assert.equal(bridgePose(slide.bridgeMotion,1),"translate(0 -2000)");assert.ok(bridgeSweepBounds(swing.bridgeMotion).x<4000);assert.ok(bridgeSweepBounds(swing.bridgeMotion).x+bridgeSweepBounds(swing.bridgeMotion).width>8000);const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"bridge-sweep"};let state=initialMapState(scope,map);const act=a=>{state=reduceMapState(state,map,a);};act({kind:"reveal",floorId:"ground",regionId:"west"});act({kind:"blackout",value:false});assert.ok(!projectMap(map,state).shapes.some(x=>x.kind==="bridge"));act({kind:"reveal",floorId:"ground",regionId:"east"});act({kind:"set-bridge",bridgeId:"swing-deck",stowed:true});assert.equal(connectionAvailable(map,state,map.connections[0]),false);assert.equal(connectionAvailable(map,state,map.connections[1]),true);state=validateMapState(JSON.parse(JSON.stringify(state)),scope,map);assert.equal(projectMap(map,state).shapes.find(x=>x.bridgeMotion?.kind==="rotate").bridgeStowed,true);assert.ok(!JSON.stringify(projectMap(map,state)).includes("bridgeClearance"));act({kind:"reset"});assert.deepEqual(state.stowedBridges,["swing-deck"]);
 for(const edit of [m=>{delete e(m,"swing-deck").bridgeClearance;},m=>{e(m,"swing-deck").bridgeClearance.bounds.width=4000;},m=>{e(m,"swing-deck").bridgeMotion.angleDeg=0;},m=>{e(m,"slide-deck").bridgeMotion.stowedStart={...e(m,"slide-deck").bridgeMotion.start};},m=>{m.floors[0].elements.push({id:"block",label:"Block",kind:"column",regionId:"west",geometry:{kind:"rectangle",bounds:{x:4500,y:3000,width:500,height:500}},z:0,height:200,material:"stone"});},m=>{m.floors[0].elements.push({id:"wall-obstacle",label:"Wall",kind:"wall",regionId:"west",geometry:{kind:"path",start:{x:4500,y:3000},segments:[{kind:"line",to:{x:5000,y:3000}}],closed:false},z:0,height:2000,material:"stone",thicknessMm:200});}]){const bad=copy(map);edit(bad);assert.throws(()=>validateMap(bad));}
});


test("natural solids and planar terrain relief preserve explicit elevation, transformed axes, holes and disclosure",async()=>{
 const recipe=await fixture("natural-terrain"),map=compileConstruction(recipe),{terrainElevationAt}=await import("../src/domain/map/terrain-slope.ts"),{decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");assert.equal(decompileConstructionMap(map).comparison.changed,false);const floor=compileFloor(map,"ground"),s=floor.elements.find(x=>x.id==="cave-slope"),g=floor.elements.find(x=>x.id==="grove-slope");assert.equal(terrainElevationAt(s.terrainSlope,s.shape,{x:3000,y:3000}),0);assert.equal(terrainElevationAt(s.terrainSlope,s.shape,{x:2250,y:2250}),null);assert.equal(terrainElevationAt(s.terrainSlope,s.shape,{x:800,y:3000}),null);assert.deepEqual(g.terrainSlope,{start:{x:10000,y:1000},end:{x:10000,y:4000},contours:3,bottomZ:0,riseMm:900});assert.equal(terrainElevationAt(g.terrainSlope,g.shape,{x:10000,y:2500}),450);assert.deepEqual(floor.elements.find(x=>x.id==="hanging-rock").volume,{z:2800,height:1200});
 const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"natural-test"};let state=initialMapState(scope,map);const act=a=>{state=reduceMapState(state,map,a);};act({kind:"blackout",value:false});act({kind:"reveal",floorId:"ground",regionId:"cavern"});let dto=projectMap(map,state);assert.equal(dto.shapes.filter(x=>x.terrainSlope).length,1);assert.equal(dto.shapes.find(x=>x.terrainSlope).terrainSlope.bottomZ,-1000);assert.ok(dto.shapes.some(x=>x.variant==="stalactite"));assert.ok(!JSON.stringify(dto).includes("grove-slope"));act({kind:"reveal",floorId:"ground",regionId:"grove"});assert.equal(projectMap(map,state).shapes.filter(x=>x.terrainSlope).length,2);
 for(const edit of [m=>{e(m,"cave-slope").terrainSlope.start.x=2000;},m=>{e(m,"cave-slope").terrainSlope.end=e(m,"cave-slope").terrainSlope.start;},m=>{e(m,"cave-slope").terrainSlope.contours=17;},m=>{e(m,"cave-slope").surface.pattern="water";},m=>{e(m,"boulder").variant="pump";},m=>{e(m,"hanging-rock").z=-500;}]){const bad=copy(map);edit(bad);assert.throws(()=>validateMap(bad));}
});


test("arcane motifs retain local rotation and independent effect extent, state and secrecy",async()=>{
 const recipe=await fixture("arcane-fields"),map=compileConstruction(recipe),{currentArcaneState}=await import("../src/domain/map/arcane.ts"),{validateMapState}=await import("../src/domain/map/state.ts"),{decompileConstructionMap}=await import("../src/domain/map/construction-decompile.mjs");assert.equal(decompileConstructionMap(map).comparison.changed,false);const floor=compileFloor(map,"ground");assert.equal(floor.elements.find(x=>x.id==="rotated-seal").arcaneMotif.angleMilliDeg,45000);assert.deepEqual(floor.elements.find(x=>x.id==="portal-gate").arcaneEffect,{initial:"latent",z:-500,height:2500});assert.deepEqual(floor.elements.find(x=>x.id==="altar-rune").volume,{z:-1000,height:500});const scope={id:"adventure",revision:"r1",mapId:map.id,sessionId:"arcane-test"};let state=initialMapState(scope,map);const act=a=>{state=reduceMapState(state,map,a);};act({kind:"blackout",value:false});act({kind:"reveal",floorId:"ground",regionId:"sanctum"});const scene=()=>projectMap(map,state);assert.equal(scene().shapes.filter(x=>x.arcaneMotif).length,5);const portal=()=>scene().shapes.find(x=>x.arcaneMotif?.kind==="portal");assert.deepEqual(portal().arcaneEffect,{state:"latent",z:-500,height:2500});assert.equal(portal().volume,undefined);act({kind:"set-arcane-state",effectId:"portal-gate",state:"active"});act({kind:"set-arcane-state",effectId:"private-field",state:"active"});assert.equal(portal().arcaneEffect.state,"active");assert.equal(scene().shapes.filter(x=>x.arcaneMotif?.kind==="field").length,1);assert.ok(!JSON.stringify(scene()).includes("initial"));assert.ok(!JSON.stringify(scene()).includes("private-field"));state=validateMapState(JSON.parse(JSON.stringify(state)),scope,map);act({kind:"reset"});assert.equal(currentArcaneState(floor.elements.find(x=>x.id==="portal-gate"),state),"active");assert.throws(()=>act({kind:"set-arcane-state",effectId:"ritual-circle",state:"active"}));assert.throws(()=>act({kind:"set-arcane-state",effectId:"portal-gate",state:"broken"}));act({kind:"set-arcane-state",effectId:"portal-gate",state:"latent"});assert.deepEqual(state.arcaneOverrides,[{effectId:"private-field",state:"active"}]);
 for(const edit of [m=>{delete e(m,"portal-gate").arcaneMotif;},m=>{e(m,"portal-gate").arcaneMotif.radiusMm=999999;},m=>{e(m,"portal-gate").arcaneMotif.center.x=100;},m=>{e(m,"portal-gate").arcaneMotif.spokes=17;},m=>{e(m,"portal-gate").surface.pattern="water";},m=>{e(m,"portal-gate").arcaneEffect.initial="broken";},m=>{e(m,"altar-rune").arcaneEffect={initial:"active",public:true};}]){const bad=copy(map);edit(bad);assert.throws(()=>validateMap(bad));}
});
