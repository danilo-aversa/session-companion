import {describe,it,expect} from "vitest";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {validateMap,compileFloor} from "../../src/domain/map/geometry";
import {compileGeometry,geometryValue} from "../../src/domain/map/curves";
import {newBudget,filledArea2,overlapArea2,outsideArea2} from "../../src/domain/map/kernel";
import {initialMapState,reduceMapState} from "../../src/domain/map/state";
import {projectMap,validateProjectionDTO} from "../../src/domain/map/projection";
import {validatePackageBytes} from "../../src/domain/adventure/package";
import {publicContent} from "../../src/domain/adventure/reader";
import {makeNativeBackup,parseNativeBackup,summarize} from "../../src/domain/adventure/backup";
import {unzip,writeZip} from "../../src/domain/adventure/zip";
import {nativeHash,readNativeRoute} from "../../src/app/native-router";
import type {MapDocument,MapScope,Geometry} from "../../src/domain/map/contracts";
const source=async():Promise<MapDocument>=>JSON.parse(await readFile("fixtures/iteration-b/meridian-observatory/maps/meridian.json","utf8"));
const binary=()=>readFile("fixtures/iteration-b/meridian-observatory.scadventure");
const scope:MapScope={id:"meridian-observatory",revision:"r1",mapId:"meridian",sessionId:"session-one"};
const rect=(x:number,y:number,width:number,height:number):Geometry=>({kind:"rectangle",bounds:{x,y,width,height}});
const compile=(g:Geometry)=>compileGeometry(geometryValue(g,"test"),"test",newBudget());
const enc=new TextEncoder();
describe("B Map Engine actual kernels and package v2",()=>{
 it("validates real two-level source and preserves package bytes and v1 exact shape",async()=>{
  const data=await binary(),p=await validatePackageBytes(data);expect(p.digest).toBe(createHash("sha256").update(data).digest("hex"));expect(Buffer.from(p.bytes)).toEqual(data);expect(p.adventure.manifest.schemaVersion).toBe(2);const map=p.adventure.maps![0]!;expect(map.floors.map(f=>[f.id,f.elevation])).toEqual([["ground",0],["upper",4000]]);
  expect(compileFloor(map,"upper").elements.find(e=>e.id==="curved-wall")!.shape.outer.length).toBeGreaterThan(10);
  expect(JSON.stringify(publicContent(p.adventure))).not.toContain("mapId");expect(JSON.stringify(publicContent(p.adventure))).not.toContain("PRIVATE ECLIPSE");
  const old=await validatePackageBytes(await readFile("fixtures/iteration-a/lantern-vault.scadventure"));expect(old.adventure.manifest.schemaVersion).toBe(1);expect(Object.hasOwn(old.adventure,"maps")).toBe(false);expect(Object.hasOwn(old.adventure.manifest,"maps")).toBe(false);
  const state={position:{chapterId:"arrival",sectionId:"hall"},bookmarks:[]};const backup=await makeNativeBackup([{revision:summarize(p),state,bytes:p.bytes}]);const recovered=await parseNativeBackup({size:backup.length,arrayBuffer:async()=>Uint8Array.from(backup).buffer});expect(recovered[0]!.bytes).toEqual(p.bytes);
 });
 it("validates ring orientation and holes, rejects bowtie and touching holes",()=>{
  const outer=[{x:0,y:0},{x:1000,y:0},{x:1000,y:1000},{x:0,y:1000}],hole=[{x:200,y:200},{x:200,y:400},{x:400,y:400},{x:400,y:200}];
  const s=compile({kind:"polygon",outer,holes:[hole]});expect(filledArea2(s)).toBe(1920000);
  expect(()=>compile({kind:"polygon",outer:[outer[0]!,outer[2]!,outer[1]!,outer[3]!],holes:[]})).toThrow();
  expect(()=>compile({kind:"polygon",outer,holes:[hole.map(p=>({x:p.x-200,y:p.y}))]})).toThrow();
  expect(()=>compile({kind:"polygon",outer,holes:[[...hole].reverse()]})).toThrow();
  expect(overlapArea2(compile(rect(0,0,100,100)),compile(rect(50,0,100,100)),newBudget())).toBe(10000);
  expect(overlapArea2(compile(rect(0,0,100,100)),compile(rect(100,0,10,10)),newBudget())).toBe(0);
  expect(outsideArea2(compile(rect(20,20,20,20)),compile(rect(0,0,100,100)),newBudget())).toBe(0);
 });
 it("deterministic arc and Bezier tessellation, bounded and preserved authored endpoints",()=>{
  const arc:Geometry={kind:"arc",start:{x:1000,y:0},center:{x:0,y:0},end:{x:0,y:1000},clockwise:true};const a=compile(arc);expect(a).toEqual(compile(arc));expect(a.outer[0]).toEqual(arc.start);expect(a.outer.at(-1)).toEqual(arc.end);for(const p of a.outer)expect(Math.abs(Math.hypot(p.x,p.y)-1000)).toBeLessThan(1);
  const b=compile({kind:"path",start:{x:0,y:0},closed:false,segments:[{kind:"quadratic",control:{x:500,y:1000},to:{x:1000,y:0}},{kind:"cubic",control1:{x:1500,y:-800},control2:{x:2000,y:800},to:{x:2500,y:0}}]});expect(b.outer.length).toBeGreaterThan(10);expect(b.outer.at(-1)).toEqual({x:2500,y:0});
  expect(()=>compile({...arc,end:{x:0,y:1005}})).toThrow();
 });
 it.each(["host","elevation","aperture","overlap","location","isolated","extent","unsupported","unknown-field"] as const)("rejects invalid %s before source admission",async(kind)=>{
  const m=await source(),f=m.floors[0]!,upper=m.floors[1]!;
  if(kind==="host")f.elements.find(e=>e.id==="gallery-door")!.host!.end=7000;
  if(kind==="elevation")upper.elevation=3500;
  if(kind==="aperture")upper.elements=upper.elements.filter(e=>e.kind!=="vertical-opening");
  if(kind==="overlap")f.regions[1]!.geometry=rect(7000,0,6000,6000);
  if(kind==="location")f.regions[0]!.locationId="unknown";
  if(kind==="isolated")f.regions[0]!.isolated=true;
  if(kind==="extent")f.elements[0]!.height=5000;
  if(kind==="unsupported")Object.assign(f.elements[0]!,{kind:"script"});
  if(kind==="unknown-field")Object.assign(f.elements[0]!,{html:"not allowed"});
  expect(()=>validateMap(m,"maps/meridian.json",new Set(["hall","gallery","hidden-room","observatory"]))).toThrow();
 });
 it("rejects unresolved Reader map links and v1 undeclared map contents",async()=>{const files=await unzip(Uint8Array.from(await binary()));const md=new TextDecoder().decode(files.get("chapters/arrival.md"));files.set("chapters/arrival.md",enc.encode(md.replace("map:meridian/ground/hall","map:meridian/ground/absent")));await expect(validatePackageBytes(writeZip(files))).rejects.toMatchObject({diagnostic:{code:"REFERENCE",path:"chapters/arrival.md"}});});
 it("local projection never exposes hidden bounds, geometry labels, doors or source keys",async()=>{
  const map=validateMap(await source()),initial=initialMapState(scope,map);expect(projectMap(map,initial)).toMatchObject({blackout:true,bounds:null,shapes:[]});
  let s=reduceMapState(initial,map,{kind:"reveal",floorId:"ground",regionId:"hall"});s=reduceMapState(s,map,{kind:"blackout",value:false});const first=projectMap(map,s),raw=JSON.stringify(first);
  expect(first.bounds).toEqual({x:0,y:0,width:8000,height:6000});expect(first.shapes.some(x=>x.kind==="door")).toBe(false);expect(raw).not.toContain("PRIVATE");expect(raw).not.toContain("regionId");expect(raw).not.toContain("label");expect(raw).not.toContain("19000");
  expect(first.shapes.some(x=>x.kind==="wall"&&x.shape.outer[0]?.x===8000&&x.shape.outer[1]?.y===6000)).toBe(true);
  s=reduceMapState(s,map,{kind:"reveal",floorId:"ground",regionId:"gallery"});expect(projectMap(map,s).shapes.some(x=>x.kind==="door")).toBe(true);
  s=reduceMapState(s,map,{kind:"select-floor",floorId:"upper"});expect(projectMap(map,s).bounds).toEqual({x:0,y:0,width:14000,height:6000});
  s=reduceMapState(s,map,{kind:"reveal",floorId:"upper",regionId:"observatory"});s=reduceMapState(s,map,{kind:"send",floorId:"upper",camera:null});expect(projectMap(map,s).bounds?.width).toBe(9000);
  s=reduceMapState(s,map,{kind:"reset"});expect(projectMap(map,s)).toMatchObject({blackout:true,shapes:[],bounds:null});
  expect(()=>validateProjectionDTO({...first,title:"PRIVATE"})).toThrow();
  expect(()=>validateProjectionDTO({...first,bounds:{x:-1000,y:-1000,width:30000,height:20000}})).toThrow();
  const room=first.shapes.find(s=>s.kind==="room")!;const bowtie=[{x:0,y:0},{x:8000,y:6000},{x:0,y:6000},{x:8000,y:0}];expect(()=>validateProjectionDTO({...first,shapes:[{...room,shape:{...room.shape,outer:bowtie}}]})).toThrow();
  expect(()=>validateProjectionDTO({...first,shapes:[{...first.shapes[0],label:"PRIVATE"}]})).toThrow();
  expect(()=>validateProjectionDTO({...first,blackout:true})).toThrow();
 });
 it("G.1 native irregular multi-floor map with hole, connected walls and explicit stair disclosure",()=>{
  const shape:Geometry={kind:"polygon",outer:[{x:0,y:0},{x:10000,y:0},{x:10000,y:8000},{x:6000,y:8000},{x:6000,y:10000},{x:0,y:10000}],holes:[[{x:1000,y:1000},{x:1000,y:2000},{x:2000,y:2000},{x:2000,y:1000}]]};
  const bounds={x:0,y:0,width:10000,height:10000};
  const map:MapDocument={schemaVersion:1,id:"meridian",title:"Synthetic technical map",gridMm:1000,floors:[
   {id:"ground",label:"Ground",elevation:0,height:4000,bounds,regions:[{id:"hall",label:"PRIVATE HALL",geometry:shape,isolated:false}],elements:[
    {id:"hall-room",kind:"room",label:"PRIVATE HALL",regionId:"hall",geometry:shape,z:0,height:4000,material:"stone"},
    {id:"wall-run",kind:"wall",label:"Continuous wall",regionId:"hall",geometry:{kind:"path",start:{x:0,y:0},segments:[{kind:"line",to:{x:10000,y:0}},{kind:"line",to:{x:10000,y:8000}}],closed:false},z:0,height:4000,material:"stone"},
    {id:"stair",kind:"stairs",label:"Stair",regionId:"hall",geometry:rect(4000,4000,1000,2000),z:0,height:4000,material:"metal"}]},
   {id:"upper",label:"PRIVATE UPPER",elevation:4000,height:4000,bounds,regions:[{id:"deck",label:"PRIVATE DECK",geometry:shape,isolated:false}],elements:[
    {id:"deck-room",kind:"room",label:"Deck",regionId:"deck",geometry:shape,z:4000,height:4000,material:"stone"},
    {id:"aperture",kind:"vertical-opening",label:"Stair aperture",regionId:"deck",geometry:rect(4000,4000,1000,2000),z:4000,height:100,material:"neutral"}]}
  ],connections:[{id:"stair-link",kind:"stairs",from:{floorId:"ground",regionId:"hall",point:{x:4500,y:4500}},to:{floorId:"upper",regionId:"deck",point:{x:4500,y:4500}},elementId:"stair"}]};
  const m=validateMap(map);let s=initialMapState(scope,m);s=reduceMapState(s,m,{kind:"reveal",floorId:"ground",regionId:"hall"});s=reduceMapState(s,m,{kind:"blackout",value:false});
  const first=projectMap(m,s);expect(first.shapes.find(x=>x.kind==="room")?.shape.holes).toHaveLength(1);expect(first.shapes.find(x=>x.kind==="wall")?.shape.outer).toHaveLength(3);expect(first.shapes.some(x=>x.kind==="stairs")).toBe(false);expect(JSON.stringify(first)).not.toContain("PRIVATE");
  s=reduceMapState(s,m,{kind:"reveal",floorId:"upper",regionId:"deck"});expect(projectMap(m,s).shapes.some(x=>x.kind==="stairs")).toBe(true);
  s=reduceMapState(s,m,{kind:"send",floorId:"upper",camera:null});expect(projectMap(m,s).shapes.some(x=>x.kind==="vertical-opening")).toBe(true);
  const unsupported=structuredClone(map);Object.assign(unsupported.floors[0]!.elements[1]!,{kind:"pipe"});expect(()=>validateMap(unsupported)).toThrow();
  const invalid=structuredClone(map);invalid.floors[1]!.elements=invalid.floors[1]!.elements.filter(x=>x.kind!=="vertical-opening");expect(()=>validateMap(invalid)).toThrow();
 });
 it("G.1 legacy doors cannot silently attach to multi-segment hosts",async()=>{
  const m=await source(),wall=m.floors[0]!.elements.find(e=>e.id==="hall-east")!;
  wall.geometry={kind:"path",start:{x:8000,y:0},segments:[{kind:"line",to:{x:8000,y:3000}},{kind:"line",to:{x:8000,y:6000}}],closed:false};
  expect(()=>validateMap(m)).toThrow(/single straight host wall/);
  m.schemaVersion=2;expect(()=>validateMap(m)).toThrow(/Opening geometry differs from host interval/);
  const door=m.floors[0]!.elements.find(e=>e.id==="gallery-door")!;door.geometry={kind:"path",start:{x:8000,y:2500},segments:[{kind:"line",to:{x:8000,y:3000}},{kind:"line",to:{x:8000,y:3500}}],closed:false};
  expect(validateMap(m).floors[0]!.elements.find(e=>e.id==="gallery-door")!.geometry).toEqual(door.geometry);
 });
 it("map routes are explicit and state refuses invalid region/scope",async()=>{const map=validateMap(await source()),s=initialMapState(scope,map);expect(()=>reduceMapState(s,map,{kind:"reveal",floorId:"ground",regionId:"missing"})).toThrow();expect(()=>initialMapState({...scope,mapId:"other"},map)).toThrow();const route={page:"map" as const,id:scope.id,revision:"r1",mapId:"meridian",floorId:"upper",regionId:"observatory"};expect(readNativeRoute(nativeHash(route))).toEqual(route);expect(readNativeRoute("#/adventures/x/r1/map/m/../r")).toEqual({page:"native-library"});});
 it("G.1 vertical aligned 3000 footprints stay inside unchanged work budget; one actual overlap still rejected",async()=>{
 const m=await source(),f=m.floors[0]!;m.floors=[f];m.connections=[];f.bounds={x:0,y:0,width:4000,height:900000};f.regions=[{id:"perf",label:"Long corridor",geometry:rect(0,0,4000,900000),isolated:false}];f.elements=Array.from({length:3000},(_,i)=>({id:"crate-"+i,kind:"crate",label:"Crate",regionId:"perf",geometry:rect(1000,i*300,500,200),z:0,height:500,material:"wood"}));
 const valid=validateMap(m);expect(compileFloor(valid,f.id).elements).toHaveLength(3000);f.elements[2999]!.geometry=rect(1000,2998*300+100,500,200);expect(()=>validateMap(m)).toThrow(/positive-area overlap/);
 });
 it("G.1 rectangle fast path does not admit a furnishing in a polygon hole",async()=>{
 const m=await source(),f=m.floors[0]!;m.floors=[f];m.connections=[];f.bounds={x:0,y:0,width:10000,height:10000};f.regions=[{id:"perf",label:"Hole",isolated:false,geometry:{kind:"polygon",outer:[{x:0,y:0},{x:10000,y:0},{x:10000,y:10000},{x:0,y:10000}],holes:[[{x:2000,y:2000},{x:2000,y:4000},{x:4000,y:4000},{x:4000,y:2000}]]}}];f.elements=[{id:"crate",kind:"crate",label:"Crate",regionId:"perf",geometry:rect(2500,2500,500,500),z:0,height:500,material:"wood"}];expect(()=>validateMap(m)).toThrow(/outside assigned region/);f.elements[0]!.geometry=rect(1000,1000,500,500);expect(compileFloor(validateMap(m),f.id).elements).toHaveLength(1);
 });
 it("validates representative 1000-element footprint map with bounded work",async()=>{
  const m=await source();const f=m.floors[0]!;m.floors=[f];m.connections=[];f.regions=[{id:"perf",label:"Performance",geometry:rect(0,0,50000,50000),isolated:false}];f.bounds={x:0,y:0,width:50000,height:50000};f.elements=Array.from({length:1000},(_,i)=>({id:"crate-"+i,kind:"crate",label:"Crate",regionId:"perf",geometry:rect((i%40)*1000,Math.floor(i/40)*1000,500,500),z:0,height:500,material:"wood"}));
  const times:number[]=[];for(let i=0;i<5;i++){const start=performance.now();const v=validateMap(m);expect(compileFloor(v,"ground").elements).toHaveLength(1000);times.push(performance.now()-start);}console.log("B_MAP_NODE_1000",JSON.stringify(times));expect([...times].sort((a,b)=>a-b)[2]!).toBeLessThanOrEqual(1000);
 });
});

 describe("Operable map doors",()=>{
  it("persists explicit door state separately from disclosure and filters public state",async()=>{
   const map=validateMap(await source());let s=initialMapState(scope,map);
   s=reduceMapState(s,map,{kind:"set-door",doorId:"gallery-door",open:true});expect(s.openDoors).toEqual(["gallery-door"]);
   s=reduceMapState(s,map,{kind:"reveal",floorId:"ground",regionId:"hall"});s=reduceMapState(s,map,{kind:"blackout",value:false});expect(projectMap(map,s).shapes.some(x=>x.kind==="door")).toBe(false);
   s=reduceMapState(s,map,{kind:"reveal",floorId:"ground",regionId:"gallery"});const open=projectMap(map,s);expect(open.shapes.find(x=>x.kind==="door")?.doorOpen).toBe(true);expect(JSON.stringify(open)).not.toContain("gallery-door");expect(validateProjectionDTO(open)).toEqual(open);
   s=reduceMapState(s,map,{kind:"set-door",doorId:"gallery-door",open:false});expect(s.openDoors).toBeUndefined();expect(projectMap(map,s).shapes.find(x=>x.kind==="door")?.doorOpen).toBeUndefined();expect(()=>reduceMapState(s,map,{kind:"set-door",doorId:"missing",open:true})).toThrow();
  });
 });
