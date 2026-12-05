// Independent synthetic state/visibility scenario. Source DTO per B contract;
// exact geometry validation is a separate gate.
export const scope={id:"qa-observatory",revision:"r1",mapId:"observatory",sessionId:"qa-session-a"};
export const rectangle=(x,y,width,height)=>({kind:"rectangle",bounds:{x,y,width,height}});
const region=(id,label,x,y,w,h,isolated=false)=>({id,label,geometry:rectangle(x,y,w,h),isolated});
const element=(id,kind,label,regionId,geometry,z,height,material="stone",extra={})=>({id,kind,label,regionId,geometry,z,height,material,...extra});
export function stateMap(){
 return {schemaVersion:1,id:"observatory",title:"QA_B_PRIVATE_METADATA_806",gridMm:1000,floors:[
  {id:"lower",label:"Entry",elevation:0,height:3000,bounds:{x:-1000,y:-1000,width:30000,height:20000},regions:[
   region("hall","Public Hall",0,0,6000,6000),region("QA_B_HIDDEN_ROOM_801","QA_B_PRIVATE_LABEL_802",18000,12000,5000,5000,true)
  ],elements:[
   element("room-public","room","Public hall", "hall",rectangle(0,0,6000,6000),0,3000),
   element("column-public","column","Column","hall",{kind:"circle",center:{x:2000,y:2000},radius:250},0,3000),
   element("QA_B_HIDDEN_DOOR_804","room","QA_B_PRIVATE_ENTITY_803","QA_B_HIDDEN_ROOM_801",rectangle(18000,12000,5000,5000),0,3000)
  ]},
  {id:"upper",label:"QA_B_HIDDEN_FLOOR_805",elevation:3000,height:3000,bounds:{x:0,y:0,width:10000,height:10000},regions:[region("hall","Upper hall",0,0,6000,6000)],elements:[
   element("room-upper","room","Upper hall","hall",rectangle(0,0,6000,6000),3000,3000)
  ]}
 ],connections:[]};
}
export const visibleBounds={x:0,y:0,width:6000,height:6000};
export const stateActions=[
 {kind:"reveal",floorId:"lower",regionId:"hall"},
 {kind:"blackout",value:false},
 {kind:"send",floorId:"lower",camera:null}
];

const line=(x,y,x2,y2)=>({kind:"path",start:{x,y},segments:[{kind:"line",to:{x:x2,y:y2}}],closed:false});
const endpoint=(floorId,regionId,x,y)=>({floorId,regionId,point:{x,y}});
export function fullMap(){
 const map=stateMap(),lower=map.floors[0],upper=map.floors[1];
 lower.regions.push(region("annex","Workshop",6000,0,5000,6000));
 lower.regions[0].locationId="entry-location";
 lower.elements.push(
  element("room-annex","room","Workshop","annex",rectangle(6000,0,5000,6000),0,3000),
  element("wall-host","wall","Straight wall","hall",line(6000,0,6000,6000),0,3000),
  element("door-annex","door","Annex door","hall",line(6000,1000,6000,2000),0,2200,"wood",{host:{wallId:"wall-host",start:1000,end:2000}}),
  element("window-hall","window","Window","hall",line(6000,3500,6000,4500),1000,1000,"glass",{host:{wallId:"wall-host",start:3500,end:4500}}),
  element("curved-wall","wall","Curved boundary","hall",{kind:"arc",start:{x:2000,y:1000},center:{x:1000,y:1000},end:{x:1000,y:2000},clockwise:true},0,3000),
  element("table-work","table","Work table","annex",rectangle(6800,1000,1000,800),0,800,"wood"),
  element("crate-work","crate","Crate","annex",rectangle(8500,1000,700,700),0,700,"wood"),
  element("bed-work","bed","Bed","annex",rectangle(8500,2500,1000,1800),0,500,"wood"),
  element("stairs-up","stairs","Ascending stair","hall",rectangle(3000,3000,2000,1500),0,3000)
 );
 upper.elements.push(element("opening-up","vertical-opening","Stair opening","hall",rectangle(3000,3000,2000,1500),3000,3000));
 map.connections=[
  {id:"connect-annex",kind:"door",from:endpoint("lower","hall",6000,1500),to:endpoint("lower","annex",6000,1500),elementId:"door-annex"},
  {id:"connect-upper",kind:"stairs",from:endpoint("lower","hall",3500,3500),to:endpoint("upper","hall",4500,3500),elementId:"stairs-up"}
 ];
 return map;
}
export function mapMutations(){
 const elementBy=(m,id)=>m.floors.flatMap(f=>f.elements).find(e=>e.id===id);
 return [
 ["unknown-schema",m=>m.schemaVersion=2],
 ["active-map-field",m=>m.svg="<svg onload='alert(1)'/>"],
 ["duplicate-floor",m=>m.floors[1].id="lower"],
 ["overlapping-levels",m=>m.floors[1].elevation=2500],
 ["duplicate-region",m=>m.floors[0].regions[1].id="hall"],
 ["overlap-region",m=>m.floors[0].regions[2].geometry=rectangle(5000,0,5000,6000)],
 ["region-out-of-bounds",m=>m.floors[0].regions[2].geometry=rectangle(28000,0,5000,6000)],
 ["nonfinite-grid",m=>m.gridMm=Infinity],
 ["fractional-floor",m=>m.floors[0].elevation=0.25],
 ["invalid-room-footprint",m=>elementBy(m,"room-public").geometry=rectangle(0,0,5999,6000)],
 ["unsupported-wall-geometry",m=>elementBy(m,"wall-host").geometry=rectangle(5000,0,1000,6000)],
 ["unsupported-bed-geometry",m=>elementBy(m,"bed-work").geometry={kind:"circle",center:{x:9000,y:3000},radius:300}],
 ["outside-region",m=>elementBy(m,"table-work").geometry=rectangle(5900,1000,1000,800)],
 ["solid-overlap",m=>elementBy(m,"crate-work").geometry=rectangle(7000,1000,700,700)],
 ["unknown-material",m=>elementBy(m,"crate-work").material="animated"],
 ["unknown-element-kind",m=>elementBy(m,"crate-work").kind="script"],
 ["active-element-field",m=>elementBy(m,"crate-work").onclick="alert(1)"],
 ["duplicate-element-global",m=>elementBy(m,"room-upper").id="room-public"],
 ["element-vertical-overflow",m=>elementBy(m,"column-public").height=3001],
 ["missing-host",m=>delete elementBy(m,"door-annex").host],
 ["unknown-host",m=>elementBy(m,"door-annex").host.wallId="absent"],
 ["door-host-span",m=>elementBy(m,"door-annex").host.end=6001],
 ["door-geometry-mismatch",m=>elementBy(m,"door-annex").geometry=line(6000,1001,6000,2000)],
 ["door-vertical-overflow",m=>elementBy(m,"door-annex").height=3001],
 ["overlapping-openings",m=>{const e=elementBy(m,"window-hall");e.host.start=1500;e.host.end=2500;e.geometry=line(6000,1500,6000,2500);}],
 ["missing-door-connection",m=>m.connections.shift()],
 ["missing-stair-connection",m=>m.connections.pop()],
 ["missing-upper-aperture",m=>m.floors[1].elements.pop()],
 ["wrong-stair-rise",m=>elementBy(m,"stairs-up").height=2999],
 ["endpoint-outside",m=>m.connections[1].to.point={x:9000,y:9000}],
 ["wrong-connector-kind",m=>m.connections[1].kind="door"],
 ["secret-connected",m=>m.floors[0].regions[2].isolated=true],
 ["unknown-location",m=>m.floors[0].regions[0].locationId="absent"],
 ["element-budget",m=>{const e=elementBy(m,"crate-work");m.floors[0].elements=Array.from({length:4097},(_,i)=>({...e,id:"crate-"+i}));}],
 ["floor-budget",m=>m.floors=Array.from({length:17},(_,i)=>({...m.floors[0],id:"floor-"+i}))]
 ].map(([id,mutate])=>{const map=fullMap();mutate(map);return {id,map};});
}
export function performanceMap(){
 const elements=[element("room-perf","room","Large hall","hall",rectangle(0,0,32000,32000),0,3000)];
 for(let i=0;i<999;i++)elements.push(element("crate-"+i,"crate","Crate "+i,"hall",rectangle((i%32)*1000+100,Math.floor(i/32)*1000+100,700,700),0,700,"wood"));
 return {schemaVersion:1,id:"qa-perf",title:"QA 1000 element hall",gridMm:1000,floors:[{id:"floor",label:"Hall",elevation:0,height:3000,bounds:{x:0,y:0,width:32000,height:32000},regions:[region("hall","Hall",0,0,32000,32000)],elements}],connections:[]};
}
