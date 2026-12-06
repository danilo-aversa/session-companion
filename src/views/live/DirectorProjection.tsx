import { useEffect,useMemo, useRef, useState,useLayoutEffect } from "react";
import {useDMNavigationLock} from "../../app/dm-navigation";
import type {ContextRef} from "../../domain/session-tools/contracts";
import type { Adventure } from "../../domain/adventure/contracts";
import { regionKey,type MapDocument,type MapSessionState,type MapAction,type Layer } from "../../domain/map/contracts";
import { compileFloor } from "../../domain/map/geometry";
import { initialMapState,reduceMapState } from "../../domain/map/state";
import { projectMap } from "../../domain/map/projection";
import type { OwnerSnapshot } from "../../domain/live/contracts";
import { IconButton,ChoiceField,ConfirmDialog,SearchField,Status } from "../../ui";
import { MapRenderer } from "../../ui/map/MapRenderer";
import {readMapAppearance} from "../../app/preferences";
import { MapViewport,type MapViewportHandle } from "../../ui/map/MapViewport";
import { cameraInsideFloor,type ViewRect } from "../../ui/map/camera";
import { MapFrame } from "../../ui/map/MapFrame";
import { MAP_LAYERS,MapLayerControls,MapTools } from "../../ui/map/MapControls";
import "../../ui/map/map.css";
import type {PlayMapIntent} from "../../app/play-navigation";
import type { SendAction } from "./SharedCharacterSheet";

function DraftMap({map,maps,onMap,snapshot,disabled,send,onBack,backDisabled,active,intent,onReader,onTools}:{map:MapDocument;active:boolean;intent:PlayMapIntent|null;maps:readonly MapDocument[];onMap:(id:string)=>void;snapshot:OwnerSnapshot;disabled:boolean;send:SendAction;onBack:()=>void;backDisabled:boolean;onReader?:()=>void;onTools:(context:ContextRef|undefined)=>void}){
 const scope={id:snapshot.adventure.id,revision:snapshot.adventure.revision,mapId:map.id,sessionId:snapshot.id};
 const [draft,setDraft]=useState<MapSessionState>(()=>initialMapState(scope,map));
 const [error,setError]=useState<string|null>(null);
 const [confirm,setConfirm]=useState<{candidate:MapSessionState;projection:ReturnType<typeof projectMap>;version:number}|null>(null),[publishing,setPublishing]=useState(false);
 const viewport=useRef<MapViewportHandle>(null),appliedIntent=useRef<number|null>(null),focusIntent=useRef<{floorId:string;regionId:string}|null>(null);
 useDMNavigationLock(active&&(!!confirm||publishing));
 const [grid,setGrid]=useState(true),[labels,setLabels]=useState(false),[query,setQuery]=useState("");
 const [cameras,setCameras]=useState<Record<string,ViewRect>>({}),[selections,setSelections]=useState<Record<string,string>>({});
 const theme=readMapAppearance();
 const [layers,setLayers]=useState<ReadonlySet<Layer>>(()=>new Set(MAP_LAYERS.map(x=>x.id)));
 const floor=map.floors.find(f=>f.id===draft.selectedFloorId)!;
 const selected=selections[floor.id]??"";
 const setSelected=(id:string)=>setSelections(old=>({...old,[floor.id]:id}));
 useEffect(()=>{if(!active||!intent||appliedIntent.current===intent.ticket||intent.mapId!==map.id)return;appliedIntent.current=intent.ticket;if(!intent.floorId)return;const target=map.floors.find(f=>f.id===intent.floorId);if(!target)return;setDraft(old=>old.selectedFloorId===target.id?old:reduceMapState(old,map,{kind:"select-floor",floorId:target.id}));if(intent.regionId&&target.regions.some(r=>r.id===intent.regionId)){focusIntent.current={floorId:target.id,regionId:intent.regionId};setSelections(old=>({...old,[target.id]:intent.regionId!}));}},[active,intent,map]);
 const compiled=useMemo(()=>compileFloor(map,floor.id),[map,floor.id]);
 const revealed=useMemo(()=>new Set(draft.revealed),[draft.revealed]);
 useLayoutEffect(()=>{const target=focusIntent.current;if(!active||!target||target.floorId!==floor.id||!viewport.current)return;const region=compiled.regions.find(r=>r.id===target.regionId);if(region){focusIntent.current=null;const b=region.shape.bounds,pad=Math.max(map.gridMm,Math.min(b.width,b.height)*.12);viewport.current.fitBounds({x:b.x-pad,y:b.y-pad,width:b.width+pad*2,height:b.height+pad*2});}},[active,floor.id,selections,compiled,map.gridMm]);
 const items=useMemo(()=>compiled.elements.filter(element=>layers.has(element.layer)).map(element=>({kind:element.kind,layer:element.layer,shape:element.shape,material:element.material,undisclosed:!revealed.has(regionKey(floor.id,element.regionId))})),[compiled,revealed,floor.id,layers]);
 const regions=useMemo(()=>compiled.regions.map(r=>({shape:r.shape,label:r.label,revealed:revealed.has(regionKey(floor.id,r.id)),selected:selected===r.id,onSelect:()=>setSelected(r.id)})),[compiled,revealed,floor.id,selected]);
 function change(action:MapAction){if(disabled||publishing||confirm)return;try{setDraft(reduceMapState(draft,map,action));setError(null);}catch{setError("Invalid map selection.");}}
 function focusSelected(){const region=compiled.regions.find(r=>r.id===selected);if(region)viewport.current?.fitBounds(region.shape.bounds);}
 const selectedRegion=floor.regions.find(r=>r.id===selected);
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
 const locked=disabled||publishing||!!confirm;
 if(!active)return null;
 return <div>
  <MapFrame scope="director" title={map.title} mapChoice={{value:map.id,options:maps.map(m=>({value:m.id,label:m.title})),onChange:onMap}} locked={locked} toolbar={<>
   <IconButton label="Back to Director" icon="back" disabled={backDisabled||publishing||!!confirm} onClick={onBack}/>
   {onReader&&<IconButton label="Open adventure Reader" icon="book" disabled={locked} onClick={onReader}/>}
   <IconButton label="Open session tools" icon="reference" disabled={locked} onClick={()=>onTools(selectedRegion?{kind:"region",ref:{mapId:map.id,floorId:floor.id,regionId:selectedRegion.id}}:undefined)}/>
   <MapTools grid={grid} onGrid={()=>setGrid(v=>!v)} labels={labels} onLabels={()=>setLabels(v=>!v)} onFit={()=>viewport.current?.fit()} onFitRevealed={fitRevealed} onZoom={factor=>viewport.current?.zoom(factor)}/>
   {map.floors.length>1&&<ChoiceField label="Floor" value={floor.id} disabled={locked} options={map.floors.map(f=>({value:f.id,label:f.label}))} onChange={floorId=>change({kind:"select-floor",floorId})}/>}
   <IconButton label="Send to projection" icon="upload" variant="primary" disabled={locked||!compiled.regions.some(r=>revealed.has(regionKey(floor.id,r.id)))} onClick={reviewPublication}/>
   <IconButton label="Blackout" icon="eye-off" disabled={locked||snapshot.projection.blackout} onClick={()=>void send({kind:"blackout"})}/>
  </>} status={error?<Status tone="error">{error}</Status>:publishing?<Status>Confirming projection…</Status>:disabled?<Status>Read only · return to Director to recover the session before publishing</Status>:null} tabs={[
   {id:"regions",label:"Regions",icon:"map",content:<section aria-label="Draft disclosed regions"><div className="sc-map-region-actions"><span>{selectedRegion?.label??"Select a region"} · {compiled.regions.filter(r=>revealed.has(regionKey(floor.id,r.id))).length}/{floor.regions.length} revealed in draft</span><IconButton label="Fit selected region" icon="fit" disabled={!selectedRegion} onClick={focusSelected}/></div>{(floor.regions.length>8||query)&&<SearchField label="Search regions" value={query} onChange={setQuery}/>}<ul className="sc-b-regions">{floor.regions.filter(r=>r.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map(region=>{const shown=revealed.has(regionKey(floor.id,region.id));return <li key={region.id}><button type="button" className="sc-play-room-select" aria-current={selected===region.id?"true":undefined} onClick={()=>setSelected(region.id)}>{region.label}<span className="sc-visually-hidden">{shown?" · Revealed":" · Hidden"}</span></button><IconButton label={(shown?"Hide ":"Reveal ")+region.label} icon={shown?"eye":"eye-off"} aria-pressed={shown} disabled={locked} onClick={()=>{setSelected(region.id);change({kind:shown?"hide":"reveal",floorId:floor.id,regionId:region.id});}}/></li>;})}</ul></section>},
   {id:"layers",label:"Layers",icon:"layers",content:<MapLayerControls visible={layers} onToggle={layer=>setLayers(old=>{const next=new Set(old);if(next.has(layer))next.delete(layer);else next.add(layer);return next;})}/>},
   {id:"session",label:"Session & projection",icon:"project",content:<section aria-label="Projection status"><p role="status">{snapshot.projection.blackout?"Blackout confirmed":"Published map · "+snapshot.projection.shapes.length+" shapes"}</p><div className="sc-b-panel-heading"><span>Clear draft (does not change projection)</span><IconButton label="Clear draft" icon="reset" disabled={locked} onClick={()=>change({kind:"reset"})}/></div></section>}
  ]}>
    <MapViewport controls={viewport} key={floor.id} bounds={floor.bounds} view={cameras[floor.id]??null} onView={view=>setCameras(old=>({...old,[floor.id]:view}))}>{(view,size)=><MapRenderer items={items} regions={regions} view={view} theme={theme} gridMm={map.gridMm} grid={grid} labels={labels} width={size.width} height={size.height}/>}</MapViewport>
  </MapFrame>
  {confirm&&<ConfirmDialog title="Publish disclosed map?" confirmLabel="Send projection" onCancel={()=>setConfirm(null)} pending={publishing} confirmDisabled={disabled||confirm.version!==snapshot.version} onConfirm={()=>{if(!disabled&&!publishing)void publish();}}><p>Only the reviewed camera and disclosed regions will be published. This replaces the existing shared view.</p>{!publishing&&confirm.version!==snapshot.version&&<p>Shared state changed. Cancel and review the projection again.</p>}</ConfirmDialog>}
 </div>;
}
export function DirectorProjection({adventure,snapshot,disabled,send,onBack,backDisabled,active=true,intent=null,onReader,onTools}:{adventure:Adventure|null;snapshot:OwnerSnapshot;disabled:boolean;send:SendAction;onBack:()=>void;backDisabled:boolean;active?:boolean;intent?:PlayMapIntent|null;onReader?:()=>void;onTools:(context:ContextRef|undefined)=>void}){
 const maps=adventure?.maps??[];const appliedMapIntent=useRef<number|null>(null);
 const [id,setId]=useState(""),[visited,setVisited]=useState<ReadonlySet<string>>(()=>new Set());
 const map=maps.find(m=>m.id===id)??maps[0];
 function choose(next:string){setId(next);setVisited(old=>new Set([...old,next]));}
 useEffect(()=>{if(map)setVisited(old=>old.has(map.id)?old:new Set([...old,map.id]));},[map?.id]);
 useEffect(()=>{if(active&&intent&&appliedMapIntent.current!==intent.ticket&&maps.some(m=>m.id===intent.mapId)){appliedMapIntent.current=intent.ticket;choose(intent.mapId);}},[active,intent,maps]);
 return maps.length?<>{maps.filter(m=>m.id===map?.id||visited.has(m.id)).map(m=><DraftMap key={m.id} map={m} maps={maps} active={active&&m.id===map?.id} intent={intent?.mapId===m.id?intent:null} onMap={choose} snapshot={snapshot} disabled={disabled} send={send} onBack={onBack} backDisabled={backDisabled} {...(onReader?{onReader}:{})} onTools={onTools}/>)}</>:active?<Status>No map</Status>:null;
}
