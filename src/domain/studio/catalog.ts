import {LAYERS,MAP_LIMITS,type MapDocument,type MapElement,type Geometry,type ElementKind} from "../map/contracts.ts";
import {REGISTRY,KINDS,MATERIALS,CONNECTION_KINDS} from "../map/registry.ts";
import {BRIDGE_LIMITS} from "../map/bridge-motion.ts";
import {SECTION_LIMITS} from "../map/physical-section.ts";
import {SOLID_KINDS} from "../map/spatial-volume.ts";
import {INDUSTRIAL_PORT_LIMITS} from "../map/industrial-network.ts";
import {MECHANISM_STATES} from "../map/mechanism-state.ts";
import {ARCANE_LIMITS,ARCANE_MOTIFS,ARCANE_STATES} from "../map/arcane.ts";
import {TERRAIN_SLOPE_LIMITS} from "../map/terrain-slope.ts";
import {BASIN_LIMITS} from "../map/basin.ts";
import {SPIRAL_LIMITS} from "../map/spiral-stair.ts";
import {STAIR_LIMITS} from "../map/stair-flight.ts";
import {FLOOR_PATTERNS,FLOOR_SURFACE_LIMITS} from "../map/floor-surface.ts";
import {MAP_VARIANTS} from "../map/variants.ts";
import {ENTITY_TYPES,SEMANTICS,LIMITS} from "../adventure/contracts.ts";
export const componentRegistry=()=>({schemaVersion:2,acceptedMapSchemas:[1,2],variants:MAP_VARIANTS,floorSurfaces:{patterns:FLOOR_PATTERNS,limits:FLOOR_SURFACE_LIMITS},stairFlight:{kind:"straight",limits:STAIR_LIMITS},stairRoute:{kind:"ordered straight flights and explicit landings",limits:STAIR_LIMITS},spiralStair:{limits:SPIRAL_LIMITS,geometry:"canonical annular footprint",endpoints:"first and last tread centers"},spatialSolids:{kinds:SOLID_KINDS,source:"geometry+z+height",schema:2},physicalSections:SECTION_LIMITS,bridgeMotion:{kinds:["retract","drawbridge","rotate","translate"],planarClearance:"explicit footprint within both connected regions containing conservative continuous sweep; obstacles and other clearances rejected",limits:BRIDGE_LIMITS,default:"deployed",authority:"private map session state"},liftMotion:{initial:"legacy lower or upper, or explicit floor ID",stops:"legacy two-stop or 3–16 explicit vertically aligned landings",multiStop:"liftInitialFloorId plus explicit lift connections from lowest landing; height is cabin height",authority:"private map session state",geometry:"authored full cabin footprint and one containing upper aperture",projection:"local landing cabin or shaft only"},hatchPolicy:{connectionId:"explicit matching stairs, shaft or ramp",initiallyOpen:"boolean",authority:"private map session state",projection:"open or closed only when both endpoint regions disclosed"},arcane:{motifs:ARCANE_MOTIFS,states:ARCANE_STATES,limits:ARCANE_LIMITS,geometry:"decorative terrain/platform or explicit non-solid effect volume",authority:"private map state or bound enum",projection:"public current effect and motif only",simulation:false},terrainSlopes:{limits:TERRAIN_SLOPE_LIMITS,geometry:"explicit planar surface over footprint, z bottom and height rise",contours:"world-space clipped, optional",simulation:false},basins:{limits:BASIN_LIMITS,media:["water","magma"],volume:"z bottom, height maximum depth, optional nested wet profiles",projection:"current wet footprint and surface Z only",authority:"private map session state or bound integer variable"},mechanismStates:{families:MECHANISM_STATES,authority:"private map session state or bound enum",projection:"current state only for disclosed public mechanism",simulation:false},industrialNetwork:{links:"explicit start/end to conduit start/end or named mechanism port (legacy untyped body supported)",ports:{limits:INDUSTRIAL_PORT_LIMITS,coordinates:"absolute XYZ",medium:"pipe/channel/duct/cable",role:"input/output/bidirectional; semantic only"},geometry:"same-floor matching absolute Z and section; explicit aligned lower-to-upper risers with ordered aperture IDs and full-section clearance",projection:"no link identifiers",simulation:false},doorPolicy:{initiallyLocked:"boolean",concealed:"boolean",authority:"private map session state",disclosure:"explicit discovery and both linked regions"},units:"integer millimetres; x right, y down, z up",elements:REGISTRY,layers:LAYERS,materials:MATERIALS,connections:CONNECTION_KINDS,limits:MAP_LIMITS,packageLimits:LIMITS,entityTypes:ENTITY_TYPES,semanticBlocks:SEMANTICS});
const rect=(x:number,y:number,width:number,height:number):Geometry=>({kind:"rectangle",bounds:{x,y,width,height}});
const line=(x:number,y:number,X:number,Y:number):Geometry=>({kind:"path",start:{x,y},segments:[{kind:"line",to:{x:X,y:Y}}],closed:false});
const element=(id:string,kind:ElementKind,geometry:Geometry,regionId="a",z=0,height=1000):MapElement=>({id,kind,label:id,regionId,geometry,z,height,material:"stone"});
export function componentExample(kind:ElementKind):MapDocument{
 if(!KINDS.includes(kind))throw Error("Unknown component");
 const geom=rect(0,0,6000,6000),floor={id:"ground",label:"Ground",elevation:0,height:3000,bounds:{x:-1000,y:-1000,width:14000,height:8000},regions:[{id:"a",label:"Room A",geometry:geom,isolated:true}],elements:[] as MapElement[]};
 const m:MapDocument={schemaVersion:1,id:"example-"+kind,title:"Example "+kind,gridMm:1000,floors:[floor],connections:[]};
 if(kind==="room")floor.elements.push(element("example",kind,geom,"a",0,3000));
 else if(kind==="conduit"){m.schemaVersion=2;floor.elements.push({...element("example",kind,line(1000,1000,5000,1000),"a",800,200),material:"metal",variant:"pipe",thicknessMm:200});}
 else if(kind==="terrain"){m.schemaVersion=2;floor.elements.push({...element("example",kind,rect(1000,1000,3000,3000),"a",0,1),surface:{pattern:"water",moduleMm:900,angleDeg:0}});}
 else if(kind==="mechanism"){m.schemaVersion=2;floor.elements.push({...element("example",kind,rect(2500,2500,1000,1000)),variant:"lever",mechanismPublic:true});}
 else if(kind==="barrier"){m.schemaVersion=2;floor.elements.push({...element("example",kind,line(1000,1000,5000,1000),"a",0,1100),thicknessMm:100,variant:"railing"});}
 else if(kind==="wall")floor.elements.push(element("example",kind,line(0,0,6000,0),"a",0,3000));
 else if(kind==="door"||kind==="window"){
  floor.elements.push(element("host","wall",line(6000,0,6000,6000),"a",0,3000),{...element("example",kind,line(6000,2000,6000,3000),"a",kind==="window"?1500:0,kind==="window"?1000:2200),host:{wallId:"host",start:2000,end:3000}});
  if(kind==="door"){floor.regions[0]!.isolated=false;floor.regions.push({id:"b",label:"Room B",geometry:rect(6000,0,6000,6000),isolated:false});m.connections.push({id:"link",kind:"door",from:{floorId:"ground",regionId:"a",point:{x:6000,y:2500}},to:{floorId:"ground",regionId:"b",point:{x:6000,y:2500}},elementId:"example"});}
 }else if(kind==="bridge"){
  floor.regions[0]!.isolated=false;floor.regions.push({id:"b",label:"Room B",geometry:rect(6000,0,6000,6000),isolated:false});floor.elements.push(element("example",kind,rect(4000,2000,2000,2000)));m.connections.push({id:"link",kind:"bridge",from:{floorId:"ground",regionId:"a",point:{x:5000,y:3000}},to:{floorId:"ground",regionId:"b",point:{x:6000,y:3000}},elementId:"example"});
 }else if(kind==="stairs"||kind==="ramp"||kind==="shaft"||kind==="lift"){
  floor.regions[0]!.isolated=false;const footprint=rect(2000,2000,2000,2000);floor.elements.push(element("example",kind,footprint,"a",0,3000));
  m.floors.push({id:"upper",label:"Upper",elevation:3000,height:3000,bounds:floor.bounds,regions:[{id:"b",label:"Upper room",geometry:geom,isolated:false}],elements:[element("aperture","vertical-opening",footprint,"b",3000,100)]});
  m.connections.push({id:"link",kind,from:{floorId:"ground",regionId:"a",point:{x:3000,y:3000}},to:{floorId:"upper",regionId:"b",point:{x:3000,y:3000}},elementId:"example"});
 }else if(kind==="platform"){m.schemaVersion=2;floor.elements.push({...element("example",kind,rect(1000,1000,3000,3000),"a",1800,200),surface:{pattern:"grating",moduleMm:500,angleDeg:0}});}
 else floor.elements.push(element("example",kind,rect(1000,1000,1500,1000)));
 return m;
}
export function geometryExamples():Record<Geometry["kind"],Geometry>{
 return {rectangle:rect(0,0,6000,6000),circle:{kind:"circle",center:{x:3000,y:3000},radius:2000},polygon:{kind:"polygon",outer:[{x:0,y:0},{x:6000,y:0},{x:4000,y:5000},{x:0,y:6000}],holes:[]},arc:{kind:"arc",start:{x:3000,y:0},center:{x:3000,y:3000},end:{x:6000,y:3000},clockwise:true},path:{kind:"path",start:{x:0,y:0},segments:[{kind:"line",to:{x:3000,y:0}},{kind:"arc",center:{x:3000,y:3000},to:{x:3000,y:6000},clockwise:true},{kind:"line",to:{x:0,y:6000}},{kind:"line",to:{x:0,y:0}}],closed:true}};
}
