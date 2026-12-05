import { useMemo, useRef, useState } from "react";
import type { Adventure } from "../../domain/adventure/contracts";
import { regionKey,type MapDocument,type MapSessionState,type MapAction } from "../../domain/map/contracts";
import { compileFloor } from "../../domain/map/geometry";
import { initialMapState,reduceMapState } from "../../domain/map/state";
import { projectMap } from "../../domain/map/projection";
import type { OwnerSnapshot } from "../../domain/live/contracts";
import { Button,ChoiceField,ConfirmDialog,Status } from "../../ui";
import { MapRenderer } from "../../ui/map/MapRenderer";
import { MapViewport,type MapViewportHandle } from "../../ui/map/MapViewport";
import { cameraInsideFloor } from "../../ui/map/camera";
import { LivePanel } from "../../ui/live/LivePrimitives";
import type { SendAction } from "./SharedCharacterSheet";

function DraftMap({map,snapshot,disabled,send}:{map:MapDocument;snapshot:OwnerSnapshot;disabled:boolean;send:SendAction}){
 const scope={id:snapshot.adventure.id,revision:snapshot.adventure.revision,mapId:map.id,sessionId:snapshot.id};
 const [draft,setDraft]=useState<MapSessionState>(()=>initialMapState(scope,map));
 const [error,setError]=useState<string|null>(null);
 const [confirm,setConfirm]=useState<{candidate:MapSessionState;projection:ReturnType<typeof projectMap>;version:number}|null>(null),[publishing,setPublishing]=useState(false);
 const viewport=useRef<MapViewportHandle>(null);
 const floor=map.floors.find(f=>f.id===draft.selectedFloorId)!;
 const compiled=useMemo(()=>compileFloor(map,floor.id),[map,floor.id]);
 const revealed=useMemo(()=>new Set(draft.revealed),[draft.revealed]);
 const items=useMemo(()=>compiled.elements.map(element=>({kind:element.kind,layer:element.layer,shape:element.shape,material:element.material,undisclosed:!revealed.has(regionKey(floor.id,element.regionId))})),[compiled,revealed,floor.id]);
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
 return <div className="sc-d-stack">
  <ChoiceField label="Floor" value={floor.id} disabled={disabled} options={map.floors.map(f=>({value:f.id,label:f.label}))} onChange={floorId=>change({kind:"select-floor",floorId})}/>
  <div className="sc-d-map-surface"><MapViewport controls={viewport} key={floor.id} bounds={floor.bounds}>{(view,size)=><MapRenderer items={items} view={view} theme="blueprint" gridMm={map.gridMm} grid width={size.width} height={size.height}/>}</MapViewport></div>
  <div className="sc-actions"><Button icon="zoom-in" onClick={()=>viewport.current?.zoom(1.25)}>Zoom in</Button><Button icon="zoom-out" onClick={()=>viewport.current?.zoom(.8)}>Zoom out</Button><Button icon="fit" onClick={()=>viewport.current?.fit()}>Fit floor</Button></div>
  <div className="sc-d-reveal-list" aria-label="Draft disclosed regions">{floor.regions.map(region=>{const shown=revealed.has(regionKey(floor.id,region.id));return <Button key={region.id} icon={shown?"eye":"eye-off"} aria-pressed={shown} disabled={disabled} onClick={()=>change({kind:shown?"hide":"reveal",floorId:floor.id,regionId:region.id})}>{region.label}</Button>;})}</div>
  <p className="sc-meta">Draft selection is private. Send explicitly to replace the shared projection.</p>
  {error&&<Status tone="error">{error}</Status>}
  <div className="sc-actions"><Button icon="reset" disabled={disabled} onClick={()=>change({kind:"reset"})}>Clear draft</Button><Button icon="project" variant="primary" disabled={disabled||publishing||!draft.revealed.length} onClick={reviewPublication}>Send to projection</Button></div>
  {confirm&&<ConfirmDialog title="Publish disclosed map?" confirmLabel="Send projection" onCancel={()=>setConfirm(null)} pending={publishing} confirmDisabled={disabled||confirm.version!==snapshot.version} onConfirm={()=>{if(!disabled&&!publishing)void publish();}}><p>Only the reviewed camera and disclosed regions will be published. This replaces the existing shared view.</p>{!publishing&&confirm.version!==snapshot.version&&<p>Shared state changed. Cancel and review the projection again.</p>}</ConfirmDialog>}
 </div>;
}
export function DirectorProjection({adventure,snapshot,disabled,send}:{adventure:Adventure|null;snapshot:OwnerSnapshot;disabled:boolean;send:SendAction}){
 const maps=adventure?.maps??[];
 const [id,setId]=useState("");
 const map=maps.find(m=>m.id===id)??maps[0];
 return <LivePanel title="Projection" action={<Button icon="eye-off" disabled={disabled||snapshot.projection.blackout} onClick={()=>void send({kind:"blackout"})}>Blackout</Button>}>
  <p className="sc-meta">{snapshot.projection.blackout?"Blackout confirmed":"Published map · "+snapshot.projection.shapes.length+" shapes"}</p>
  {map?<><ChoiceField label="Map" value={map.id} disabled={disabled} options={maps.map(m=>({value:m.id,label:m.title}))} onChange={setId}/><DraftMap key={map.id} map={map} snapshot={snapshot} disabled={disabled} send={send}/></>:<Status>Load the exact local adventure to prepare a map.</Status>}
 </LivePanel>;
}
