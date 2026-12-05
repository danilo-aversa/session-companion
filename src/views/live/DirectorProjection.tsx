import { useMemo, useRef, useState } from "react";
import type { Adventure } from "../../domain/adventure/contracts";
import { regionKey,type MapDocument,type MapSessionState,type MapAction,type Layer } from "../../domain/map/contracts";
import { compileFloor } from "../../domain/map/geometry";
import { initialMapState,reduceMapState } from "../../domain/map/state";
import { projectMap } from "../../domain/map/projection";
import type { OwnerSnapshot } from "../../domain/live/contracts";
import { IconButton,ChoiceField,ConfirmDialog,SearchField,Status } from "../../ui";
import { MapRenderer,type MapTheme } from "../../ui/map/MapRenderer";
import { MapViewport,type MapViewportHandle } from "../../ui/map/MapViewport";
import { cameraInsideFloor } from "../../ui/map/camera";
import { MapFrame } from "../../ui/map/MapFrame";
import { MAP_LAYERS,MapLayerControls,MapTools } from "../../ui/map/MapControls";
import "../../ui/map/map.css";
import type { SendAction } from "./SharedCharacterSheet";

function DraftMap({map,maps,onMap,snapshot,disabled,send,onBack,backDisabled}:{map:MapDocument;maps:readonly MapDocument[];onMap:(id:string)=>void;snapshot:OwnerSnapshot;disabled:boolean;send:SendAction;onBack:()=>void;backDisabled:boolean}){
 const scope={id:snapshot.adventure.id,revision:snapshot.adventure.revision,mapId:map.id,sessionId:snapshot.id};
 const [draft,setDraft]=useState<MapSessionState>(()=>initialMapState(scope,map));
 const [error,setError]=useState<string|null>(null);
 const [confirm,setConfirm]=useState<{candidate:MapSessionState;projection:ReturnType<typeof projectMap>;version:number}|null>(null),[publishing,setPublishing]=useState(false);
 const viewport=useRef<MapViewportHandle>(null);
 const [grid,setGrid]=useState(true),[labels,setLabels]=useState(false),[theme,setTheme]=useState<MapTheme>("blueprint"),[query,setQuery]=useState(""),[selected,setSelected]=useState("");
 const [layers,setLayers]=useState<ReadonlySet<Layer>>(()=>new Set(MAP_LAYERS.map(x=>x.id)));
 const floor=map.floors.find(f=>f.id===draft.selectedFloorId)!;
 const compiled=useMemo(()=>compileFloor(map,floor.id),[map,floor.id]);
 const revealed=useMemo(()=>new Set(draft.revealed),[draft.revealed]);
 const items=useMemo(()=>compiled.elements.filter(element=>layers.has(element.layer)).map(element=>({kind:element.kind,layer:element.layer,shape:element.shape,material:element.material,undisclosed:!revealed.has(regionKey(floor.id,element.regionId))})),[compiled,revealed,floor.id,layers]);
 const regions=useMemo(()=>compiled.regions.map(r=>({shape:r.shape,label:r.label,revealed:revealed.has(regionKey(floor.id,r.id)),selected:selected===r.id,onSelect:()=>setSelected(r.id)})),[compiled,revealed,floor.id,selected]);
 function change(action:MapAction){try{setDraft(reduceMapState(draft,map,action));setError(null);}catch{setError("Invalid map selection.");}}
 function reviewPublication(){
  if(disabled||publishing)return;
  setError(null);
  try{
   const camera=cameraInsideFloor(viewport.current?.currentView()??null,floor.bounds);
   if(!camera)throw Error("Fit or pan to the floor before sending.");
   const candidate=reduceMapState(reduceMapState(draft,map,{kind:"send",floorId:floor.id,camera}),map,{kind:"blackout",value:false});
   const projection=projectMap(map,candidate);
   if(projection.blackout)throw Error("The selected view has no disclosed map.");
   setConfirm({candidate,projection,version:snapshot.version});
  }catch(e){setError(e instanceof Error?e.message:"Projection rejected.");}
 }
 async function publish(){
  if(disabled||publishing||!confirm)return;
  const reviewed=confirm;
  if(reviewed.version!==snapshot.version){setConfirm(null);setError("Shared session changed. Review the projection before confirming again.");return;}
  setPublishing(true);setError(null);
  try{if(await send({kind:"publish",projection:reviewed.projection})){setDraft(reviewed.candidate);setError(null);}else setError("Projection not confirmed. Review the shared session status and send the retained draft again only after confirmation.");}
  catch(e){setError(e instanceof Error?e.message:"Projection rejected.");}
  finally{setPublishing(false);setConfirm(null);}
 }
 const disclosed=compiled.regions.filter(r=>revealed.has(regionKey(floor.id,r.id))).map(r=>r.shape.bounds);
 function fitRevealed(){if(!disclosed.length){viewport.current?.fit();return;}const x=Math.min(...disclosed.map(b=>b.x)),y=Math.min(...disclosed.map(b=>b.y));viewport.current?.fitBounds({x,y,width:Math.max(...disclosed.map(b=>b.x+b.width))-x,height:Math.max(...disclosed.map(b=>b.y+b.height))-y});}
 const locked=disabled||publishing;
 return <div>
  <MapFrame scope="director" title={map.title} locked={publishing} toolbar={<>
   <IconButton label="Back to Director" icon="back" disabled={backDisabled||publishing} onClick={onBack}/>
   <MapTools grid={grid} onGrid={()=>setGrid(v=>!v)} theme={theme} onTheme={setTheme} labels={labels} onLabels={()=>setLabels(v=>!v)} onFit={()=>viewport.current?.fit()} onFitRevealed={fitRevealed} onZoom={factor=>viewport.current?.zoom(factor)}/>
   <ChoiceField label="Map" value={map.id} disabled={locked} options={maps.map(m=>({value:m.id,label:m.title}))} onChange={onMap}/>
   <ChoiceField label="Floor" value={floor.id} disabled={locked} options={map.floors.map(f=>({value:f.id,label:f.label}))} onChange={floorId=>{setSelected("");change({kind:"select-floor",floorId});}}/>
   <IconButton label="Send to projection" icon="upload" variant="primary" disabled={locked||!draft.revealed.length} onClick={reviewPublication}/>
   <IconButton label="Blackout" icon="eye-off" disabled={locked||snapshot.projection.blackout} onClick={()=>void send({kind:"blackout"})}/>
  </>} status={error?<Status tone="error">{error}</Status>:locked?<Status>Shared changes unavailable until the Director confirms the current state.</Status>:null} tabs={[
   {id:"regions",label:"Regions",icon:"map",content:<section aria-label="Draft disclosed regions"><SearchField label="Search regions" value={query} onChange={setQuery}/><ul className="sc-b-regions">{floor.regions.filter(r=>r.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map(region=>{const shown=revealed.has(regionKey(floor.id,region.id));return <li key={region.id}><span className="sc-b-region-copy">{region.label}<span className="sc-visually-hidden">{shown?" · Revealed":" · Hidden"}</span></span><IconButton label={region.label} icon={shown?"eye":"eye-off"} aria-pressed={shown} disabled={locked} onClick={()=>{setSelected(region.id);change({kind:shown?"hide":"reveal",floorId:floor.id,regionId:region.id});}}/></li>;})}</ul></section>},
   {id:"layers",label:"Layers",icon:"layers",content:<MapLayerControls visible={layers} onToggle={layer=>setLayers(old=>{const next=new Set(old);if(next.has(layer))next.delete(layer);else next.add(layer);return next;})}/>},
   {id:"session",label:"Session & projection",icon:"project",content:<section aria-label="Projection status"><p role="status">{snapshot.projection.blackout?"Blackout confirmed":"Published map · "+snapshot.projection.shapes.length+" shapes"}</p><p className="sc-meta">Private draft. Publish explicitly.</p><div className="sc-b-panel-heading"><span>Clear draft</span><IconButton label="Clear draft" icon="reset" disabled={locked} onClick={()=>change({kind:"reset"})}/></div></section>}
  ]}>
    <MapViewport controls={viewport} key={floor.id} bounds={floor.bounds}>{(view,size)=><MapRenderer items={items} regions={regions} view={view} theme={theme} gridMm={map.gridMm} grid={grid} labels={labels} width={size.width} height={size.height}/>}</MapViewport>
  </MapFrame>
  {confirm&&<ConfirmDialog title="Publish disclosed map?" confirmLabel="Send projection" onCancel={()=>setConfirm(null)} pending={publishing} confirmDisabled={disabled||confirm.version!==snapshot.version} onConfirm={()=>{if(!disabled&&!publishing)void publish();}}><p>Only the reviewed camera and disclosed regions will be published. This replaces the existing shared view.</p>{!publishing&&confirm.version!==snapshot.version&&<p>Shared state changed. Cancel and review the projection again.</p>}</ConfirmDialog>}
 </div>;
}
export function DirectorProjection({adventure,snapshot,disabled,send,onBack,backDisabled}:{adventure:Adventure|null;snapshot:OwnerSnapshot;disabled:boolean;send:SendAction;onBack:()=>void;backDisabled:boolean}){
 const maps=adventure?.maps??[];
 const [id,setId]=useState("");
 const map=maps.find(m=>m.id===id)??maps[0];
 return map?<DraftMap key={map.id} map={map} maps={maps} onMap={setId} snapshot={snapshot} disabled={disabled} send={send} onBack={onBack} backDisabled={backDisabled}/>:<Status>Load the exact local adventure to prepare a map.</Status>;
}
