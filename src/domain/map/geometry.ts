import {MAP_LIMITS,LAYERS,regionKey,type MapDocument,type MapFloor,type MapElement,type Region,type Endpoint,type Connection,type Geometry,type CompiledFloor,type CompiledElement,type CompiledShape} from "./contracts.ts";
import {obj,array,id,label,integer,bool,choice,point,bounds,unique,insideBounds,envelope,fail} from "./values.ts";
import {REGISTRY,KINDS,MATERIALS,CONNECTION_KINDS} from "./registry.ts";
import {validateVariant} from "./variants.ts";
import {measureHostPath} from "./host-path.ts";
import {validateStairFlight,validateFlightEnvelope,flightGeometry,checkStairBudget,validateStairRoute,validateStairRouteEnvelope,stairEnds} from "./stair-flight.ts";
import {validateDoorPolicy} from "./door-policy.ts";
import {validateThickness} from "./physical-section.ts";
import {isSolidKind,overlapZ} from "./spatial-volume.ts";
import {validateFloorSurface,checkFloorSurfaceBudget} from "./floor-surface.ts";
import {validateDoorSwing} from "./door-swing.ts";
import {geometryValue,compileGeometry,authoredPoints,derivedPoints} from "./curves.ts";
import {newBudget,consume,boxesOverlap,containsPoint,containsLine,overlapArea2,outsideArea2,equal,pointOnSegment,filledArea2,type WorkBudget} from "./kernel.ts";
type FloorData={floor:MapFloor;regions:Map<string,CompiledShape>;elements:Map<string,CompiledShape>};
interface Prepared {map:MapDocument;floors:Map<string,FloorData>}
const prepared=new WeakMap<MapDocument,Prepared>();
function deepFreeze<T>(x:T):T{if(x&&typeof x==="object"&&!Object.isFrozen(x)){for(const v of Object.values(x))deepFreeze(v);Object.freeze(x);}return x;}
function optionalLocation(o:Record<string,unknown>,p:string,locations?:ReadonlySet<string>){if(!Object.hasOwn(o,"locationId"))return {};const locationId=id(o.locationId,p+"/locationId");if(locations&&!locations.has(locationId))fail(p+"/locationId","Unknown location entity");return {locationId};}
function endpoint(v:unknown,p:string):Endpoint{const o=obj(v,["floorId","regionId","point"],p);return {floorId:id(o.floorId,p+"/floorId"),regionId:id(o.regionId,p+"/regionId"),point:point(o.point,p+"/point")};}
function element(v:unknown,p:string,locations?:ReadonlySet<string>):MapElement{const o=obj(v,["id","kind","label","regionId","geometry","z","height","material"],p,["host","locationId","variant","swing","surface","stair","stairRoute","thicknessMm","doorPolicy"]),kind=choice(o.kind,KINDS,p+"/kind");if(kind==="barrier"&&!Object.hasOwn(o,"thicknessMm"))fail(p,"Barrier requires physical thickness");if(Object.hasOwn(o,"stair")&&Object.hasOwn(o,"stairRoute"))fail(p,"Choose either stair or stairRoute");let host:MapElement["host"];if(Object.hasOwn(o,"host")){const h=obj(o.host,["wallId","start","end"],p+"/host");host={wallId:id(h.wallId,p+"/host/wallId"),start:integer(h.start,p+"/host/start",0,3000000),end:integer(h.end,p+"/host/end",1,3000000)};}if((kind==="door"||kind==="window")!==Boolean(host))fail(p+"/host","Host required only for door/window");return {id:id(o.id,p+"/id"),kind,label:label(o.label,p+"/label"),regionId:id(o.regionId,p+"/regionId"),geometry:geometryValue(o.geometry,p+"/geometry"),z:integer(o.z,p+"/z"),height:integer(o.height,p+"/height",1,MAP_LIMITS.coordinate),material:choice(o.material,MATERIALS,p+"/material"),...(Object.hasOwn(o,"variant")?{variant:validateVariant(kind,o.variant,p+"/variant")} : {}),...(Object.hasOwn(o,"swing")?{swing:validateDoorSwing(kind,choice(o.material,MATERIALS,p+"/material"),Object.hasOwn(o,"variant")?validateVariant(kind,o.variant,p+"/variant"):undefined,o.swing,p+"/swing")} : {}),...(Object.hasOwn(o,"surface")?{surface:validateFloorSurface(kind,o.surface,p+"/surface")} : {}),...(Object.hasOwn(o,"stair")?{stair:validateStairFlight(kind,o.stair,p+"/stair")} : {}),...(Object.hasOwn(o,"stairRoute")?{stairRoute:validateStairRoute(kind,o.stairRoute,p+"/stairRoute")} : {}),...(Object.hasOwn(o,"thicknessMm")?{thicknessMm:validateThickness(kind,o.thicknessMm,p+"/thicknessMm")} : {}),...(Object.hasOwn(o,"doorPolicy")?{doorPolicy:validateDoorPolicy(kind,choice(o.material,MATERIALS,p+"/material"),Object.hasOwn(o,"variant")?validateVariant(kind,o.variant,p+"/variant"):undefined,o.doorPolicy,p+"/doorPolicy")} : {}),...(host?{host}:{}),...optionalLocation(o,p,locations)};}
function region(v:unknown,p:string,locations?:ReadonlySet<string>):Region{const o=obj(v,["id","label","geometry","isolated"],p,["locationId"]);return {id:id(o.id,p+"/id"),label:label(o.label,p+"/label"),geometry:geometryValue(o.geometry,p+"/geometry"),isolated:bool(o.isolated,p+"/isolated"),...optionalLocation(o,p,locations)};}
// Only canonical compiled, simple, closed four-corner rectangles with no holes qualify.
function axisRectangle(s:CompiledShape){const b=s.bounds;return s.closed&&s.holes.length===0&&s.outer.length===4&&b.width>0&&b.height>0&&s.outer.every(p=>(p.x===b.x||p.x===b.x+b.width)&&(p.y===b.y||p.y===b.y+b.height));}
function contains(container:CompiledShape,shape:CompiledShape,budget:WorkBudget):boolean{
 if(!insideBounds(container.bounds,shape.bounds))return false;
 // Convex axis-aligned rectangle: envelope inclusion proves every point/edge/interior.
 // General polygons, holes and curves still use exact original kernel checks.
 if(axisRectangle(container)){consume(budget,derivedPoints(shape));return true;}
 // Exact boundary and containment checks complement integer clipping's rounded intersections.
 for(const ring of [shape.outer,...shape.holes])for(let i=0;i<ring.length-(shape.closed?0:1);i++){consume(budget,container.outer.length+container.holes.reduce((n,h)=>n+h.length,0));if(!containsLine(container,ring[i]!,ring[(i+1)%ring.length]!))return false;}
 return !shape.closed||outsideArea2(shape,container,budget)===0;
}
function noOverlap<T>(items:{value:T;shape:CompiledShape}[],p:string,budget:WorkBudget,mayOverlap:(a:T,b:T)=>boolean=()=>true){
 if(items.length<2)return;
 // Choose the sweep with the lower total active interval density. This avoids
 // quadratic scans of tall corridors or aligned rows while retaining bounded work.
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,sumX=0,sumY=0;
 for(const {shape:{bounds:b}} of items){minX=Math.min(minX,b.x);minY=Math.min(minY,b.y);maxX=Math.max(maxX,b.x+b.width);maxY=Math.max(maxY,b.y+b.height);sumX+=b.width;sumY+=b.height;}
 const axis=sumX/Math.max(1,maxX-minX)<=sumY/Math.max(1,maxY-minY)?"x":"y",extent=axis==="x"?"width":"height";
 const sorted=[...items].sort((a,b)=>a.shape.bounds[axis]-b.shape.bounds[axis]);
 for(let i=0;i<sorted.length;i++){const a=sorted[i]!;for(let j=i+1;j<sorted.length;j++){const b=sorted[j]!;consume(budget);if(b.shape.bounds[axis]>=a.shape.bounds[axis]+a.shape.bounds[extent])break;if(mayOverlap(a.value,b.value)&&boxesOverlap(a.shape.bounds,b.shape.bounds)&&(axisRectangle(a.shape)&&axisRectangle(b.shape)||overlapArea2(a.shape,b.shape,budget)>0))fail(p,"Unintended positive-area overlap");}}
}
function hostLine(e:MapElement,wall:MapElement,shapes:Map<string,CompiledShape>,p:string,budget:WorkBudget,cache:Map<string,ReturnType<typeof measureHostPath>>){
 const w=shapes.get(wall.id)!,d=shapes.get(e.id)!,h=e.host!;
 if(e.geometry.kind!=="path"||e.geometry.closed||e.geometry.segments.some(s=>s.kind!=="line"))fail(p,"Opening must be the canonical directed host subchain");
 if(h.start>=h.end||e.z<wall.z||e.z+e.height>wall.z+wall.height||e.regionId!==wall.regionId)fail(p,"Opening outside host span, vertical extent or region");
 let host=cache.get(wall.id);if(!host){host=measureHostPath(w,p,budget);cache.set(wall.id,host);}
 const cut=host.slice(host.at(h.start),host.at(h.end));if(cut.length<2||cut.length!==d.outer.length)fail(p,"Opening geometry differs from host interval");
 if(!cut.every((q,i)=>equal(q,d.outer[i]!))&&!cut.every((q,i)=>equal(q,d.outer[d.outer.length-1-i]!)))fail(p,"Opening geometry differs from host interval");
}
const sourcePointCount=(g:Geometry)=>authoredPoints(g);
export function validateMap(value:unknown,path="map",locations?:ReadonlySet<string>):MapDocument{
 if(value&&typeof value==="object"&&!locations){const cached=prepared.get(value as MapDocument);if(cached)return cached.map;}
 const o=obj(value,["schemaVersion","id","title","gridMm","floors","connections"],path);if(o.schemaVersion!==1&&o.schemaVersion!==2)fail(path+"/schemaVersion","Unsupported map schema");const schemaVersion=o.schemaVersion as 1|2;
 const budget=newBudget();let count=0,sourcePoints=0,compiledPoints=0;const data=new Map<string,FloorData>();
 const compile=(g:Geometry,p:string)=>{sourcePoints+=sourcePointCount(g);if(sourcePoints>MAP_LIMITS.points)fail(p,"Authored point budget exceeded");const s=compileGeometry(g,p,budget);compiledPoints+=derivedPoints(s);if(compiledPoints>MAP_LIMITS.derived)fail(p,"Derived point budget exceeded");return s;};
 const floors=array(o.floors,path+"/floors",MAP_LIMITS.floors,1).map((value,index):MapFloor=>{
  const f=obj(value,["id","label","elevation","height","bounds","regions","elements"],path+"/floors/"+index),fid=id(f.id,path+"/floor/id"),p=path+"/floor/"+fid;
  if(data.has(fid))fail(p,"Duplicate floor");const elevation=integer(f.elevation,p+"/elevation"),height=integer(f.height,p+"/height",1,MAP_LIMITS.coordinate),box=bounds(f.bounds,p+"/bounds");if(elevation+height>MAP_LIMITS.coordinate)fail(p,"Floor elevation extent outside bounds");
  const regions=array(f.regions,p+"/regions",MAP_LIMITS.elements,1).map((v,i)=>region(v,p+"/regions/"+i,locations));const elements=array(f.elements,p+"/elements",MAP_LIMITS.elements).map((v,i)=>element(v,p+"/elements/"+i,locations));
  count+=regions.length+elements.length;if(count>MAP_LIMITS.elements)fail(p,"Map element/region budget exceeded");unique(regions,r=>r.id,p+"/regions");unique(elements,e=>e.id,p+"/elements");
  const rs=new Map<string,CompiledShape>(),es=new Map<string,CompiledShape>();
  for(const reg of regions){const s=compile(reg.geometry,p+"/region/"+reg.id);if(!s.closed||!insideBounds(box,s.bounds))fail(p+"/region/"+reg.id,"Region must be closed and within floor");rs.set(reg.id,s);}
  noOverlap(regions.map(value=>({value,shape:rs.get(value.id)!})),p+"/regions",budget);
  const elementsById=new Map(elements.map(e=>[e.id,e]));
  for(const e of elements){const ep=p+"/element/"+e.id,s=compile(e.geometry,ep),entry=REGISTRY[e.kind],reg=rs.get(e.regionId);if(!reg||s.closed!==entry.closed||!entry.geometries.includes(e.geometry.kind))fail(ep,"Invalid registry geometry or region");if(!contains(reg,s,budget))fail(ep,"Element outside assigned region");if(e.z<elevation||e.z+e.height>elevation+height)fail(ep,"Element outside floor vertical extent");if(e.kind==="room"&&(outsideArea2(reg,s,budget)>0||filledArea2(reg)!==filledArea2(s)))fail(ep,"Room footprint must equal assigned region");if(e.stair){validateFlightEnvelope(e.stair,s,ep+"/stair");const flight=compileGeometry({kind:"polygon",outer:flightGeometry(e.stair).outer,holes:[]},ep+"/stair",budget);if(!contains(s,flight,budget))fail(ep+"/stair","Flight must fit the authored stair footprint");}if(e.stairRoute){const route=e.stairRoute,rp=ep+"/stairRoute";validateStairRouteEnvelope(route,s,rp);if(route.flights.reduce((n,f)=>n+f.riseMm,0)!==e.height)fail(rp,"Flight rises must sum to connector height");const flights=route.flights.map((f,i)=>compile({kind:"polygon",outer:flightGeometry(f).outer,holes:[]},rp+"/flight/"+i)),landings=route.landings.map((l,i)=>compile({kind:"polygon",outer:l.outer,holes:[]},rp+"/landing/"+i)),parts=[...flights,...landings];for(const part of parts)if(!contains(s,part,budget))fail(rp,"Flight or landing outside authored footprint");noOverlap(parts.map((shape,i)=>({value:i,shape})),rp,budget);if(parts.reduce((n,part)=>n+filledArea2(part),0)!==filledArea2(s))fail(rp,"Stair footprint must equal the union of flights and landings");for(let i=0;i<landings.length;i++){const a=flightGeometry(route.flights[i]!).outer,b=flightGeometry(route.flights[i+1]!).outer,l=landings[i]!;if(!containsLine(l,a[1]!,a[2]!)||!containsLine(l,b[0]!,b[3]!))fail(rp+"/landing/"+i,"Landing must meet full exit and entrance edges of consecutive flights");}}es.set(e.id,s);}
  checkFloorSurfaceBudget(elements.map(e=>e.surface),p+"/surface");checkStairBudget(elements.map(e=>e.stairRoute??e.stair),p+"/stairs");
  const roomIds=elements.filter(e=>e.kind==="room").map(e=>e.regionId);if(new Set(roomIds).size!==roomIds.length)fail(p,"Duplicate room for region");
  // Schema 2 solid footprints are occupied extrusions; Z-separated objects may overlap in XY.
  // Region and floor overlap rules remain unchanged. Legacy schema 1 keeps its planar restriction.
  for(const reg of regions)noOverlap(elements.filter(e=>e.regionId===reg.id&&isSolidKind(e.kind)).map(value=>({value,shape:es.get(value.id)!})),p+"/region/"+reg.id+"/solid-footprints",budget,(a,b)=>schemaVersion===1||overlapZ(a,b));
  const openings=new Map<string,MapElement[]>(),hostMeasures=new Map<string,ReturnType<typeof measureHostPath>>();for(const e of elements)if(e.host){const wall=elementsById.get(e.host.wallId);if(!wall||wall.kind!=="wall")fail(p+"/element/"+e.id,"Unknown host wall");if(schemaVersion===1&&(wall.geometry.kind!=="path"||wall.geometry.segments.length!==1||wall.geometry.segments[0]?.kind!=="line"))fail(p+"/element/"+e.id,"Map schema 1 requires a single straight host wall");hostLine(e,wall,es,p+"/element/"+e.id,budget,hostMeasures);const list=openings.get(wall.id)??[];list.push(e);openings.set(wall.id,list);}
  for(const [wall,open] of openings){open.sort((a,b)=>a.host!.start-b.host!.start);for(let i=1;i<open.length;i++)if(open[i]!.host!.start<open[i-1]!.host!.end)fail(p+"/wall/"+wall,"Overlapping host openings");}
  const floor={id:fid,label:label(f.label,p+"/label"),elevation,height,bounds:box,regions,elements};data.set(fid,{floor,regions:rs,elements:es});return floor;
 });
 unique(floors,f=>String(f.elevation),path+"/floor-elevations");
 for(let i=0;i<floors.length;i++)for(let j=i+1;j<floors.length;j++){const a=floors[i]!,b=floors[j]!;if(a.elevation<b.elevation+b.height&&b.elevation<a.elevation+a.height&&boxesOverlap(a.bounds,b.bounds))fail(path+"/floors","Overlapping floor vertical extents");}
 const allIds=floors.flatMap(f=>f.elements.map(e=>e.id));if(new Set(allIds).size!==allIds.length)fail(path+"/elements","Element IDs must be map-global");
 const connections=array(o.connections,path+"/connections",MAP_LIMITS.elements).map((value,i):Connection=>{const p=path+"/connections/"+i,c=obj(value,["id","kind","from","to","elementId"],p);return {id:id(c.id,p+"/id"),kind:choice(c.kind,CONNECTION_KINDS,p+"/kind"),from:endpoint(c.from,p+"/from"),to:endpoint(c.to,p+"/to"),elementId:id(c.elementId,p+"/elementId")};});unique(connections,c=>c.id,path+"/connections");unique(connections,c=>c.elementId,path+"/connections/elements");
 const adjacency=new Map<string,Set<string>>(),connectedElements=new Set<string>();
 const lookup=(e:Endpoint,p:string)=>{const f=data.get(e.floorId),s=f?.regions.get(e.regionId);if(!f||!s||!containsPoint(s,e.point))fail(p,"Endpoint outside referenced region");if(f.floor.regions.find(r=>r.id===e.regionId)?.isolated)fail(p,"Isolated region cannot have connections");return {f,s};};
 for(const c of connections){const p=path+"/connection/"+c.id,a=lookup(c.from,p+"/from"),b=lookup(c.to,p+"/to"),from=regionKey(c.from.floorId,c.from.regionId),to=regionKey(c.to.floorId,c.to.regionId);if(from===to)fail(p,"Connection cannot loop to same region");const e=a.f.floor.elements.find(e=>e.id===c.elementId),s=e&&a.f.elements.get(e.id);if(!e||!s||e.regionId!==c.from.regionId)fail(p,"Connection element must belong to from-region");connectedElements.add(e.id);
  if(c.kind==="door"||c.kind==="passage"||c.kind==="bridge"){if(a.f!==b.f)fail(p,"Horizontal connection crosses floors");if(c.kind==="door"){if(e.kind!=="door"||!s.outer.slice(1).every((q,i)=>{consume(budget,b.s.outer.length+b.s.holes.reduce((n,r)=>n+r.length,0));return containsLine(b.s,s.outer[i]!,q)})||!s.outer.slice(1).some((q,i)=>pointOnSegment(c.from.point,s.outer[i]!,q))||!equal(c.from.point,c.to.point))fail(p,"Door endpoints must share opening point");}else if(c.kind==="passage"){if(e.kind!=="vertical-opening"||!equal(c.from.point,c.to.point)||!containsPoint(s,c.from.point))fail(p,"Passage requires shared explicit aperture");}else if(e.kind!=="bridge"||!containsPoint(s,c.from.point)||!containsPoint(s,c.to.point))fail(p,"Bridge endpoints outside footprint");}
  else {if(e.kind!==c.kind||a.f===b.f||a.f.floor.elevation>=b.f.floor.elevation||!containsPoint(s,c.from.point)||!containsPoint(s,c.to.point))fail(p,"Vertical connector requires ascending distinct floor endpoints inside footprint");const ends=stairEnds(e.stair,e.stairRoute);if(ends&&(!equal(c.from.point,ends.start)||!equal(c.to.point,ends.end)))fail(p,"Stair connection endpoints must match the declared lower and upper flight ends");const rise=b.f.floor.elevation-a.f.floor.elevation;if(e.z!==a.f.floor.elevation||e.height!==rise)fail(p,"Connector height must equal elevation difference");const aperture=b.f.floor.elements.filter(x=>x.kind==="vertical-opening"&&x.regionId===c.to.regionId).some(x=>{const t=b.f.elements.get(x.id)!;return containsPoint(t,c.to.point)&&overlapArea2(s,t,budget)>0;});if(!aperture)fail(p,"Upper endpoint lacks explicit overlapping vertical opening");}
  const x=adjacency.get(from)??new Set<string>();x.add(to);adjacency.set(from,x);const y=adjacency.get(to)??new Set<string>();y.add(from);adjacency.set(to,y);
 }
 for(const f of floors)for(const e of f.elements)if(["door","stairs","ramp","bridge","shaft","lift"].includes(e.kind)&&!connectedElements.has(e.id))fail(path+"/element/"+e.id,"Missing topology connection");
 const reachable=floors.flatMap(f=>f.regions.filter(r=>!r.isolated).map(r=>regionKey(f.id,r.id)));if(reachable.length){const visited=new Set<string>(),queue=[reachable[0]!];for(let i=0;i<queue.length;i++){const k=queue[i]!;if(visited.has(k))continue;visited.add(k);for(const n of adjacency.get(k)??[])if(!visited.has(n))queue.push(n);}if(visited.size!==reachable.length)fail(path+"/connections","Disconnected non-isolated region");}
 if(schemaVersion===1&&floors.some(f=>f.elements.some(e=>e.variant!==undefined||e.swing!==undefined||e.surface!==undefined||e.stair!==undefined||e.stairRoute!==undefined||e.kind==="platform"||e.kind==="barrier"||e.thicknessMm!==undefined||e.doorPolicy!==undefined)))fail(path+"/schemaVersion","Variants, swing, stair flight and floor finish require map schema 2 (also platforms)");
 const map:MapDocument={schemaVersion,id:id(o.id,path+"/id"),title:label(o.title,path+"/title"),gridMm:integer(o.gridMm,path+"/gridMm",100,100000),floors,connections};deepFreeze(map);prepared.set(map,{map,floors:data});return map;
}
function getPrepared(map:MapDocument):Prepared{const validated=validateMap(map);return prepared.get(validated)!;}
export function compileFloor(map:MapDocument,floorId:string,disclosed?:ReadonlySet<string>,discoveredDoors?:ReadonlySet<string>):CompiledFloor{
 const p=getPrepared(map),data=p.floors.get(floorId);if(!data)fail("map/floor","Unknown floor");const f=data.floor;
 const allowed=(regionId:string)=>!disclosed||disclosed.has(regionKey(f.id,regionId));
 const byConnection=disclosed?new Map(p.map.connections.map(c=>[c.elementId,c])):null;
 const canRender=(e:MapElement)=>{if(!allowed(e.regionId))return false;if(!disclosed)return true;if(e.doorPolicy?.concealed&&!discoveredDoors?.has(e.id))return false;const c=byConnection?.get(e.id);return !c||disclosed.has(regionKey(c.from.floorId,c.from.regionId))&&disclosed.has(regionKey(c.to.floorId,c.to.regionId));};
 const visible=f.elements.filter(canRender),out:CompiledElement[]=[],byHost=new Map<string,MapElement[]>();for(const e of visible){if(e.host){const a=byHost.get(e.host.wallId)??[];a.push(e);byHost.set(e.host.wallId,a);}}
 const byId=new Map(f.elements.map(e=>[e.id,e]));
 const emit=(e:MapElement,shape:CompiledShape,derivedId=e.id)=>{const thickness=e.host?byId.get(e.host.wallId)?.thicknessMm:e.thicknessMm;return out.push({id:derivedId,kind:e.kind,layer:LAYERS[e.kind],label:e.label,regionId:e.regionId,shape,material:e.material,...(e.variant?{variant:e.variant}:{}),...(e.swing?{swing:e.swing}:{}),...(e.surface?{surface:e.surface}:{}),...(e.stair?{stair:e.stair}:{}),...(e.stairRoute?{stairRoute:e.stairRoute}:{}),...(p.map.schemaVersion===2&&isSolidKind(e.kind)?{volume:{z:e.z,height:e.height}}:{}),...(thickness!==undefined?{section:{z:e.z,height:e.height,thicknessMm:thickness}}:{})});};
 const cutBudget=newBudget();
 for(const e of visible){const shape=data.elements.get(e.id)!;const openings=e.kind==="wall"?(byHost.get(e.id)??[]).sort((a,b)=>a.host!.start-b.host!.start):[];if(!openings.length){emit(e,shape);continue;}
  const host=measureHostPath(shape,"map/host/"+e.id,cutBudget);let start=host.first,part=0;
  const cut=(end:ReturnType<typeof host.at>)=>{const points=host.slice(start,end);if(points.length>1)emit(e,{closed:false,outer:points,holes:[],bounds:envelope(points)},e.id+":"+part++);};
  for(const o of openings){cut(host.at(o.host!.start));start=host.at(o.host!.end);}cut(host.last);
 }
 return structuredClone({id:f.id,label:f.label,elevation:f.elevation,bounds:f.bounds,regions:f.regions.filter(r=>allowed(r.id)).map(r=>({id:r.id,label:r.label,shape:data.regions.get(r.id)!})),elements:out});
}
