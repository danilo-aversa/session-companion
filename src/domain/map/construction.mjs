/**
 * Studio E: pure authoring-only recipe expansion. The production facade supplies
 * the existing canonical geometry parser, clipping kernel and validateMap.
 * No IO, randomness, execution of recipe text or mutation of live state.
 */
export const CONSTRUCTION_VERSION=1;
export const CONSTRUCTION_LIMITS=Object.freeze({bytes:4*1024*1024,depth:32,nodes:150000,frames:512,profiles:256,templates:256,dimensions:128,dimensionBindings:2048,assemblies:128,assemblyChildren:128,instances:4096,expressions:8192,points:65536,comparisons:2000000});
export class ConstructionError extends Error{
 constructor(code,path,message){super(path+": "+message);this.name="ConstructionError";this.diagnostic={code,path,message};}
}
const fail=(code,p,m)=>{throw new ConstructionError(code,p,m);};
const own=(o,k)=>Object.hasOwn(o,k);
const valueOr=(o,k,d)=>own(o,k)?o[k]:d;
const plain=(o)=>o!==null&&typeof o==="object"&&!Array.isArray(o)&&(Object.getPrototypeOf(o)===Object.prototype||Object.getPrototypeOf(o)===null);
function fields(v,required,optional,p){
 if(!plain(v))fail("OBJECT",p,"Expected a plain object");
 for(const k of required)if(!own(v,k))fail("MISSING_FIELD",p+"/"+k,"Required field");
 for(const k of Object.keys(v))if(!required.includes(k)&&!optional.includes(k))fail("UNKNOWN_FIELD",p+"/"+k,"Unsupported field");
 return v;
}
function list(v,p,max=CONSTRUCTION_LIMITS.instances,min=0){if(!Array.isArray(v)||v.length<min||v.length>max)fail("COLLECTION_LIMIT",p,"Expected array with "+min+".."+max+" entries");return v;}
function identity(v,p){if(typeof v!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(v))fail("IDENTITY",p,"Invalid stable identifier");return v;}
function int(v,p,min=-1000000,max=1000000){if(!Number.isSafeInteger(v)||v<min||v>max)fail("INTEGER",p,"Expected integer in "+min+".."+max);return v;}
function flag(v,p){if(typeof v!=="boolean")fail("BOOLEAN",p,"Expected boolean");return v;}
function enumeration(v,choices,p){if(!choices.includes(v))fail("ENUM",p,"Expected "+choices.join(", "));return v;}
function xyz(v,p){const a=fields(v,["x","y","z"],[],p);return {x:int(a.x,p+"/x"),y:int(a.y,p+"/y"),z:int(a.z,p+"/z")};}
function xy(v,p){const a=fields(v,["x","y"],[],p);return {x:int(a.x,p+"/x"),y:int(a.y,p+"/y")};}
function text(v,p){if(typeof v!=="string"||!v.trim()||Array.from(v).length>256||/[\u0000-\u001f<>]/.test(v))fail("LABEL",p,"Invalid label");return v;}
function index(items,p,max){const out=new Map();for(const [i,item] of list(items,p,max).entries()){if(!plain(item))fail("OBJECT",p+"/"+i,"Expected object");const key=identity(item.id,p+"/"+i+"/id");if(out.has(key))fail("DUPLICATE_ID",p+"/"+key,"Duplicate identity");out.set(key,item);}return out;}
function checkInput(root){
 const seen=new Set(),stack=[[root,0,"construction"]];let n=0,chars=0;
 while(stack.length){const [v,d,p]=stack.pop();if(++n>CONSTRUCTION_LIMITS.nodes||d>CONSTRUCTION_LIMITS.depth)fail("INPUT_LIMIT",p,"Recipe size or nesting limit exceeded");
  if(typeof v==="string"){chars+=v.length;if(chars>CONSTRUCTION_LIMITS.bytes)fail("INPUT_LIMIT",p,"Recipe string budget exceeded");continue;}if(v===null||typeof v==="boolean"||typeof v==="number"&&Number.isFinite(v))continue;
  if(!Array.isArray(v)&&!plain(v))fail("INPUT",p,"Only JSON data is accepted");
  if(Array.isArray(v)&&v.length!==Object.keys(v).length)fail("INPUT",p,"Sparse arrays or non-JSON array fields are not supported");
  if(seen.has(v))fail("INPUT",p,"Cyclic or aliased object; use JSON values");seen.add(v);
  for(const [k,x] of Object.entries(v)){chars+=k.length;if(chars>CONSTRUCTION_LIMITS.bytes)fail("INPUT_LIMIT",p,"Recipe string budget exceeded");if(k==="__proto__"||k==="constructor"||k==="prototype")fail("INPUT",p+"/"+k,"Reserved key");stack.push([x,d+1,p+"/"+k]);}
 }
}
const clean=n=>Math.abs(n)<1e-10?0:Math.abs(n-1)<1e-10?1:Math.abs(n+1)<1e-10?-1:n;
function angle(v,p){return int(v,p,-360000,360000)/1000*Math.PI/180;}
const I=(z=0)=>({a:1,b:0,c:0,d:1,x:0,y:0,z});
function local(origin,r=0,mirror=false){const c=clean(Math.cos(r)),s=clean(Math.sin(r)),m=mirror?-1:1;return {a:c*m,b:-s,c:s*m,d:c,x:origin.x,y:origin.y,z:origin.z};}
function combine(a,b){return {a:clean(a.a*b.a+a.b*b.c),b:clean(a.a*b.b+a.b*b.d),c:clean(a.c*b.a+a.d*b.c),d:clean(a.c*b.b+a.d*b.d),x:a.x+a.a*b.x+a.b*b.y,y:a.y+a.c*b.x+a.d*b.y,z:a.z+b.z};}
function round(n,p){return int(Math.round(n),p);}
function apply(f,p,path){return {x:round(f.x+f.a*p.x+f.b*p.y,path+"/x"),y:round(f.y+f.c*p.x+f.d*p.y,path+"/y")};}
const mirrored=f=>f.a*f.d-f.b*f.c<0;
const rectRing=b=>[{x:b.x,y:b.y},{x:b.x+b.width,y:b.y},{x:b.x+b.width,y:b.y+b.height},{x:b.x,y:b.y+b.height}];
function reversedPath(g){const starts=[g.start,...g.segments.map(s=>s.to)];return {...g,start:starts.at(-1),segments:g.segments.map((s,i)=>s.kind==="cubic"?{...s,to:starts[i],control1:s.control2,control2:s.control1}:s.kind==="arc"?{...s,to:starts[i],clockwise:!s.clockwise}:{...s,to:starts[i]}).reverse()};}
function transform(g,f,p){
 const pt=v=>apply(f,v,p),rev=mirrored(f),ring=r=>{const a=r.map(pt);return rev?a.reverse():a;};
 switch(g.kind){
 case "rectangle":{const a=ring(rectRing(g.bounds));if((f.a===0||f.b===0)&&(f.c===0||f.d===0)){const xs=a.map(q=>q.x),ys=a.map(q=>q.y),x=Math.min(...xs),y=Math.min(...ys);return {kind:"rectangle",bounds:{x,y,width:Math.max(...xs)-x,height:Math.max(...ys)-y}};}return {kind:"polygon",outer:a,holes:[]};}
 case "polygon":return {kind:"polygon",outer:ring(g.outer),holes:g.holes.map(ring)};
 case "circle":return {...g,center:pt(g.center)};
 case "arc":return {...g,start:pt(g.start),center:pt(g.center),end:pt(g.end),clockwise:rev?!g.clockwise:g.clockwise};
 case "path":{const result={...g,start:pt(g.start),segments:g.segments.map(s=>s.kind==="line"?{kind:s.kind,to:pt(s.to)}:s.kind==="quadratic"?{kind:s.kind,to:pt(s.to),control:pt(s.control)}:s.kind==="cubic"?{kind:s.kind,to:pt(s.to),control1:pt(s.control1),control2:pt(s.control2)}:{kind:s.kind,to:pt(s.to),center:pt(s.center),clockwise:rev?!s.clockwise:s.clockwise})};return rev&&g.closed?reversedPath(result):result;}
 default:fail("GEOMETRY",p,"Unsupported canonical geometry");
 }
}
const line=(a,b)=>({kind:"path",start:a,segments:[{kind:"line",to:b}],closed:false});
const singleLine=g=>g.kind==="path"&&!g.closed&&g.segments.length===1&&g.segments[0].kind==="line"?[g.start,g.segments[0].to]:null;
const eq=(a,b)=>a.x===b.x&&a.y===b.y;
const stableSort=(a,b)=>a<b?-1:a>b?1:0;
// An explicit local segment describes an intentional architectural edge,
// not a transient index in a clipped or reordered world polygon.
function boundaryRings(g,path){
 if(g.kind==="rectangle")return [rectRing(g.bounds)];
 if(g.kind==="polygon")return [g.outer,...g.holes];
 fail("PERIMETER",path,"Explicit perimeter selection requires a rectangle or polygon");
}
function segmentOnRing(a,b,ring,charge){
 if(eq(a,b))return false;
 const dx=b.x-a.x,dy=b.y-a.y,axis=Math.abs(dx)>=Math.abs(dy)?"x":"y",lo=Math.min(a[axis],b[axis]),hi=Math.max(a[axis],b[axis]);
 const collinear=q=>dx*(q.y-a.y)===dy*(q.x-a.x);
 const spans=[];
 for(let i=0;i<ring.length;i++){charge?.();const u=ring[i],v=ring[(i+1)%ring.length];if(!collinear(u)||!collinear(v))continue;const l=Math.max(lo,Math.min(u[axis],v[axis])),h=Math.min(hi,Math.max(u[axis],v[axis]));if(h>l)spans.push([l,h]);}
 spans.sort((a,b)=>a[0]-b[0]);let end=lo;for(const [l,h] of spans){if(l>end)return false;end=Math.max(end,h);if(end>=hi)return true;}return false;
}
function edgeSelection(g,edge,path,charge){
 const rings=boundaryRings(g,path),ring=rings[int(valueOr(edge,"ring",0),path+"/ring",0,rings.length-1)];
 if(own(edge,"segment")){
  const s=fields(edge.segment,["start","end"],[],path+"/segment"),a=xy(s.start,path+"/segment/start"),b=xy(s.end,path+"/segment/end");
  if(!segmentOnRing(a,b,ring,charge))fail("BOUNDARY_SEGMENT",path,"Explicit segment is not on the selected region boundary");
  return [a,b];
 }
 const n=int(edge.index,path+"/index",0,ring.length-1);return [ring[n],ring[(n+1)%ring.length]];
}

const gcd=(a,b)=>{a=Math.abs(a);b=Math.abs(b);while(b){const r=a%b;a=b;b=r;}return a;};
function openingPoint(a,b){if(a.x>b.x||a.x===b.x&&a.y>b.y)[a,b]=[b,a];const dx=b.x-a.x,dy=b.y-a.y,n=gcd(dx,dy);if(!n)return a;const t=Math.floor(n/2);return {x:a.x+dx/n*t,y:a.y+dy/n*t};}
function keys(v,p){const a=list(v,p,CONSTRUCTION_LIMITS.instances,1).map((x,i)=>identity(x,p+"/"+i));if(new Set(a).size!==a.length)fail("DUPLICATE_ID",p,"Duplicate repeat key");if(a.some(k=>k.includes("--")))fail("IDENTITY",p,"Repeat keys cannot contain reserved -- separator");return a;}
function repetitions(v,p,resolveGuide){
 if(v===undefined)return [{key:null,m:I()}];
 if(!plain(v))fail("OBJECT",p,"Expected repeat object");
 const origin={x:0,y:0,z:0};
 if(v.kind==="linear"){fields(v,["kind","keys","step"],[],p);const s=xyz(v.step,p+"/step");return keys(v.keys,p+"/keys").map((key,i)=>({key,m:local({x:s.x*i,y:s.y*i,z:s.z*i})}));}
 if(v.kind==="radial"){fields(v,["kind","keys","radiusMm","startMilliDeg","stepMilliDeg"],["orientation"],p);const radius=int(v.radiusMm,p+"/radiusMm",1),start=angle(v.startMilliDeg,p+"/startMilliDeg"),step=angle(v.stepMilliDeg,p+"/stepMilliDeg"),ori=enumeration(valueOr(v,"orientation","fixed"),["fixed","radial","tangent"],p+"/orientation");return keys(v.keys,p+"/keys").map((key,i)=>{const a=start+i*step;return {key,m:local({...origin,x:radius*Math.cos(a),y:radius*Math.sin(a)},ori==="fixed"?0:a+(ori==="tangent"?Math.PI/2:0))};});}
 if(v.kind==="path"){fields(v,["kind","guide","stations"],[],p);const guide=resolveGuide(v.guide,p+"/guide"),a=list(v.stations,p+"/stations",CONSTRUCTION_LIMITS.instances,1),names=keys(a.map((x,i)=>fields(x,["key","distanceMm"],["from","orient","offsetMm"],p+"/stations/"+i).key),p+"/keys");return a.map((x,i)=>({key:names[i],m:pathTransform(guide,x,p+"/stations/"+i)}));}
 if(v.kind==="placements"){fields(v,["kind","instances"],[],p);const a=list(v.instances,p+"/instances",CONSTRUCTION_LIMITS.instances,1);const names=keys(a.map((x,i)=>fields(x,["key","origin"],["rotateMilliDeg","mirrorX"],p+"/instances/"+i).key),p+"/keys");return a.map((x,i)=>({key:names[i],m:local(xyz(x.origin,p+"/instances/"+i+"/origin"),own(x,"rotateMilliDeg")?angle(x.rotateMilliDeg,p+"/instances/"+i+"/rotateMilliDeg"):0,own(x,"mirrorX")?flag(x.mirrorX,p+"/instances/"+i+"/mirrorX"):false)}));}
 if(v.kind==="matrix"){fields(v,["kind","rows","columns","rowStep","columnStep"],[],p);const r=keys(v.rows,p+"/rows"),c=keys(v.columns,p+"/columns"),rs=xyz(v.rowStep,p+"/rowStep"),cs=xyz(v.columnStep,p+"/columnStep");if(r.length*c.length>CONSTRUCTION_LIMITS.instances)fail("INSTANCE_LIMIT",p,"Matrix expansion exceeds budget");return r.flatMap((rk,i)=>c.map((ck,j)=>({key:rk+"--"+ck,m:local({x:rs.x*i+cs.x*j,y:rs.y*i+cs.y*j,z:rs.z*i+cs.z*j})}))); }
 fail("REPEAT",p,"Unsupported repeat kind");
}
// Path measurement uses the canonical kernel's tessellated points, not a second
// curve flattener. Distances on curved guides are consequently approximate.
export function measureConstructionPath(shape,ring,reverse,path="construction/path",charge=()=>{}){
 if(!shape||!Array.isArray(shape.outer)||!Array.isArray(shape.holes))fail("PATH_GEOMETRY",path,"Compiled shape required");
 if(!shape.closed&&ring!==0)fail("PATH_RING",path,"Open path has only its outer chain");
 const points=ring===0?shape.outer:shape.holes[ring-1];
 if(!points||points.length<2)fail("PATH_RING",path,"Unknown or degenerate guide ring");
 const ordered=reverse?(shape.closed?[points[0],...points.slice(1).reverse()]:[...points].reverse()):points;
 const count=shape.closed?ordered.length:ordered.length-1,edges=[];let total=0;
 for(let i=0;i<count;i++){
  charge();const a=ordered[i],b=ordered[(i+1)%ordered.length],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
  if(!Number.isFinite(len)||len<=0)fail("PATH_GEOMETRY",path,"Degenerate guide segment");
  const start=total;total+=len;edges.push({a,dx,dy,len,start,end:total});
 }
 if(!Number.isFinite(total)||total<=0)fail("PATH_GEOMETRY",path,"Degenerate guide");
 return {lengthMm:total,at(distance,from="start",stationPath=path){
  const n=int(distance,stationPath+"/distanceMm",0,3000000),dir=enumeration(from,["start","end"],stationPath+"/from");
  if(n>total+1e-8)fail("PATH_DISTANCE",stationPath,"Distance exceeds measured guide length "+total.toFixed(3)+" mm");
  const d=Math.min(total,Math.max(0,dir==="end"?total-n:n));
  // At interior vertices choose the following edge. The terminal point has the
  // final edge's tangent. No snapping, averaged normals, or implicit path extension.
  let lo=0,hi=edges.length-1;while(lo<hi){charge();const mid=(lo+hi)>>1;if(d>=edges[mid].end)lo=mid+1;else hi=mid;}
  const e=edges[lo],t=(d-e.start)/e.len;return {x:e.a.x+t*e.dx,y:e.a.y+t*e.dy,angle:Math.atan2(e.dy,e.dx)};
 }};
}
function pathTransform(guide,station,path){
 const from=enumeration(valueOr(station,"from","start"),["start","end"],path+"/from"),p=guide.at(station.distanceMm,from,path),orient=enumeration(valueOr(station,"orient","tangent"),["frame","tangent","normal"],path+"/orient"),offset=int(valueOr(station,"offsetMm",0),path+"/offsetMm",-100000,100000);
 return local({x:p.x-offset*Math.sin(p.angle),y:p.y+offset*Math.cos(p.angle),z:0},orient==="frame"?0:p.angle+(orient==="normal"?Math.PI/2:0));
}

const authoredCount=g=>g.kind==="polygon"?g.outer.length+g.holes.reduce((n,r)=>n+r.length,0):g.kind==="path"?1+g.segments.reduce((n,s)=>n+(s.kind==="cubic"?3:s.kind==="line"?1:2),0):g.kind==="rectangle"?4:g.kind==="arc"?3:1;
const ELEM_FIELDS=["id","kind","label","regionId","geometry","z","height","material","variant","locationId","frame","repeat","host","reverse","swing","surface","stair","stairRoute","spiralStair","thicknessMm","doorPolicy","bridgeMotion","bridgeClearance","mechanismPublic","mechanismInitial","liftInitial","liftInitialFloorId","hatchPolicy","conduitLinks","basin","mechanismPorts","terrainSlope","arcaneMotif","arcaneEffect"];
const PROTO_FIELDS=["kind","geometry","z","height","material","variant","surface","thicknessMm","mechanismPublic","mechanismPorts","mechanismInitial","arcaneMotif","arcaneEffect"];
const optionalCopy=(o,ks)=>Object.fromEntries(ks.filter(k=>own(o,k)).map(k=>[k,o[k]]));
// Parameter bindings are scalar and point only to a fixed list of declared
// primitive fields. No executable expressions, arbitrary paths or dynamic keys.
const PARAM_TARGETS=new Set(["z","height","material","variant","geometry.radius","geometry.center.x","geometry.center.y","geometry.bounds.x","geometry.bounds.y","geometry.bounds.width","geometry.bounds.height"]);
function getTarget(element,target,path){let v=element;for(const k of target.split(".")){if(!plain(v)||!own(v,k))fail("PARAMETER_TARGET",path,"Target must be present in the primitive prototype: "+target);v=v[k];}return v;}
function setTarget(element,target,value){const parts=target.split("."),last=parts.pop();let v=element;for(const k of parts)v=v[k];v[last]=value;}
function parameterValue(def,value,path){
 if(def.kind==="integer")return int(value,path,def.min,def.max);
 return enumeration(value,def.values,path);
}
function parameters(template,path){
 const defs=index(valueOr(template,"parameters",[]),path+"/parameters",32),targets=new Set();
 for(const [key,d] of defs){
  const pp=path+"/parameters/"+key;fields(d,["id","kind","target","default"],["min","max","values"],pp);
  if(!PARAM_TARGETS.has(d.target)||targets.has(d.target))fail("PARAMETER_TARGET",pp,"Unsupported or duplicate scalar binding");
  targets.add(d.target);
  const original=getTarget(template.element,d.target,pp);
  if(d.target==="material"||d.target==="variant"){
   if(d.kind!=="enum"||own(d,"min")||own(d,"max")||!own(d,"values"))fail("PARAMETER_KIND",pp,"Material/variant requires enum values");
   const values=list(d.values,pp+"/values",32,1);if(values.some(x=>typeof x!=="string"||!x.length||x.length>64)||new Set(values).size!==values.length)fail("PARAMETER_KIND",pp,"Expected distinct enum strings");
  }else{
   if(d.kind!=="integer"||own(d,"values")||!own(d,"min")||!own(d,"max"))fail("PARAMETER_KIND",pp,"Numeric field requires integer min/max");
   int(d.min,pp+"/min",-1000000,2000000);int(d.max,pp+"/max",d.min,2000000);
  }
  if(parameterValue(d,d.default,pp+"/default")!==original)fail("PARAMETER_DEFAULT",pp,"Default must equal the explicit prototype value");
 }
 return defs;
}
function instantiate(template,defs,instance,path){
 const values=fields(valueOr(instance,"values",{}),[],[...defs.keys()],path+"/values"),over=fields(valueOr(instance,"overrides",{}),[],PROTO_FIELDS.filter(k=>k!=="kind"),path+"/overrides");
 const element=JSON.parse(JSON.stringify(template.element));
 for(const [key,d] of defs){if(own(over,d.target.split(".")[0]))fail("PARAMETER_OVERRIDE",path,"Override conflicts with bound parameter "+key);setTarget(element,d.target,parameterValue(d,valueOr(values,key,d.default),path+"/values/"+key));}
 return {...element,...over,id:instance.id,label:instance.label,regionId:instance.regionId,...optionalCopy(instance,["frame","repeat","locationId"])};
}

// A bounded assembly groups explicit version-pinned element templates.
// No automatic regions, connections, openings, nested expansion or code execution.
const assemblyId=(v,p)=>{const k=identity(v,p);if(k.includes("--"))fail("IDENTITY",p,"Assembly identifiers cannot contain --");return k;};
function transformFields(v,path){
 return local(xyz(v.origin,path+"/origin"),own(v,"rotateMilliDeg")?angle(v.rotateMilliDeg,path+"/rotateMilliDeg"):0,own(v,"mirrorX")?flag(v.mirrorX,path+"/mirrorX"):false);
}
function getTemplate(templates,raw,path){
 const t=templates.get(identity(raw.template,path+"/template"));
 if(!t||t.version!==raw.version)fail("TEMPLATE_VERSION",path,"Unknown template/version");return t;
}
function mergeChild(child,override,path){
 // Values and allowed overrides may be amended individually, without replacing identity.
 const a=fields(override,[],["values","overrides","label","origin","rotateMilliDeg","mirrorX","locationId"],path);
 const o={...child,...optionalCopy(a,["label","origin","rotateMilliDeg","mirrorX","locationId"])};
 if(own(a,"values"))o.values={...valueOr(child,"values",{}),...fields(a.values,[],Object.keys(a.values??{}),path+"/values")};
 if(own(a,"overrides"))o.overrides={...valueOr(child,"overrides",{}),...fields(a.overrides,[],PROTO_FIELDS.filter(k=>k!=="kind"),path+"/overrides")};
 return o;
}

// Shared numeric dimensions bind only to existing, allowlisted numeric leaves
// of explicitly identified source records. No dynamic property paths or evaluator.
const DIMENSION_FIELDS=Object.freeze({"floor":["elevation","height","bounds.x","bounds.y","bounds.width","bounds.height"],"frame":["origin.x","origin.y","origin.z","rotateMilliDeg","anchor.localPoint.x","anchor.localPoint.y","anchor.edge.atMm"],"profile":["geometry.bounds.x","geometry.bounds.y","geometry.bounds.width","geometry.bounds.height","geometry.center.x","geometry.center.y","geometry.radius","geometry.origin.x","geometry.origin.y","geometry.rotateMilliDeg","geometry.distanceMm"],"region":["geometry.bounds.x","geometry.bounds.y","geometry.bounds.width","geometry.bounds.height","geometry.center.x","geometry.center.y","geometry.radius","geometry.origin.x","geometry.origin.y","geometry.rotateMilliDeg","geometry.distanceMm"],"element":["z","height","geometry.bounds.x","geometry.bounds.y","geometry.bounds.width","geometry.bounds.height","geometry.center.x","geometry.center.y","geometry.radius","geometry.origin.x","geometry.origin.y","geometry.rotateMilliDeg","geometry.distanceMm","host.start","host.end","host.placement.widthMm","host.placement.offsetMm","swing.angleDeg","swing.splitPermille","surface.moduleMm","surface.angleDeg","surface.intensityPermille","stair.widthMm","stair.steps","stair.start.x","stair.start.y","stair.end.x","stair.end.y","thicknessMm","bridgeMotion.widthMm","bridgeMotion.start.x","bridgeMotion.start.y","bridgeMotion.end.x","bridgeMotion.end.y","bridgeMotion.stowedPermille","bridgeMotion.raisedAngleDeg","repeat.step.x","repeat.step.y","repeat.step.z","repeat.radiusMm","repeat.startMilliDeg","repeat.stepMilliDeg"],"assembly":["origin.x","origin.y","origin.z","rotateMilliDeg","repeat.step.x","repeat.step.y","repeat.step.z","repeat.radiusMm","repeat.startMilliDeg","repeat.stepMilliDeg"]});
function bindDimensions(source,path){
 if(!own(source,"dimensions"))return source;
 const copy=JSON.parse(JSON.stringify(source)),definitions=index(copy.dimensions,path+"/dimensions",CONSTRUCTION_LIMITS.dimensions),floors=index(copy.floors,path+"/floors",16),profiles=index(valueOr(copy,"profiles",[]),path+"/profiles",CONSTRUCTION_LIMITS.profiles),collections=new Map(),bound=new Set();
 const collection=(fid,kind,floor)=>{
  const key=fid+"/"+kind;if(collections.has(key))return collections.get(key);
  const name={frame:"frames",region:"regions",element:"elements",assembly:"assemblies"}[kind];
  const result=index(valueOr(floor,name,[]),path+"/floor/"+fid+"/"+name,CONSTRUCTION_LIMITS.instances);collections.set(key,result);return result;
 };
 let bindings=0;
 for(const [id,d] of definitions){
  const dp=path+"/dimensions/"+id;fields(d,["id","min","max","default","bindings"],["value"],dp);
  const min=int(d.min,dp+"/min",-3000000,3000000),max=int(d.max,dp+"/max",min,3000000),def=int(d.default,dp+"/default",min,max),value=int(valueOr(d,"value",def),dp+"/value",min,max);
  for(const [i,b] of list(d.bindings,dp+"/bindings",256,1).entries()){
   const bp=dp+"/bindings/"+i;fields(b,["kind","id","field"],["floorId","numerator","denominator","offset"],bp);
   if(++bindings>CONSTRUCTION_LIMITS.dimensionBindings)fail("DIMENSION_LIMIT",bp,"Dimension binding budget exceeded");
   const kind=enumeration(b.kind,Object.keys(DIMENSION_FIELDS),bp+"/kind"),target=identity(b.id,bp+"/id"),field=enumeration(b.field,DIMENSION_FIELDS[kind],bp+"/field");let entity,key;
   if(kind==="profile"||kind==="floor"){
    if(own(b,"floorId"))fail("DIMENSION_TARGET",bp,"Global target must not specify floorId");
    entity=(kind==="profile"?profiles:floors).get(target);key=kind+"/"+target+"/"+field;
   }else{
    const fid=identity(b.floorId,bp+"/floorId"),floor=floors.get(fid);
    if(!floor)fail("DIMENSION_TARGET",bp,"Unknown target floor");
    entity=collection(fid,kind,floor).get(target);key=fid+"/"+kind+"/"+target+"/"+field;
   }
   if(!entity||kind==="element"&&own(entity,"template"))fail("DIMENSION_TARGET",bp,"Target must be an existing explicit source record");
   if(bound.has(key))fail("DIMENSION_CONFLICT",bp,"Multiple bindings for "+key);bound.add(key);
   const original=getTarget(entity,field,bp),num=int(valueOr(b,"numerator",1),bp+"/numerator",-1000,1000),den=int(valueOr(b,"denominator",1),bp+"/denominator",1,1000),off=int(valueOr(b,"offset",0),bp+"/offset",-3000000,3000000);
   if(num===0)fail("DIMENSION_FORMULA",bp,"Zero numerator is not a dependency");
   const derive=n=>{const product=n*num;if(product%den!==0)fail("DIMENSION_FORMULA",bp,"Formula must produce an exact integer");return int(product/den+off,bp+"/result",-3000000,3000000);};
   if(!Number.isSafeInteger(original)||derive(def)!==original)fail("DIMENSION_DEFAULT",bp,"Declared default formula must equal authored numeric value");
   setTarget(entity,field,derive(value));
  }
 }
 return copy;
}

/** Expand into the existing map v2 contract; caller MUST use the real validator. */
export function expandConstruction(source,services,trace){
 checkInput(source);
 const p="construction";fields(source,["format","schemaVersion","id","title","gridMm","floors","connections"],["profiles","templates","assemblies","dimensions"],p);
 if(source.format!=="sc-map-construction"||source.schemaVersion!==CONSTRUCTION_VERSION)fail("SCHEMA",p,"Unsupported construction recipe version");const r=bindDimensions(source,p);
 if(!services||typeof services.primitive!=="function"||typeof services.shape!=="function"||typeof services.boolean!=="function")fail("ENGINE",p,"Geometry services required");
 const profiles=index(valueOr(r,"profiles",[]),p+"/profiles",CONSTRUCTION_LIMITS.profiles),templates=index(valueOr(r,"templates",[]),p+"/templates",CONSTRUCTION_LIMITS.templates),templateParameters=new Map(),assemblySources=index(valueOr(r,"assemblies",[]),p+"/assemblies",CONSTRUCTION_LIMITS.assemblies),assemblyChildren=new Map();
 const profileCache=new Map(),resolvingProfiles=new Set(),guideCache=new Map();let expressions=0,points=0,instances=0,comparisons=0,guidePoints=0;
 const usePoints=(g,path)=>{points+=authoredCount(g);if(points>CONSTRUCTION_LIMITS.points)fail("POINT_LIMIT",path,"Expanded point budget exceeded");return g;};
 const charge=path=>{if(++instances>CONSTRUCTION_LIMITS.instances)fail("INSTANCE_LIMIT",path,"Expanded region/element budget exceeded");};
 const work=path=>()=>{if(++comparisons>CONSTRUCTION_LIMITS.comparisons)fail("WORK_LIMIT",path,"Construction comparison budget exceeded");};
 function expression(v,path,depth=0){
  if(++expressions>CONSTRUCTION_LIMITS.expressions||depth>CONSTRUCTION_LIMITS.depth)fail("EXPRESSION_LIMIT",path,"Geometry expression budget exceeded");
  if(!plain(v))fail("OBJECT",path,"Expected geometry expression");
  if(!own(v,"op"))return services.primitive(v,path);
  if(v.op==="profile"){fields(v,["op","id"],[],path);const k=identity(v.id,path+"/id");if(profileCache.has(k))return profileCache.get(k);const prof=profiles.get(k);if(!prof)fail("REFERENCE",path,"Unknown profile "+k);if(resolvingProfiles.has(k))fail("CYCLE",path,"Profile dependency cycle: "+k);fields(prof,["id","geometry"],[],p+"/profiles/"+k);resolvingProfiles.add(k);const result=expression(prof.geometry,p+"/profiles/"+k+"/geometry",depth+1);resolvingProfiles.delete(k);profileCache.set(k,result);return result;}
  if(v.op==="union"||v.op==="intersection"||v.op==="difference"){fields(v,["op","left","right"],["componentAt"],path);return services.boolean(v.op,[expression(v.left,path+"/left",depth+1),expression(v.right,path+"/right",depth+1)],own(v,"componentAt")?{componentAt:xy(v.componentAt,path+"/componentAt")}:null,path);}
  if(v.op==="transform"){fields(v,["op","shape","origin"],["rotateMilliDeg","mirrorX"],path);const o=xy(v.origin,path+"/origin"),m=local({...o,z:0},own(v,"rotateMilliDeg")?angle(v.rotateMilliDeg,path+"/rotateMilliDeg"):0,own(v,"mirrorX")?flag(v.mirrorX,path+"/mirrorX"):false);const result=transform(expression(v.shape,path+"/shape",depth+1),m,path);services.shape(result,path+"/result");return result;}
  if(v.op==="offset"){fields(v,["op","shape","distanceMm"],["join","componentAt"],path);return services.boolean("offset",[expression(v.shape,path+"/shape",depth+1)],{distanceMm:int(v.distanceMm,path+"/distanceMm",-100000,100000),join:enumeration(valueOr(v,"join","miter"),["miter","round","bevel"],path+"/join"),...(own(v,"componentAt")?{componentAt:xy(v.componentAt,path+"/componentAt")}:{})},path);}
  fail("OPERATOR",path,"Unsupported geometry operator");
 }
 function resolveGuide(raw,path){
  const g=fields(raw,["profileId"],["ring","reverse"],path),id=identity(g.profileId,path+"/profileId"),ring=int(valueOr(g,"ring",0),path+"/ring",0,16),reverse=own(g,"reverse")?flag(g.reverse,path+"/reverse"):false,key=id+"/"+ring+"/"+reverse;
  if(guideCache.has(key))return guideCache.get(key);
  const geom=expression({op:"profile",id},path),shape=services.shape(geom,path),size=shape.outer.length+shape.holes.reduce((n,h)=>n+h.length,0);
  guidePoints+=size;if(guidePoints>CONSTRUCTION_LIMITS.points)fail("POINT_LIMIT",path,"Measured guide point budget exceeded");
  const result=measureConstructionPath(shape,ring,reverse,path,work(path));guideCache.set(key,result);return result;
 }
 for(const k of profiles.keys())expression({op:"profile",id:k},p+"/profiles/"+k);
 for(const [k,v] of templates){fields(v,["id","version","element"],["parameters"],p+"/templates/"+k);templateParameters.set(k,parameters(v,p+"/templates/"+k));int(v.version,p+"/templates/"+k+"/version",1,1000000);fields(v.element,["kind","geometry","z","height","material"],["variant","surface","thicknessMm","mechanismPublic","mechanismPorts","mechanismInitial","arcaneMotif","arcaneEffect"],p+"/templates/"+k+"/element");if(["door","window","room"].includes(v.element.kind))fail("TEMPLATE",p+"/templates/"+k,"Host openings and region rooms must be explicit");const g=expression(v.element.geometry,p+"/templates/"+k+"/element/geometry");int(v.element.z,p+"/templates/"+k+"/element/z");int(v.element.height,p+"/templates/"+k+"/element/height",1);services.element?.({...v.element,geometry:g},p+"/templates/"+k+"/element");}
 for(const [k,a] of assemblySources){
  const path=p+"/assemblies/"+k;fields(a,["id","version","children"],[],path);assemblyId(k,path+"/id");int(a.version,path+"/version",1,1000000);
  const children=index(a.children,path+"/children",CONSTRUCTION_LIMITS.assemblyChildren);if(!children.size)fail("COLLECTION_LIMIT",path,"Assembly requires at least one child");
  for(const [id,c] of children){
   const cp=path+"/children/"+id;assemblyId(id,cp+"/id");fields(c,["id","template","version","label","origin"],["rotateMilliDeg","mirrorX","values","overrides","locationId"],cp);
   text(c.label,cp+"/label");transformFields(c,cp);const t=getTemplate(templates,c,cp),v=instantiate(t,templateParameters.get(t.id),{...c,regionId:"assembly"},cp);
   const g=expression(v.geometry,cp+"/geometry");int(v.z,cp+"/z");int(v.height,cp+"/height",1);services.element?.({...v,geometry:g},cp);
  }
  assemblyChildren.set(k,children);
 }
 const floorSources=index(r.floors,p+"/floors",16);if(!floorSources.size)fail("COLLECTION_LIMIT",p+"/floors","At least one floor required");
 const contexts=new Map(),allElements=new Set(),active=new Set();
 const floors=[];
 for(const [fid,f] of floorSources){
  const fp=p+"/floor/"+fid;trace?.({kind:"floor",id:fid,sourcePath:fp});fields(f,["id","label","elevation","height","bounds","regions","elements"],["frames","perimeters","constraints","assemblies","elementOrder"],fp);
  const elevation=int(f.elevation,fp+"/elevation"),height=int(f.height,fp+"/height",1),base=I(elevation);
  const frameSources=index(valueOr(f,"frames",[]),fp+"/frames",CONSTRUCTION_LIMITS.frames),regionSources=index(f.regions,fp+"/regions",CONSTRUCTION_LIMITS.instances),frameCache=new Map(),regions=new Map(),regionShapes=new Map(),regionLocals=new Map(),elements=new Map();
  function resolving(key,path,fn){if(active.has(key))fail("CYCLE",path,"Frame/region dependency cycle: "+key);if(active.size>=CONSTRUCTION_LIMITS.depth)fail("DEPENDENCY_LIMIT",path,"Dependency nesting limit");active.add(key);try{return fn();}finally{active.delete(key);}}
  function region(k){if(regions.has(k))return regions.get(k);const path=fp+"/region/"+k,v=regionSources.get(k);if(!v)fail("REFERENCE",path,"Unknown region");
   return resolving(fid+"/region:"+k,path,()=>{fields(v,["id","label","geometry","isolated"],["frame","locationId"],path);const m=frame(v.frame);if(m.z!==elevation)fail("REGION_Z",path,"Region frame must lie at floor elevation; use explicit floor or element z");const localGeometry=expression(v.geometry,path+"/geometry");regionLocals.set(k,{geometry:localGeometry,frame:m});trace?.({kind:"region",floorId:fid,id:k,sourcePath:path});const g=usePoints(transform(localGeometry,m,path+"/geometry"),path);const s=services.shape(g,path+"/geometry");if(!s.closed)fail("REGION",path,"Region must be closed");charge(path);const out={id:k,label:text(v.label,path+"/label"),geometry:g,isolated:flag(v.isolated,path+"/isolated"),...optionalCopy(v,["locationId"])};regions.set(k,out);regionShapes.set(k,s);return out;});}
  function frame(k){
   if(k===undefined)return base;
   identity(k,fp+"/frame");if(frameCache.has(k))return frameCache.get(k);const path=fp+"/frame/"+k,v=frameSources.get(k);if(!v)fail("REFERENCE",path,"Unknown frame");
   return resolving(fid+"/frame:"+k,path,()=>{fields(v,["id","origin"],["parent","anchor","rotateMilliDeg","mirrorX"],path);if(own(v,"parent")&&own(v,"anchor"))fail("FRAME",path,"Use parent or region anchor, not both");const o=xyz(v.origin,path+"/origin");let parent=frame(v.parent);
    if(own(v,"anchor")){
     const ap=path+"/anchor";
     if(plain(v.anchor)&&own(v.anchor,"guide")){
      const a=fields(v.anchor,["guide","distanceMm"],["frameId","from","orient","offsetMm"],ap),g=resolveGuide(a.guide,ap+"/guide");parent=combine(frame(a.frameId),pathTransform(g,a,ap));
     }else if(plain(v.anchor)&&own(v.anchor,"floorId")){
      const a=fields(v.anchor,["floorId","frameId"],[],ap),target=identity(a.floorId,ap+"/floorId"),ctx=contexts.get(target);
      if(!ctx||target===fid)fail("FLOOR_ANCHOR",ap,"Cross-floor anchor must name another existing floor");
      const ref=ctx.frame(identity(a.frameId,ap+"/frameId"));parent={...ref,z:elevation};
     }else{
     const a=fields(v.anchor,["regionId"],["at","localPoint","edge"],ap),id=identity(a.regionId,ap+"/regionId");region(id);
     if(["at","localPoint","edge"].filter(k=>own(a,k)).length!==1)fail("ANCHOR",ap,"Choose exactly one anchor form");
     const ref=regionLocals.get(id);
     if(own(a,"localPoint")){const pt=xy(a.localPoint,ap+"/localPoint");parent=combine(ref.frame,local({...pt,z:0}));}
     else if(own(a,"edge")){
      const ed=fields(a.edge,["segment","atMm"],["ring","orient"],ap+"/edge"),[u,w]=edgeSelection(ref.geometry,ed,ap+"/edge",work(ap)),dx=w.x-u.x,dy=w.y-u.y,length=Math.hypot(dx,dy),at=int(ed.atMm,ap+"/edge/atMm",0,3000000);
      if(at>length)fail("ANCHOR_DISTANCE",ap,"Anchor distance exceeds selected segment length");
      const orient=enumeration(valueOr(ed,"orient","region"),["region","tangent","normal"],ap+"/edge/orient");
      parent=combine(ref.frame,local({x:u.x+dx*at/length,y:u.y+dy*at/length,z:0},orient==="region"?0:Math.atan2(dy,dx)+(orient==="normal"?Math.PI/2:0)));
     }else{
      const b=regionShapes.get(id).bounds,at=enumeration(a.at,["center","north","south","east","west","northwest","northeast","southwest","southeast"],ap+"/at");const x=at.includes("west")?b.x:at.includes("east")?b.x+b.width:b.x+b.width/2,y=at.includes("north")?b.y:at.includes("south")?b.y+b.height:b.y+b.height/2;parent={...base,x,y};
     }
     }
    }
    const m=combine(parent,local(o,own(v,"rotateMilliDeg")?angle(v.rotateMilliDeg,path+"/rotateMilliDeg"):0,own(v,"mirrorX")?flag(v.mirrorX,path+"/mirrorX"):false));round(m.x,path+"/x");round(m.y,path+"/y");int(m.z,path+"/z");frameCache.set(k,m);return m;});}
  contexts.set(fid,{fp,elevation,height,base,frameSources,regionSources,regionLocals,regions,frame,region,elements});
 }
 // Resolve cross-floor frame/region dependencies lazily after every floor context exists.
 for(const [fid,f] of floorSources){
  const {fp,elevation,height,base,frameSources,regionSources,regionLocals,frame,region,elements}=contexts.get(fid);
  for(const k of frameSources.keys())frame(k);for(const k of regionSources.keys())region(k);
  function emit(e,path){charge(path);identity(e.id,path+"/id");services.element?.(e,path);if(allElements.has(e.id))fail("DUPLICATE_ID",path,"Map-global element ID already used: "+e.id);allElements.add(e.id);usePoints(e.geometry,path);elements.set(e.id,e);trace?.({kind:"element",floorId:fid,id:e.id,sourcePath:path});}
  const localMotif=(v,m,path)=>{const s=fields(v,["kind","center","radiusMm","angleMilliDeg","spokes"],[],path),r=angle(s.angleMilliDeg,path+"/angleMilliDeg"),x=Math.cos(r),y=Math.sin(r),start=Math.round(Math.atan2(m.c*x+m.d*y,m.a*x+m.b*y)*180000/Math.PI);return {...s,center:apply(m,xy(s.center,path+"/center"),path+"/center"),angleMilliDeg:(start%360000+360000)%360000};};
  const localSlope=(v,m,path)=>{const s=fields(v,["start","end","contours"],[],path);return {start:apply(m,xy(s.start,path+"/start"),path+"/start"),end:apply(m,xy(s.end,path+"/end"),path+"/end"),contours:s.contours};};
  const localStair=(v,m,path)=>{const s=fields(v,["start","end","widthMm","steps"],[],path);return {start:apply(m,xy(s.start,path+"/start"),path+"/start"),end:apply(m,xy(s.end,path+"/end"),path+"/end"),widthMm:s.widthMm,steps:s.steps};};
  const localRoute=(v,m,path)=>{const s=fields(v,["flights","landings"],[],path);return {flights:list(s.flights,path+"/flights",8,2).map((v,i)=>{const p=path+"/flights/"+i,f=fields(v,["start","end","widthMm","steps","riseMm"],[],p);return {...localStair({start:f.start,end:f.end,widthMm:f.widthMm,steps:f.steps},m,p),riseMm:f.riseMm};}),landings:list(s.landings,path+"/landings",7,1).map((v,i)=>{const p=path+"/landings/"+i,l=fields(v,["outer"],[],p);return {outer:list(l.outer,p+"/outer",16,3).map((q,j)=>apply(m,xy(q,p+"/outer/"+j),p+"/outer/"+j))};})};};
  const localSpiral=(v,m,path)=>{const s=fields(v,["center","innerRadiusMm","outerRadiusMm","startMilliDeg","sweepMilliDeg","steps"],[],path),r=angle(s.startMilliDeg,path+"/startMilliDeg"),x=Math.cos(r),y=Math.sin(r),start=Math.round(Math.atan2(m.c*x+m.d*y,m.a*x+m.b*y)*180000/Math.PI);return {...s,center:apply(m,xy(s.center,path+"/center"),path+"/center"),startMilliDeg:(start%360000+360000)%360000,sweepMilliDeg:int(s.sweepMilliDeg,path+"/sweepMilliDeg",-360000,360000)*(m.a*m.d-m.b*m.c<0?-1:1)};};
  const localPorts=(value,m,path)=>list(value,path,32,1).map((v,i)=>{const p=path+"/"+i,r=fields(v,["id","point","z","height","thicknessMm","medium","role"],[],p);return {...r,point:apply(m,xy(r.point,p+"/point"),p+"/point"),z:int(m.z+int(r.z,p+"/z"),p+"/worldZ")};});
  const localBasin=(v,m,path)=>{const s=fields(v,["initialDepthMm","drySurface"],["profiles"],path);return {...s,...(own(s,"profiles")?{profiles:list(s.profiles,path+"/profiles",16,1).map((v,i)=>{const p=path+"/profiles/"+i,r=fields(v,["depthMm","geometry"],[],p);return {depthMm:r.depthMm,geometry:transform(services.primitive(r.geometry,p+"/geometry"),m,p+"/geometry")};})}:{})};};
  const localBridge=(v,m,path)=>{const s=fields(v,["kind","start","end","widthMm"],["stowedPermille","raisedAngleDeg","angleDeg","stowedStart"],path);return {...s,...(own(s,"stowedStart")?{stowedStart:apply(m,xy(s.stowedStart,path+"/stowedStart"),path+"/stowedStart")}:{}),start:apply(m,xy(s.start,path+"/start"),path+"/start"),end:apply(m,xy(s.end,path+"/end"),path+"/end")};};
  const common=(v,id,m,path)=>({id,kind:v.kind,label:text(v.label,path+"/label"),regionId:identity(v.regionId,path+"/regionId"),z:int(m.z+int(v.z,path+"/z"),path+"/worldZ"),height:int(v.height,path+"/height",1),material:v.material,...optionalCopy(v,["variant","locationId","swing","surface","thicknessMm","doorPolicy","mechanismPublic","mechanismInitial","liftInitial","liftInitialFloorId","hatchPolicy","conduitLinks"]),...(own(v,"stair")?{stair:localStair(v.stair,m,path+"/stair")} : {}),...(own(v,"stairRoute")?{stairRoute:localRoute(v.stairRoute,m,path+"/stairRoute")} : {}),...(own(v,"spiralStair")?{spiralStair:localSpiral(v.spiralStair,m,path+"/spiralStair")} : {}),...(own(v,"mechanismPorts")?{mechanismPorts:localPorts(v.mechanismPorts,m,path+"/mechanismPorts")} : {}),...(own(v,"arcaneMotif")?{arcaneMotif:localMotif(v.arcaneMotif,m,path+"/arcaneMotif")} : {}),...optionalCopy(v,["arcaneEffect"]),...(own(v,"terrainSlope")?{terrainSlope:localSlope(v.terrainSlope,m,path+"/terrainSlope")} : {}),...(own(v,"basin")?{basin:localBasin(v.basin,m,path+"/basin")} : {}),...(own(v,"bridgeClearance")?{bridgeClearance:transform(expression(v.bridgeClearance,path+"/bridgeClearance"),m,path+"/bridgeClearance")} : {}),...(own(v,"bridgeMotion")?{bridgeMotion:localBridge(v.bridgeMotion,m,path+"/bridgeMotion")} : {})});
  const pending=[];
  const explicitElements=list(f.elements,fp+"/elements");index(explicitElements,fp+"/elements",CONSTRUCTION_LIMITS.instances);
  for(const [i,raw] of explicitElements.entries()){
   const ep=fp+"/elements/"+i;let v=raw;
   if(plain(raw)&&own(raw,"template")){const a=fields(raw,["id","template","version","label","regionId"],["overrides","values","frame","repeat","locationId"],ep),t=templates.get(identity(a.template,ep+"/template"));if(!t||t.version!==a.version)fail("TEMPLATE_VERSION",ep,"Unknown template/version");v=instantiate(t,templateParameters.get(t.id),a,ep);}
   fields(v,["id","kind","label","regionId","z","height","material"],ELEM_FIELDS.filter(k=>!["id","kind","label","regionId","z","height","material"].includes(k)),ep);
   const id=identity(v.id,ep+"/id"),rid=identity(v.regionId,ep+"/regionId");region(rid);
   if(v.kind==="door"||v.kind==="window"){if(own(v,"geometry")||own(v,"repeat")||own(v,"frame"))fail("OPENING",ep,"Opening uses explicit host and floor-relative z, not geometry/frame/repeat");if(!own(v,"host"))fail("OPENING",ep,"Explicit host interval required");pending.push({v,id,ep});continue;}
   if(own(v,"host")||own(v,"reverse")||!own(v,"geometry"))fail("ELEMENT",ep,"Non-opening requires geometry and no host/reverse");
   if(plain(v.geometry)&&v.geometry.op==="region"){
    fields(v.geometry,["op","id"],[],ep+"/geometry");if(v.kind!=="room"||v.geometry.id!==rid||own(v,"repeat")||own(v,"frame"))fail("REGION_REFERENCE",ep,"Only an explicit room can use its own resolved region footprint");emit({...common(v,id,base,ep),geometry:region(rid).geometry},ep);continue;
   }
   if(plain(v.geometry)&&v.geometry.op==="spiral-footprint"){fields(v.geometry,["op"],[],ep+"/geometry");if(v.kind!=="stairs"||!own(v,"spiralStair")||typeof services.spiral!=="function")fail("SPIRAL",ep,"Explicit spiral stair definition required");const m=frame(v.frame);for(const a of repetitions(v.repeat,ep+"/repeat",resolveGuide)){const eid=a.key===null?id:id+"--"+a.key,world=combine(m,a.m),out=common(v,eid,world,ep);emit({...out,geometry:services.spiral(out.spiralStair,ep+"/spiralStair")},ep+"/"+eid);}continue;}
   const g=expression(v.geometry,ep+"/geometry"),m=frame(v.frame);
   for(const a of repetitions(v.repeat,ep+"/repeat",resolveGuide)){const eid=a.key===null?id:id+"--"+a.key,world=combine(m,a.m);emit({...common(v,eid,world,ep),geometry:transform(g,world,ep+"/geometry")},ep+"/"+eid);}
  }
  const assemblyInstances=list(valueOr(f,"assemblies",[]),fp+"/assemblies",CONSTRUCTION_LIMITS.instances);index(assemblyInstances,fp+"/assemblies",CONSTRUCTION_LIMITS.instances);
  for(const [i,raw] of assemblyInstances.entries()){
   const ap=fp+"/assemblies/"+i,v=fields(raw,["id","assembly","version","regionId","origin"],["frame","rotateMilliDeg","mirrorX","repeat","omit","children"],ap),id=assemblyId(v.id,ap+"/id"),aid=identity(v.assembly,ap+"/assembly"),a=assemblySources.get(aid);
   if(!a||a.version!==v.version)fail("ASSEMBLY_VERSION",ap,"Unknown assembly/version");
   const rid=identity(v.regionId,ap+"/regionId");region(rid);
   const children=assemblyChildren.get(aid),omitted=list(valueOr(v,"omit",[]),ap+"/omit",CONSTRUCTION_LIMITS.assemblyChildren).map((k,j)=>identity(k,ap+"/omit/"+j));
   if(new Set(omitted).size!==omitted.length||omitted.some(k=>!children.has(k)))fail("ASSEMBLY_CHILD",ap+"/omit","Unknown or duplicate omitted child");
   const amendments=fields(valueOr(v,"children",{}),[],[...children.keys()],ap+"/children");if(omitted.some(k=>own(amendments,k)))fail("ASSEMBLY_CHILD",ap,"Omitted child cannot also be amended");
   const selected=[...children].filter(([k])=>!omitted.includes(k)).map(([key,c])=>{const cp=ap+"/children/"+key,child=own(amendments,key)?mergeChild(c,amendments[key],cp):c,t=getTemplate(templates,child,cp),e=instantiate(t,templateParameters.get(t.id),{...child,regionId:rid},cp),g=expression(e.geometry,cp+"/geometry"),m=transformFields(child,cp);return {key,e,g,m};});
   if(!selected.length)fail("ASSEMBLY_EMPTY",ap,"All assembly children omitted");
   const origin=combine(frame(v.frame),transformFields(v,ap)),placements=repetitions(v.repeat,ap+"/repeat",resolveGuide);
   if(instances+placements.length*selected.length>CONSTRUCTION_LIMITS.instances)fail("INSTANCE_LIMIT",ap,"Assembly expansion exceeds remaining instance budget");
   for(const at of placements)for(const child of selected){
    const eid=id+(at.key===null?"":"--"+at.key)+"--"+child.key,cp=ap+"/children/"+child.key,m=combine(combine(origin,at.m),child.m);
    emit({...common(child.e,eid,m,cp),geometry:transform(child.g,m,cp+"/geometry")},cp);
   }
  }
  for(const [i,v] of list(valueOr(f,"perimeters",[]),fp+"/perimeters").entries()){
   const path=fp+"/perimeters/"+i;fields(v,["regionId","z","height","material","edges"],["variant","space","thicknessMm"],path);
   const rid=identity(v.regionId,path+"/regionId"),resolved=region(rid),ref=regionLocals.get(rid),space=enumeration(valueOr(v,"space","world"),["world","local"],path+"/space"),g=space==="local"?ref.geometry:resolved.geometry,m=space==="local"?ref.frame:base;
   boundaryRings(g,path);
   for(const [j,edge] of list(v.edges,path+"/edges",CONSTRUCTION_LIMITS.instances,1).entries()){
    const epath=path+"/edges/"+j;fields(edge,["id"],["index","segment","ring","label","variant","material","z","height","thicknessMm"],epath);
    if(own(edge,"index")===own(edge,"segment"))fail("BOUNDARY_SELECTION",epath,"Choose index or explicit segment");
    const [a,b]=edgeSelection(g,edge,epath,work(epath)),id=identity(edge.id,epath+"/id"),meta={kind:"wall",label:valueOr(edge,"label",id),regionId:rid,z:valueOr(edge,"z",v.z),height:valueOr(edge,"height",v.height),material:valueOr(edge,"material",v.material),...(own(edge,"variant")?{variant:edge.variant}:optionalCopy(v,["variant"])),...(own(edge,"thicknessMm")?{thicknessMm:edge.thicknessMm}:optionalCopy(v,["thicknessMm"]))};
    const wall=line(apply(m,a,epath+"/start"),apply(m,b,epath+"/end"));if(eq(wall.start,wall.segments[0].to))fail("BOUNDARY_SEGMENT",epath,"Rounded segment collapsed");
    emit({...common(meta,id,base,epath),geometry:wall},epath);
   }
  }
  // Reject positive-length collinear duplicate wall segments rather than silently
  // merge different authored identities, material or opening hosts.
  // Compare canonical tessellation, including arcs and Bezier segments. Authored
  // duplicates are errors, never silently merged or interpreted as shared hosts.
  const walls=[...elements.values()].filter(e=>e.kind==="wall").flatMap(e=>{
   const points=services.shape(e.geometry,fp+"/wall/"+e.id).outer;
   return points.slice(1).map((q,i)=>({e,pts:[points[i],q]}));
  }).map(w=>({...w,minX:Math.min(w.pts[0].x,w.pts[1].x),maxX:Math.max(w.pts[0].x,w.pts[1].x),minY:Math.min(w.pts[0].y,w.pts[1].y),maxY:Math.max(w.pts[0].y,w.pts[1].y)}));
  const density=axis=>{const lo=axis==="x"?"minX":"minY",hi=axis==="x"?"maxX":"maxY";let min=Infinity,max=-Infinity,sum=0;for(const w of walls){min=Math.min(min,w[lo]);max=Math.max(max,w[hi]);sum+=Math.max(1,w[hi]-w[lo]);}return sum/Math.max(1,max-min);};
  const axis=density("x")<=density("y")?"x":"y",lo=axis==="x"?"minX":"minY",hi=axis==="x"?"maxX":"maxY";
  walls.sort((a,b)=>a[lo]-b[lo]||a[hi]-b[hi]||stableSort(a.e.id,b.e.id));
  for(let i=0;i<walls.length;i++){const a=walls[i],u=a.pts[0],v=a.pts[1],dx=v.x-u.x,dy=v.y-u.y;for(let j=i+1;j<walls.length;j++){if(++comparisons>CONSTRUCTION_LIMITS.comparisons)fail("WORK_LIMIT",fp,"Wall comparison budget exceeded");const b=walls[j];if(b[lo]>a[hi])break;if(a.e.id===b.e.id||b.minX>a.maxX||b.maxX<a.minX||b.minY>a.maxY||b.maxY<a.minY||a.e.z>=b.e.z+b.e.height||b.e.z>=a.e.z+a.e.height)continue;const cross=q=>dx*(q.y-u.y)-dy*(q.x-u.x);if(cross(b.pts[0])||cross(b.pts[1]))continue;const overlap=Math.abs(dx)>=Math.abs(dy)?Math.min(a.maxX,b.maxX)-Math.max(a.minX,b.minX):Math.min(a.maxY,b.maxY)-Math.max(a.minY,b.minY);if(overlap>0)fail("WALL_OVERLAP",fp+"/wall/"+b.e.id,"Coincident wall overlaps "+a.e.id+"; choose one shared host explicitly");}}
  for(const {v,id,ep} of pending){
   const h=fields(v.host,["wallId"],["start","end","placement"],ep+"/host"),wid=identity(h.wallId,ep+"/host/wallId"),wall=elements.get(wid);
   if(!wall||wall.kind!=="wall"||wall.regionId!==v.regionId)fail("HOST",ep,"Opening requires explicit wall in the same region");
   const host=services.hostPath(services.shape(wall.geometry,ep+"/host"),ep+"/host"),length=host.straight?host.lengthMm:host.limit;let start,end;
   if(own(h,"placement")){
    if(own(h,"start")||own(h,"end"))fail("HOST_PLACEMENT",ep,"Choose interval or explicit placement");
    const pl=fields(h.placement,["widthMm","from"],["offsetMm"],ep+"/host/placement"),width=int(pl.widthMm,ep+"/host/placement/widthMm",1,3000000),from=enumeration(pl.from,["start","end","center"],ep+"/host/placement/from"),offset=int(valueOr(pl,"offsetMm",0),ep+"/host/placement/offsetMm",-3000000,3000000);
    // Offset from either end is measured toward the interior; center offset is signed along host.
    start=from==="start"?offset:from==="end"?Math.floor(length)-offset-width:Math.round((length-width)/2)+offset;end=start+width;
   }else{start=int(h.start,ep+"/host/start",0,3000000);end=int(h.end,ep+"/host/end",1,3000000);}
   if(start<0||start>=end||end>length)fail("HOST_INTERVAL",ep,"Opening outside host span");
   const span=host.slice(host.at(start),host.at(end));if(span.length<2||span.length>129)fail("HOST_INTERVAL",ep,"Opening collapsed or exceeds canonical segment limit");const reverse=own(v,"reverse")?flag(v.reverse,ep+"/reverse"):false;
   emit({...common(v,id,base,ep),geometry:services.hostGeometry(span,reverse),host:{wallId:wid,start,end}},ep);
  }
  for(const [i,c] of list(valueOr(f,"constraints",[]),fp+"/constraints",512).entries()){
   const path=fp+"/constraints/"+i;fields(c,["kind","a","b"],["minMm","maxMm"],path);
   if(c.kind==="disjoint-extrusions"||c.kind==="minimum-envelope-distance"){
    const distance=c.kind==="minimum-envelope-distance";if(distance&&!own(c,"minMm")||!distance&&own(c,"minMm")||own(c,"maxMm"))fail("CONSTRAINT",path,"Only minimum-envelope-distance requires minMm");
    const aid=identity(c.a,path+"/a"),bid=identity(c.b,path+"/b"),a=elements.get(aid),b=elements.get(bid);
    if(!a||!b||aid===bid)fail("CONSTRAINT_REFERENCE",path,"Two distinct elements on the same floor required");
    const sa=services.shape(a.geometry,path+"/a"),sb=services.shape(b.geometry,path+"/b");
    if(!sa.closed||!sb.closed)fail("EXTRUSION_UNSUPPORTED",path,"Closed footprints required; no physical thickness inferred for open paths");
    const gap=(a0,a1,b0,b1)=>Math.max(0,b0-a1,a0-b1),az=a.z+a.height,bz=b.z+b.height;
    if(distance){
     const x=sa.bounds,y=sb.bounds,d=Math.hypot(gap(x.x,x.x+x.width,y.x,y.x+y.width),gap(x.y,x.y+x.height,y.y,y.y+y.height),gap(a.z,az,b.z,bz)),min=int(c.minMm,path+"/minMm",0,3000000);
     if(d<min-1e-8)fail("CLEARANCE",path,"Envelope distance "+d.toFixed(3)+" mm below "+min+" for "+aid+" and "+bid);
    }else if(a.z<bz&&b.z<az){
     if(typeof services.overlap!=="function")fail("ENGINE",path,"Overlap service required");
     if(services.overlap(sa,sb,path)>0)fail("EXTRUSION_OVERLAP",path,"Declared footprints intersect at overlapping Z intervals: "+aid+" and "+bid);
    }
    continue;
   }
   const a=frame(identity(c.a,path+"/a")),b=frame(identity(c.b,path+"/b"));
   if(c.kind==="distance"){const min=int(c.minMm,path+"/minMm",0,3000000),max=int(c.maxMm,path+"/maxMm",min,3000000),d=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);if(d<min-1e-8||d>max+1e-8)fail("CONSTRAINT",path,"Distance "+d.toFixed(3)+" mm outside "+min+".."+max);}
   else{if(own(c,"minMm")||own(c,"maxMm"))fail("CONSTRAINT",path,"Only distance accepts min/max");const k=enumeration(c.kind,["same-x","same-y","same-z"],path+"/kind").at(-1);if(round(a[k],path+"/a")!==round(b[k],path+"/b"))fail("CONSTRAINT",path,"Frame coordinates disagree on "+k);}
  }
  let orderedElements=[...elements.values()];
  if(own(f,"elementOrder")){
   const ids=list(f.elementOrder,fp+"/elementOrder",CONSTRUCTION_LIMITS.instances).map((id,i)=>identity(id,fp+"/elementOrder/"+i));
   if(ids.length!==elements.size||new Set(ids).size!==ids.length||ids.some(id=>!elements.has(id)))fail("ELEMENT_ORDER",fp+"/elementOrder","Must be an exact permutation of all expanded element IDs");
   orderedElements=ids.map(id=>elements.get(id));
  }
  const floor={id:fid,label:text(f.label,fp+"/label"),elevation,height,bounds:f.bounds,regions:[...regionSources.keys()].map(region),elements:orderedElements};floors.push(floor);
 }
 function endpoint(v,path){
  const e=fields(v,["floorId","regionId"],["point","frame","opening"],path),fid=identity(e.floorId,path+"/floorId"),ctx=contexts.get(fid);if(!ctx)fail("REFERENCE",path,"Unknown floor");
  let pt;if(own(e,"opening")){if(own(e,"point")||own(e,"frame"))fail("ENDPOINT",path,"Choose opening or point/frame");const o=ctx.elements.get(identity(e.opening,path+"/opening"));if(o?.kind!=="door")fail("ENDPOINT",path,"Unknown door opening");pt=services.openingPoint(services.shape(o.geometry,path).outer);}
  else {if(!own(e,"point"))fail("ENDPOINT",path,"Explicit point or door opening required");pt=apply(ctx.frame(e.frame),xy(e.point,path+"/point"),path);}
  return {floorId:fid,regionId:identity(e.regionId,path+"/regionId"),point:pt};
 }
 index(r.connections,p+"/connections",CONSTRUCTION_LIMITS.instances);
 const connections=list(r.connections,p+"/connections").map((v,i)=>{const path=p+"/connections/"+i,c=fields(v,["id","kind","from","to","elementId"],[],path);if(c.kind!=="door"&&[c.from,c.to].some(e=>plain(e)&&own(e,"opening")))fail("ENDPOINT",path,"Opening-derived point is only for a door connection");if(c.kind==="door"){for(const k of ["from","to"])if(plain(c[k])&&own(c[k],"opening")&&c[k].opening!==c.elementId)fail("ENDPOINT",path+"/"+k,"Opening must refer to connection element");}const id=identity(c.id,path+"/id");trace?.({kind:"connection",id,sourcePath:path});return {id,kind:c.kind,from:endpoint(c.from,path+"/from"),to:endpoint(c.to,path+"/to"),elementId:identity(c.elementId,path+"/elementId")};});
 return {schemaVersion:2,id:identity(r.id,p+"/id"),title:text(r.title,p+"/title"),gridMm:int(r.gridMm,p+"/gridMm",100,100000),floors,connections};
}
