import { useState } from "react";
import type { Adventure } from "../../domain/adventure/contracts";
import { validId } from "../../domain/adventure/contracts";
import type { Bounds,Geometry,MapDocument,MapElement,MapFloor,Region,ElementKind,Material } from "../../domain/map/contracts";
import { KINDS,MATERIALS,REGISTRY } from "../../domain/map/registry";
import type { DraftEdit } from "../../domain/studio/contracts";
import { Button,ChoiceField,ConfirmDialog,Status } from "../../ui";
import { StudioInteger,StudioPanel,StudioText,StudioToggle,SourceArea } from "../../ui/studio/StudioPrimitives";
import { editableManifest } from "./StudioStructure";
import { jsonSource,replaceJson } from "./source-tools";
import { StudioMapPreview } from "./StudioPreview";
const opts=(values:readonly string[])=>values.map(value=>({value,label:value}));
const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==="object"&&!Array.isArray(value);
const finite=(value:unknown):value is number=>typeof value==="number"&&Number.isFinite(value);
const point=(v:unknown)=>object(v)&&finite(v.x)&&finite(v.y);
const bounds=(v:unknown):v is Bounds=>object(v)&&point(v)&&finite(v.width)&&finite(v.height);
function geometry(value:unknown):value is Geometry{
 if(!object(value))return false;
 switch(value.kind){
  case "rectangle":return bounds(value.bounds);
  case "circle":return point(value.center)&&finite(value.radius);
  case "arc":return point(value.start)&&point(value.center)&&point(value.end)&&typeof value.clockwise==="boolean";
  case "polygon":return Array.isArray(value.outer)&&Array.isArray(value.holes);
  case "path":return point(value.start)&&Array.isArray(value.segments)&&typeof value.closed==="boolean";
  default:return false;
 }
}
function item(v:unknown){return object(v)&&typeof v.id==="string"&&typeof v.label==="string"&&geometry(v.geometry);}
function floorShape(v:unknown){return object(v)&&typeof v.id==="string"&&typeof v.label==="string"&&bounds(v.bounds)&&finite(v.elevation)&&finite(v.height)&&Array.isArray(v.regions)&&v.regions.every(item)&&Array.isArray(v.elements)&&v.elements.every(e=>item(e)&&object(e)&&typeof e.kind==="string"&&KINDS.includes(e.kind as ElementKind)&&typeof e.regionId==="string"&&finite(e.z)&&finite(e.height)&&typeof e.material==="string"&&(!e.host||object(e.host)&&typeof e.host.wallId==="string"&&finite(e.host.start)&&finite(e.host.end)));}
function mapShape(map:MapDocument|null):map is MapDocument{return !!map&&typeof map.id==="string"&&typeof map.title==="string"&&finite(map.gridMm)&&Array.isArray(map.floors)&&map.floors.every(floorShape)&&Array.isArray(map.connections)&&map.connections.every(c=>object(c)&&typeof c.id==="string"&&typeof c.kind==="string"&&typeof c.elementId==="string"&&object(c.from)&&object(c.to)&&typeof c.from.floorId==="string"&&typeof c.from.regionId==="string"&&typeof c.to.floorId==="string"&&typeof c.to.regionId==="string");}
function BoundsFields({value,disabled,onChange}:{value:Bounds;disabled:boolean;onChange:(value:Bounds)=>void}){
 return <div className="sc-e-fields">{(["x","y","width","height"] as const).map(key=><StudioInteger key={key} label={key+" (mm)"} value={value[key]} disabled={disabled} onChange={n=>onChange({...value,[key]:n})}/>)}</div>;
}
function GeometryFields({value,disabled,onChange}:{value:Geometry;disabled:boolean;onChange:(value:Geometry)=>void}){
 const [raw,setRaw]=useState<string|null>(null),[error,setError]=useState(false);
 if(value.kind==="rectangle")return <BoundsFields value={value.bounds} disabled={disabled} onChange={bounds=>onChange({...value,bounds})}/>;
 if(value.kind==="circle")return <div className="sc-e-fields"><StudioInteger label="Center x (mm)" value={value.center.x} disabled={disabled} onChange={x=>onChange({...value,center:{...value.center,x}})}/><StudioInteger label="Center y (mm)" value={value.center.y} disabled={disabled} onChange={y=>onChange({...value,center:{...value.center,y}})}/><StudioInteger label="Radius (mm)" value={value.radius} disabled={disabled} onChange={radius=>onChange({...value,radius})}/></div>;
 if(value.kind==="arc")return <div className="sc-e-stack"><div className="sc-e-fields">{(["start","center","end"] as const).flatMap(name=>(["x","y"] as const).map(axis=><StudioInteger key={name+axis} label={name+" "+axis+" (mm)"} value={value[name][axis]} disabled={disabled} onChange={n=>onChange({...value,[name]:{...value[name],[axis]:n}})}/>))}</div><StudioToggle label="Clockwise" value={value.clockwise} disabled={disabled} onChange={clockwise=>onChange({...value,clockwise})}/></div>;
 return <div className="sc-e-stack"><p className="sc-meta">Canonical {value.kind} coordinates and segments in integer millimetres. Edit the existing shape; the engine validates topology.</p><SourceArea label="Geometry JSON" rows={8} value={raw??JSON.stringify(value,null,2)} disabled={disabled} onChange={e=>setRaw(e.currentTarget.value)}/><Button disabled={disabled||raw===null} onClick={()=>{try{const next:unknown=JSON.parse(raw!);if(!geometry(next)||next.kind!==value.kind)throw Error("Shape");onChange(next);setRaw(null);setError(false);}catch{setError(true);}}}>Stage geometry properties</Button>{error&&<Status tone="error">Enter the selected canonical geometry object. Use the source editor to change geometry kind.</Status>}</div>;
}
function seedGeometry(kind:Geometry["kind"],floor:MapFloor,closed:boolean):Geometry{
 const x=floor.bounds.x,y=floor.bounds.y,w=Math.min(1000,floor.bounds.width),h=Math.min(1000,floor.bounds.height);
 const a={x,y},b={x:x+w,y},c={x:x+w,y:y+h},d={x,y:y+h};
 if(kind==="rectangle")return {kind,bounds:{x,y,width:w,height:h}};
 if(kind==="circle"){const radius=Math.max(1,Math.floor(Math.min(w,h)/2));return {kind,center:{x:x+radius,y:y+radius},radius};}
 if(kind==="polygon")return {kind,outer:[a,b,c,d],holes:[]};
 if(kind==="arc"){const radius=Math.max(1,Math.floor(Math.min(w,h)/2));return {kind,start:{x:x+radius,y},center:{x:x+radius,y:y+radius},end:{x:x+2*radius,y:y+radius},clockwise:true};}
 return {kind:"path",start:a,segments:closed?[{kind:"line",to:b},{kind:"line",to:c},{kind:"line",to:d},{kind:"line",to:a}]:[{kind:"line",to:b}],closed};
}
export function StudioMapEditor({files,validated,stage,onSelect,disabled}:{files:ReadonlyMap<string,Uint8Array>;validated:Adventure|null;stage:(edits:readonly DraftEdit[])=>void;onSelect:(path:string)=>void;disabled:boolean}){
 const manifest=editableManifest(files),maps=manifest?.maps??[];
 const [mapId,setMapId]=useState(""),[floorId,setFloorId]=useState(""),[selection,setSelection]=useState(""),[newId,setNewId]=useState(""),[newKind,setNewKind]=useState<"region"|ElementKind>("region"),[remove,setRemove]=useState(false);
 const descriptor=maps.find(m=>m.id===mapId)??maps[0];
 const map=descriptor?jsonSource<MapDocument>(files.get(descriptor.path)):null;
 const floor=mapShape(map)?map.floors.find(f=>f.id===floorId)??map.floors[0]:undefined;
 const region=floor?.regions.find(r=>"region:"+r.id===selection);
 const element=floor?.elements.find(e=>"element:"+e.id===selection);
 const selected=element??region;
 const locations=manifest?.entities.filter(e=>e.type==="location")??[];
 if(!descriptor)return <Status>No map descriptors. Start from the mapped template or import a native mapped package.</Status>;
 if(!mapShape(map)||!floor)return <Status tone="error"><p>Map properties unavailable for this source. Correct its JSON and validate.</p><Button onClick={()=>onSelect(descriptor.path)}>Open map source</Button></Status>;
 const source=map,currentFloor=floor;
 const commit=(value:MapDocument)=>{
  if(value.title!==source.title&&manifest?.schemaVersion===2)stage([replaceJson(descriptor.path,value),replaceJson("manifest.json",{...manifest,maps:manifest.maps.map(item=>item.path===descriptor.path?{...item,title:value.title}:item)})]);
  else stage([replaceJson(descriptor.path,value)]);
 };
 const updateFloor=(next:MapFloor)=>commit({...source,floors:source.floors.map(f=>f===currentFloor?next:f)});
 const change=(next:MapElement|Region)=>updateFloor({...currentFloor,...(element?{elements:currentFloor.elements.map(e=>e===element?next as MapElement:e)}:{regions:currentFloor.regions.map(r=>r===region?next as Region:r)})});
 const validatedMap=validated?.maps?.find(m=>m.id===source.id);
 const previewFloor=validatedMap?.floors.find(f=>f.id===currentFloor.id);
 const canAdd=validId(newId)&&!currentFloor.regions.some(r=>r.id===newId)&&!currentFloor.elements.some(e=>e.id===newId)&&(newKind==="region"||currentFloor.regions.length>0);
 function add(){
  if(!canAdd)return;
  if(newKind==="region"){const value:Region={id:newId,label:newId,geometry:seedGeometry("rectangle",currentFloor,true),isolated:true};updateFloor({...currentFloor,regions:[...currentFloor.regions,value]});setSelection("region:"+newId);}
  else{const registry=REGISTRY[newKind];const host=currentFloor.elements.find(e=>e.kind==="wall");const value:MapElement={id:newId,label:newId,kind:newKind,regionId:currentFloor.regions[0]!.id,geometry:seedGeometry(registry.geometries[0]!,currentFloor,registry.closed),z:0,height:Math.max(1,Math.min(1000,currentFloor.height)),material:"neutral",...((newKind==="door"||newKind==="window")&&host?{host:{wallId:host.id,start:0,end:500}}:{})};updateFloor({...currentFloor,elements:[...currentFloor.elements,value]});setSelection("element:"+newId);}
  setNewId("");
 }
 return <div className="sc-e-stack">
  <div className="sc-e-inline"><ChoiceField label="Map" value={source.id} options={maps.map(m=>({value:m.id,label:m.title}))} disabled={disabled} onChange={id=>{setMapId(id);setFloorId("");setSelection("");}}/><ChoiceField label="Floor" value={currentFloor.id} options={source.floors.map(f=>({value:f.id,label:f.label}))} disabled={disabled} onChange={id=>{setFloorId(id);setSelection("");}}/><Button onClick={()=>onSelect(descriptor.path)}>Open map source</Button></div>
  {validatedMap&&previewFloor?<StudioMapPreview map={validatedMap} floorId={previewFloor.id} {...(element?{selectedId:element.id}:{})} onSelect={id=>setSelection("element:"+id)}/>:<Status>Map preview hidden until the current saved draft validates.</Status>}
  <StudioPanel title="Map and floor properties"><StudioText label="Map title" value={source.title} disabled={disabled} onChange={title=>commit({...source,title})}/><StudioInteger label="Grid (mm)" value={source.gridMm} disabled={disabled} onChange={gridMm=>commit({...source,gridMm})}/><StudioText label="Floor label" value={currentFloor.label} disabled={disabled} onChange={label=>updateFloor({...currentFloor,label})}/><div className="sc-e-fields"><StudioInteger label="Elevation (mm)" value={currentFloor.elevation} disabled={disabled} onChange={elevation=>updateFloor({...currentFloor,elevation})}/><StudioInteger label="Floor height (mm)" value={currentFloor.height} disabled={disabled} onChange={height=>updateFloor({...currentFloor,height})}/></div><BoundsFields value={currentFloor.bounds} disabled={disabled} onChange={bounds=>updateFloor({...currentFloor,bounds})}/></StudioPanel>
  <StudioPanel title="Regions and components">
   <ChoiceField label="Map object" value={selected?selection:""} options={[{value:"",label:"Select region or component"},...currentFloor.regions.map(r=>({value:"region:"+r.id,label:"Region · "+r.label})),...currentFloor.elements.map(e=>({value:"element:"+e.id,label:e.kind+" · "+e.label}))]} disabled={disabled} onChange={setSelection}/>
   {selected&&<div className="sc-e-stack"><p className="sc-meta">{selected.id} · {selected.geometry.kind}</p><StudioText label="Object label" value={selected.label} disabled={disabled} onChange={label=>change({...selected,label})}/><ChoiceField label="Location reference" value={selected.locationId??""} options={[{value:"",label:"No location"},...locations.map(e=>({value:e.id,label:e.id}))]} disabled={disabled} onChange={id=>{const next={...selected};delete next.locationId;if(id)next.locationId=id;change(next);}}/>
    {region&&<StudioToggle label="Intentionally isolated" value={region.isolated===true} disabled={disabled} onChange={isolated=>change({...region,isolated})}/>}
    {element&&<><ChoiceField label="Region" value={element.regionId} options={currentFloor.regions.map(r=>({value:r.id,label:r.label}))} disabled={disabled} onChange={regionId=>change({...element,regionId})}/><ChoiceField label="Material" value={element.material} options={opts(MATERIALS)} disabled={disabled} onChange={material=>change({...element,material:material as Material})}/><div className="sc-e-fields"><StudioInteger label="Object z (mm)" value={element.z} disabled={disabled} onChange={z=>change({...element,z})}/><StudioInteger label="Object height (mm)" value={element.height} disabled={disabled} onChange={height=>change({...element,height})}/></div>
     {(element.kind==="door"||element.kind==="window")&&<><ChoiceField label="Host wall" value={element.host?.wallId??""} options={[{value:"",label:"Select straight host wall"},...currentFloor.elements.filter(e=>e.kind==="wall").map(e=>({value:e.id,label:e.label}))]} disabled={disabled} onChange={wallId=>{const next={...element};delete next.host;if(wallId)next.host={wallId,start:element.host?.start??0,end:element.host?.end??500};change(next);}}/>{element.host&&<div className="sc-e-fields"><StudioInteger label="Host start (mm)" value={element.host.start} disabled={disabled} onChange={start=>change({...element,host:{...element.host!,start}})}/><StudioInteger label="Host end (mm)" value={element.host.end} disabled={disabled} onChange={end=>change({...element,host:{...element.host!,end}})}/></div>}</>}
    </>}
    <ChoiceField label="Geometry kind" value={selected.geometry.kind} options={opts(element?REGISTRY[element.kind].geometries:["rectangle","circle","polygon","path"])} disabled={disabled} onChange={kind=>change({...selected,geometry:seedGeometry(kind as Geometry["kind"],currentFloor,element?REGISTRY[element.kind].closed:true)})}/>
    <GeometryFields key={selection+":"+selected.geometry.kind} value={selected.geometry} disabled={disabled} onChange={geometry=>change({...selected,geometry})}/><Button disabled={disabled} onClick={()=>setRemove(true)}>Remove selected object</Button>
   </div>}
  </StudioPanel>
  <StudioPanel title="Add region or component"><ChoiceField label="Component type" value={newKind} options={opts(["region",...KINDS])} disabled={disabled} onChange={kind=>setNewKind(kind as typeof newKind)}/><StudioText label="New object ID" value={newId} disabled={disabled} maxLength={128} onChange={setNewId}/><p className="sc-meta">Adds editable canonical geometry at the floor origin. Adjust coordinates, region and host before validation.</p><Button icon="plus" disabled={disabled||!canAdd} onClick={add}>Add map object</Button></StudioPanel>
  <StudioPanel title="Connections">{source.connections.length?source.connections.map(c=><p className="sc-meta" key={c.id}>{c.kind} · {c.from.floorId}/{c.from.regionId} → {c.to.floorId}/{c.to.regionId} · {c.elementId}</p>):<p className="sc-meta">No connections.</p>}<Button onClick={()=>onSelect(descriptor.path)}>Edit canonical connection source</Button></StudioPanel>
  {remove&&selected&&<ConfirmDialog title="Remove map object?" confirmLabel="Remove object" onCancel={()=>setRemove(false)} onConfirm={()=>{updateFloor({...currentFloor,...(element?{elements:currentFloor.elements.filter(e=>e!==element)}:{regions:currentFloor.regions.filter(r=>r!==region)})});setSelection("");setRemove(false);}}><p>{selected.label} · {selected.id}. Existing references and connections must be reviewed and repaired before approval.</p></ConfirmDialog>}
 </div>;
}
