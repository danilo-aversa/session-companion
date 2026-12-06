import { useEffect,useMemo, useRef, useState,useLayoutEffect,type MouseEvent } from "react";
import {useDMNavigationLock} from "../../app/dm-navigation";
import type {ContextRef} from "../../domain/session-tools/contracts";
import type { Adventure } from "../../domain/adventure/contracts";
import { regionKey,type MapDocument,type MapSessionState,type MapAction,type MapStateStore,type Layer } from "../../domain/map/contracts";
import { compileFloor } from "../../domain/map/geometry";
import { initialMapState,reduceMapState } from "../../domain/map/state";
import { projectMap } from "../../domain/map/projection";
import {openMapStateStore,withMapDraftFence} from "../../data/map-state";
import type {DirectoryRepository} from "../../data/directory-repository";
import type { OwnerSnapshot } from "../../domain/live/contracts";
import { Button,IconButton,ChoiceField,ConfirmDialog,SearchField,Status,Glyph,type GlyphName } from "../../ui";
import { MapRenderer } from "../../ui/map/MapRenderer";
import {readMapAppearance} from "../../app/preferences";
import { MapViewport,type MapViewportHandle } from "../../ui/map/MapViewport";
import { cameraInsideFloor,type ViewRect } from "../../ui/map/camera";
import { MapFrame } from "../../ui/map/MapFrame";
import { MAP_LAYERS,MapLayerControls } from "../../ui/map/MapControls";
import "../../ui/map/map.css";
import type {PlayMapIntent} from "../../app/play-navigation";
import type { SendAction } from "./SharedCharacterSheet";

type GridAppearance={color:string;opacity:number};
const defaultGrid:GridAppearance={color:"#9aa9df",opacity:.14};
const gridKey="session-companion:director-grid:v1";
function readGrid():GridAppearance{try{const x=JSON.parse(localStorage.getItem(gridKey)??"null");if(x&&typeof x.color==="string"&&/^#[a-f0-9]{6}$/i.test(x.color)&&typeof x.opacity==="number"&&Number.isFinite(x.opacity))return {color:x.color,opacity:Math.max(0,Math.min(1,x.opacity))};}catch{/* display-only preference */}return {...defaultGrid};}
type ContextAction={label:string;icon:GlyphName;disabled?:boolean;run:()=>void};
function RegionContextMenu({x,y,title,actions,onClose}:{x:number;y:number;title:string;actions:readonly ContextAction[];onClose:()=>void}){
 const ref=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{const node=ref.current;if(!node)return;const place=()=>{const r=node.getBoundingClientRect();node.style.left=Math.max(8,Math.min(x,window.innerWidth-r.width-8))+"px";node.style.top=Math.max(8,Math.min(y,window.innerHeight-r.height-8))+"px"};place();node.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({preventScroll:true});window.addEventListener("resize",place);return()=>window.removeEventListener("resize",place)},[x,y,title]);
 useEffect(()=>{const outside=(e:PointerEvent)=>{if(e.target instanceof Node&&!ref.current?.contains(e.target))onClose()};const wheel=()=>onClose();const key=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();onClose();}else if(e.key==="Tab"){onClose()}};window.addEventListener("pointerdown",outside,true);window.addEventListener("wheel",wheel,true);window.addEventListener("keydown",key,true);return()=>{window.removeEventListener("pointerdown",outside,true);window.removeEventListener("wheel",wheel,true);window.removeEventListener("keydown",key,true)}},[onClose]);
 return <div ref={ref} className="sc-region-context-menu" role="menu" aria-label={title} style={{left:x,top:y}} onContextMenu={e=>e.preventDefault()} onKeyDown={e=>{if(!["ArrowUp","ArrowDown","Home","End"].includes(e.key))return;e.preventDefault();const buttons=Array.from(ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")??[]);if(!buttons.length)return;const at=buttons.indexOf(document.activeElement as HTMLButtonElement);buttons[e.key==="Home"?0:e.key==="End"?buttons.length-1:(at+(e.key==="ArrowDown"?1:-1)+buttons.length)%buttons.length]?.focus()}}><div className="sc-region-menu-title">{title}</div>{actions.map(action=><button key={action.label} type="button" role="menuitem" disabled={action.disabled} onClick={()=>{onClose();action.run()}}><Glyph name={action.icon}/><span>{action.label}</span></button>)}</div>;
}

function DraftMap({adventure,map,maps,onMap,snapshot,disabled,send,onBack,backDisabled,active,intent,onReader,onTools,repository,onProjectionTarget,gridAppearance,onGridAppearance}:{gridAppearance:GridAppearance;onGridAppearance:(value:GridAppearance)=>void;repository?:DirectoryRepository;onProjectionTarget?:((node:HTMLDivElement|null)=>void)|undefined;adventure:Adventure|null;map:MapDocument;active:boolean;intent:PlayMapIntent|null;maps:readonly MapDocument[];onMap:(id:string)=>void;snapshot:OwnerSnapshot;disabled:boolean;send:SendAction;onBack:()=>void;backDisabled:boolean;onReader?:()=>void;onTools:(context:ContextRef|undefined)=>void}){
 const scope=useMemo(()=>({id:snapshot.adventure.id,revision:snapshot.adventure.revision,mapId:map.id,sessionId:snapshot.id}),[snapshot.adventure.id,snapshot.adventure.revision,map.id,snapshot.id]);
 const [draft,setDraft]=useState<MapSessionState>(()=>initialMapState(scope,map));
 const [error,setError]=useState<string|null>(null);
 const currentDraft=useRef(draft),draftStore=useRef<MapStateStore|null>(null),draftLife=useRef(0),draftWriting=useRef(false);
 const [draftReady,setDraftReady]=useState(!repository),[draftBusy,setDraftBusy]=useState(false),[draftRetry,setDraftRetry]=useState(0);
 function acceptDraft(next:MapSessionState){currentDraft.current=next;setDraft(next);}
 const [confirm,setConfirm]=useState<{candidate:MapSessionState;projection:ReturnType<typeof projectMap>;version:number;draftVersion:number;base:MapSessionState}|null>(null),[publishing,setPublishing]=useState(false);
 const viewport=useRef<MapViewportHandle>(null),appliedIntent=useRef<number|null>(null),focusIntent=useRef<{ticket:number;floorId:string;regionId:string}|null>(null);
 const currentIntent=useRef<{active:boolean;ticket:number|null}>({active,ticket:intent?.ticket??null}),pendingIntent=useRef<{ticket:number;life:number}|null>(null);const [intentCycle,setIntentCycle]=useState(0);
 useLayoutEffect(()=>{currentIntent.current={active,ticket:intent?.ticket??null};if(focusIntent.current?.ticket!==intent?.ticket)focusIntent.current=null;},[active,intent?.ticket]);
 useDMNavigationLock(active&&(!!confirm||publishing||draftBusy));
 const [zoomPercent,setZoomPercent]=useState(100);
 const [grid,setGrid]=useState(true),[labels,setLabels]=useState(true),[query,setQuery]=useState("");
 const [openInspector,setOpenInspector]=useState(0);
 const [contextMenu,setContextMenu]=useState<{id:string;floorId:string;x:number;y:number}|null>(null);
 const [cameras,setCameras]=useState<Record<string,ViewRect>>({}),[selections,setSelections]=useState<Record<string,string>>({});
 useEffect(()=>{
  const life=++draftLife.current;let opened:MapStateStore|undefined;draftWriting.current=false;draftStore.current=null;setConfirm(null);setPublishing(false);setDraftReady(!repository);setDraftBusy(!!repository);setError(null);
  if(!repository){acceptDraft(initialMapState(scope,map));return()=>{draftLife.current++;};}
  void openMapStateStore(repository).then(async store=>{opened=store;if(life!==draftLife.current){store.close();return;}const saved=await store.get(scope,map);if(life!==draftLife.current)return;draftStore.current=store;acceptDraft(saved);if(saved.camera)setCameras(old=>({...old,[saved.projectedFloorId]:saved.camera!.bounds}));setDraftReady(true);},e=>{throw e;}).catch(e=>{if(life===draftLife.current)setError(e instanceof Error?e.message:"Map draft unavailable.");}).finally(()=>{if(life===draftLife.current)setDraftBusy(false);});
  return()=>{draftLife.current++;draftStore.current=null;opened?.close();};
 },[repository,scope,map,draftRetry]);
 const theme=readMapAppearance();
 const [layers,setLayers]=useState<ReadonlySet<Layer>>(()=>new Set(MAP_LAYERS.map(x=>x.id)));
 const floor=map.floors.find(f=>f.id===draft.selectedFloorId)!;
 const selected=selections[floor.id]??floor.regions[0]?.id??"";
 const setSelected=(id:string)=>setSelections(old=>({...old,[floor.id]:id}));
 useEffect(()=>{setContextMenu(null)},[active,floor.id]);
 useEffect(()=>{
  if(!active||!intent||!draftReady||draftBusy||draftWriting.current||disabled||publishing||confirm||appliedIntent.current===intent.ticket||intent.mapId!==map.id)return;
  if(!intent.floorId){appliedIntent.current=intent.ticket;return;}
  const target=map.floors.find(f=>f.id===intent.floorId);if(!target){appliedIntent.current=intent.ticket;return;}
  const life=draftLife.current;if(pendingIntent.current?.life===life)return;
  const attempt={ticket:intent.ticket,life};pendingIntent.current=attempt;
  const current=()=>life===draftLife.current&&currentIntent.current.active&&currentIntent.current.ticket===attempt.ticket;
  void (async()=>{try{
   if(currentDraft.current.selectedFloorId!==target.id&&!await applyDraft({kind:"select-floor",floorId:target.id})){
    // Do not consume a navigation ticket whose durable floor selection failed.
    // Require explicit reload instead of an unbounded retry loop.
    if(current())setDraftReady(false);return;
   }
   if(!current())return;appliedIntent.current=attempt.ticket;
   if(!intent.regionId||!target.regions.some(r=>r.id===intent.regionId))return;
   focusIntent.current={ticket:attempt.ticket,floorId:target.id,regionId:intent.regionId};setSelections(old=>({...old,[target.id]:intent.regionId!}));
  }finally{if(pendingIntent.current===attempt){pendingIntent.current=null;if(life===draftLife.current)setIntentCycle(n=>n+1);}}})();
 },[active,intent,map,draftReady,draftBusy,disabled,publishing,confirm,intentCycle]);
 const compiled=useMemo(()=>compileFloor(map,floor.id),[map,floor.id]);
 const revealed=useMemo(()=>new Set(draft.revealed),[draft.revealed]);
 useLayoutEffect(()=>{const target=focusIntent.current;if(!active||!target||target.ticket!==currentIntent.current.ticket||target.floorId!==floor.id||!viewport.current)return;const region=compiled.regions.find(r=>r.id===target.regionId);if(region){focusIntent.current=null;const b=region.shape.bounds,pad=Math.max(map.gridMm,Math.min(b.width,b.height)*.12);viewport.current.fitBounds({x:b.x-pad,y:b.y-pad,width:b.width+pad*2,height:b.height+pad*2});}},[active,floor.id,selections,compiled,map.gridMm]);
 const items=useMemo(()=>compiled.elements.filter(element=>layers.has(element.layer)).map(element=>({id:element.id,regionId:element.regionId,kind:element.kind,layer:element.layer,shape:element.shape,material:element.material,undisclosed:!revealed.has(regionKey(floor.id,element.regionId))})),[compiled,revealed,floor.id,layers]);
 const sceneBounds=useMemo(()=>{let x=Infinity,y=Infinity,right=-Infinity,bottom=-Infinity;for(const row of [...compiled.regions,...compiled.elements]){const b=row.shape.bounds;x=Math.min(x,b.x);y=Math.min(y,b.y);right=Math.max(right,b.x+b.width);bottom=Math.max(bottom,b.y+b.height);}return Number.isFinite(x+y+right+bottom)&&right>x&&bottom>y?{x,y,width:right-x,height:bottom-y}:floor.bounds},[compiled,floor.bounds]);
 const regions=useMemo(()=>compiled.regions.map(r=>({id:r.id,shape:r.shape,label:r.label,revealed:revealed.has(regionKey(floor.id,r.id)),selected:selected===r.id,onSelect:()=>{setContextMenu(null);setSelected(r.id);setOpenInspector(n=>n+1)},onContextMenu:(event:MouseEvent<SVGPathElement>)=>{event.preventDefault();event.stopPropagation();setContextMenu({id:r.id,floorId:floor.id,x:event.clientX,y:event.clientY})}})),[compiled,revealed,floor.id,selected]);
 async function applyDraft(action:MapAction):Promise<boolean>{
  if(disabled||publishing||confirm||!draftReady||draftWriting.current)return false;const life=draftLife.current,store=draftStore.current;
  if(repository&&!store)return false;draftWriting.current=true;setDraftBusy(true);setError(null);
  try{const before=currentDraft.current,next=store?await store.apply(scope,map,before.version,action):reduceMapState(before,map,action);if(life!==draftLife.current)return false;acceptDraft(next);return true;}
  catch(e){if(life===draftLife.current){setError(e instanceof Error?e.message:"Map draft save not confirmed.");if(store)try{const latest=await store.get(scope,map);if(life===draftLife.current)acceptDraft(latest);}catch{if(life===draftLife.current)setDraftReady(false);}}return false;}
  finally{if(life===draftLife.current){draftWriting.current=false;setDraftBusy(false);}}
 }
 function change(action:MapAction){void applyDraft(action);}
 function focusRegion(id:string){const region=compiled.regions.find(r=>r.id===id);if(region){const b=region.shape.bounds,pad=Math.max(map.gridMm,Math.min(b.width,b.height)*.12);viewport.current?.fitBounds({x:b.x-pad,y:b.y-pad,width:b.width+pad*2,height:b.height+pad*2})}}
 function focusSelected(){focusRegion(selected)}
 const selectedRegion=floor.regions.find(r=>r.id===selected);
 const selectedDescription=selectedRegion?.locationId?adventure?.entities.find(e=>e.type==="location"&&e.id===selectedRegion.locationId)?.description:undefined;
 function reviewPublication(){
  if(disabled||publishing||!draftReady||draftWriting.current)return;
  setError(null);
  try{
   const camera=cameraInsideFloor(viewport.current?.currentView()??null,floor.bounds);
   if(!camera)throw Error("Fit or pan to the floor before sending.");
   const candidate=reduceMapState(reduceMapState(draft,map,{kind:"send",floorId:floor.id,camera}),map,{kind:"blackout",value:false});
   const projection=projectMap(map,candidate);
   if(projection.blackout)throw Error("The selected view has no disclosed map.");
   setConfirm({candidate,projection,version:snapshot.version,draftVersion:draft.version,base:structuredClone(draft)});
  }catch(e){setError(e instanceof Error?e.message:"Projection rejected.");}
 }
 async function publish(){
  if(disabled||publishing||!confirm||!draftReady||draftWriting.current)return;
  const reviewed=confirm,life=draftLife.current,store=draftStore.current;if(repository&&!store)return;
  if(reviewed.version!==snapshot.version||reviewed.draftVersion!==currentDraft.current.version){setConfirm(null);setError("Shared session changed. Review the projection before confirming again.");return;}
  draftWriting.current=true;setPublishing(true);setError(null);
  async function sendReviewed(){
   if(life!==draftLife.current)return false;
   if(store){try{const saved=await store.get(scope,map);if(life!==draftLife.current)return false;if(JSON.stringify(saved)!==JSON.stringify(reviewed.base))throw Error("Saved map draft changed. Reload and review before publishing.");}catch(e){if(life===draftLife.current)setDraftReady(false);throw e;}}
   return send({kind:"publish",projection:reviewed.projection});
  }
  try{if(await (store?withMapDraftFence(scope,sendReviewed):sendReviewed())){if(life!==draftLife.current)return;if(store){try{const saved=await store.apply(scope,map,reviewed.draftVersion,{kind:"send",floorId:reviewed.candidate.projectedFloorId,camera:reviewed.candidate.camera});if(life===draftLife.current)acceptDraft(saved);}catch{if(life===draftLife.current){setDraftReady(false);setError("Projection confirmed; private draft camera save not confirmed. Reload the map draft.");}}}else acceptDraft(reviewed.candidate);}else if(life===draftLife.current)setError("Projection not confirmed. Review the shared session status and send the retained draft again only after confirmation.");}
  catch(e){if(life===draftLife.current)setError(e instanceof Error?e.message:"Projection rejected.");}
  finally{if(life===draftLife.current){draftWriting.current=false;setPublishing(false);setConfirm(null);}}
 }
 const disclosed=compiled.regions.filter(r=>revealed.has(regionKey(floor.id,r.id))).map(r=>r.shape.bounds);
 function fitRevealed(){if(!disclosed.length){viewport.current?.fit();return;}const x=Math.min(...disclosed.map(b=>b.x)),y=Math.min(...disclosed.map(b=>b.y));viewport.current?.fitBounds({x,y,width:Math.max(...disclosed.map(b=>b.x+b.width))-x,height:Math.max(...disclosed.map(b=>b.y+b.height))-y});}
 const locked=disabled||publishing||!!confirm||!draftReady||draftBusy;
 const menuRegion=contextMenu?.floorId===floor.id?floor.regions.find(r=>r.id===contextMenu.id):undefined;
 const selectedShown=!!selectedRegion&&revealed.has(regionKey(floor.id,selectedRegion.id));
 function toggleRegion(id:string){if(locked||!floor.regions.some(r=>r.id===id))return;change({kind:revealed.has(regionKey(floor.id,id))?"hide":"reveal",floorId:floor.id,regionId:id})}
 function inspectRegion(id:string){setSelected(id);setOpenInspector(n=>n+1)}
 function regionTools(id:string){onTools({kind:"region",ref:{mapId:map.id,floorId:floor.id,regionId:id}})}
 if(!active)return null;
 return <div>
  <MapFrame scope="director" openRequest={openInspector} openRequestTab="region" drawerTitle={snapshot.title} title={map.title} mapChoice={{value:map.id,options:maps.map(m=>({value:m.id,label:m.title})),onChange:onMap}} locked={disabled||publishing||!!confirm||draftBusy} cameraToolbar={<><IconButton label="Zoom out" icon="minus" onClick={()=>viewport.current?.zoom(.8)}/><output className="sc-meta" aria-label="Map zoom">{zoomPercent}%</output><IconButton label="Zoom in" icon="plus" onClick={()=>viewport.current?.zoom(1.25)}/><IconButton label="Fit map" icon="fit" onClick={()=>viewport.current?.fit()}/><IconButton label="Toggle grid" icon="grid" aria-pressed={grid} onClick={()=>setGrid(v=>!v)}/><IconButton className="sc-blackout-control" label={snapshot.projection.blackout?"Projection blacked out":"Blackout projection"} icon="eye-off" aria-pressed={snapshot.projection.blackout} disabled={disabled||publishing||!!confirm||snapshot.projection.blackout} onClick={()=>void send({kind:"blackout"})}/></>} extraCameraControls={<><IconButton label="Fit revealed regions" icon="eye" onClick={fitRevealed}/><IconButton label="Toggle region labels" icon="notes" aria-pressed={labels} onClick={()=>setLabels(v=>!v)}/></>} quickActions={<><span className="sc-v18-projection-status" role="status">{snapshot.projection.blackout?"Projection blacked out":"Published map · "+snapshot.projection.shapes.length+" shapes"}</span><Button icon="screen" variant="primary" disabled={locked||!compiled.regions.some(r=>revealed.has(regionKey(floor.id,r.id)))} onClick={reviewPublication}>Send to projection</Button>{onProjectionTarget&&<div ref={onProjectionTarget}/>}</>} toolbar={<>
   <IconButton label="Open table" icon="person" disabled={backDisabled||publishing||!!confirm} onClick={onBack}/>
   {onReader&&<IconButton label="Open adventure Reader" icon="book" disabled={disabled||publishing||!!confirm||draftBusy} onClick={onReader}/>}
   <IconButton label="Open session tools" icon="reference" disabled={locked} onClick={()=>onTools(undefined)}/>
  </>} mapFields={map.floors.length>1?<ChoiceField label="Floor" value={floor.id} disabled={locked} options={map.floors.map(f=>({value:f.id,label:f.label}))} onChange={floorId=>change({kind:"select-floor",floorId})}/>:null} status={!draftReady?<Status tone={error?"error":"info"}>{error??"Opening saved map draft…"}{!draftBusy&&<IconButton label="Reload saved map draft" icon="reset" onClick={()=>setDraftRetry(n=>n+1)}/>}</Status>:draftBusy?<Status>Saving map draft…</Status>:error?<Status tone="error">{error}</Status>:publishing?<Status>Confirming projection…</Status>:disabled?<Status>Read only · return to Director to recover the session before publishing</Status>:null} tabs={[
   {id:"map",label:"Map tools",icon:"map",content:<>
    <section className="sc-map-option-group" aria-label="Grid appearance"><div className="sc-map-option-heading"><h3>Grid</h3><IconButton label="Reset grid appearance" icon="reset" onClick={()=>onGridAppearance({...defaultGrid})}/></div>
     <label className="sc-map-setting"><span>Visible</span><input type="checkbox" checked={grid} onChange={e=>setGrid(e.currentTarget.checked)}/></label>
     <label className="sc-map-setting"><span>Color</span><span className="sc-grid-color"><output>{gridAppearance.color.toUpperCase()}</output><input type="color" aria-label="Grid color" value={gridAppearance.color} onChange={e=>onGridAppearance({...gridAppearance,color:e.currentTarget.value})}/></span></label>
     <label className="sc-map-opacity"><span>Opacity <span className="sc-map-opacity-value">{Math.round(gridAppearance.opacity*100)}%</span></span><input type="range" aria-label="Grid opacity" min="0" max="100" step="1" value={Math.round(gridAppearance.opacity*100)} onChange={e=>onGridAppearance({...gridAppearance,opacity:Number(e.currentTarget.value)/100})}/></label>
    </section>
    <section className="sc-map-option-group" aria-label="Map layers"><h3>Layers</h3><MapLayerControls visible={layers} onToggle={layer=>setLayers(old=>{const next=new Set(old);if(next.has(layer))next.delete(layer);else next.add(layer);return next;})}/></section>
    <section className="sc-map-option-group" aria-label="Draft disclosed regions"><div className="sc-map-option-heading"><h3>Disclosure draft</h3><span className="sc-meta">{compiled.regions.filter(r=>revealed.has(regionKey(floor.id,r.id))).length}/{floor.regions.length}</span><IconButton label="Clear disclosure draft" icon="reset" disabled={locked} onClick={()=>change({kind:"reset"})}/></div>
     {(floor.regions.length>8||query)&&<SearchField label="Search regions" value={query} onChange={setQuery}/>}
     <ul className="sc-meridian-disclosure-list">{floor.regions.filter(r=>r.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map(region=>{const shown=revealed.has(regionKey(floor.id,region.id));return <li key={region.id} data-revealed={shown} data-selected={selected===region.id}><button type="button" className="sc-meridian-region-name" aria-current={selected===region.id?"true":undefined} onClick={()=>inspectRegion(region.id)}>{region.label}<span className="sc-visually-hidden">{shown?" · Revealed":" · Hidden"}</span></button><IconButton className="sc-meridian-region-eye" label={(shown?"Hide ":"Reveal ")+region.label} icon={shown?"eye":"eye-off"} aria-pressed={shown} disabled={locked} onClick={()=>{setSelected(region.id);toggleRegion(region.id)}}/></li>})}</ul>
     <p className="sc-meta">Draft changes are private until sent to projection.</p>
    </section>
   </>},
   {id:"region",label:"Selected region",icon:"reference",content:<section className="sc-map-option-group sc-selected-region" aria-label="Selected region">{selectedRegion?<><div className="sc-selected-region-heading"><h3>{selectedRegion.label}</h3><span className="sc-region-disclosure" data-visible={selectedShown}><Glyph name={selectedShown?"eye":"eye-off"}/>{selectedShown?"Revealed in draft":"Hidden in draft"}</span></div><div className="sc-selected-region-actions"><Button icon={selectedShown?"eye-off":"eye"} variant="primary" disabled={locked} onClick={()=>toggleRegion(selectedRegion.id)}>{selectedShown?"Hide region":"Reveal region"}</Button><IconButton label="Fit selected region" icon="fit" onClick={focusSelected}/><IconButton label="Region session tools" icon="reference" disabled={locked} onClick={()=>regionTools(selectedRegion.id)}/></div>{selectedDescription&&<div className="sc-selected-region-description"><h3>Description</h3><p>{selectedDescription}</p></div>}</>:<p className="sc-meta">Select a region on the map.</p>}</section>}

  ]}>
    <MapViewport controls={viewport} sceneKey={floor.id} bounds={sceneBounds} onZoomChange={setZoomPercent} view={cameras[floor.id]??null} onView={view=>setCameras(old=>({...old,[floor.id]:view}))}>{(view,size)=><MapRenderer key={floor.id} items={items} regions={regions} view={view} theme={theme} ambient gridMm={map.gridMm} grid={grid} gridColor={gridAppearance.color} gridOpacity={gridAppearance.opacity} labels={labels} width={size.width} height={size.height}/>}</MapViewport>
    {contextMenu&&menuRegion&&<RegionContextMenu x={contextMenu.x} y={contextMenu.y} title={menuRegion.label} onClose={()=>setContextMenu(null)} actions={[{label:revealed.has(regionKey(floor.id,menuRegion.id))?"Hide region (draft)":"Reveal region (draft)",icon:revealed.has(regionKey(floor.id,menuRegion.id))?"eye-off":"eye",disabled:locked,run:()=>toggleRegion(menuRegion.id)},{label:"Inspect region",icon:"reference",run:()=>inspectRegion(menuRegion.id)},{label:"Fit region",icon:"fit",run:()=>focusRegion(menuRegion.id)},{label:"Region session tools",icon:"list",disabled:locked,run:()=>regionTools(menuRegion.id)}]}/>}
  </MapFrame>
  {confirm&&<ConfirmDialog title="Publish disclosed map?" confirmLabel="Send projection" onCancel={()=>setConfirm(null)} pending={publishing} confirmDisabled={disabled||!draftReady||confirm.version!==snapshot.version||confirm.draftVersion!==currentDraft.current.version} onConfirm={()=>{if(!disabled&&!publishing)void publish();}}><p>Only the reviewed camera and disclosed regions will be published. This replaces the existing shared view.</p>{!publishing&&confirm.version!==snapshot.version&&<p>Shared state changed. Cancel and review the projection again.</p>}</ConfirmDialog>}
 </div>;
}
export function DirectorProjection({adventure,snapshot,disabled,send,onBack,backDisabled,active=true,intent=null,onReader,onTools,repository,onProjectionTarget}:{repository?:DirectoryRepository;onProjectionTarget?:((node:HTMLDivElement|null)=>void)|undefined;adventure:Adventure|null;snapshot:OwnerSnapshot;disabled:boolean;send:SendAction;onBack:()=>void;backDisabled:boolean;active?:boolean;intent?:PlayMapIntent|null;onReader?:()=>void;onTools:(context:ContextRef|undefined)=>void}){
 const [gridAppearance,setGridAppearance]=useState(readGrid);
 useEffect(()=>{try{localStorage.setItem(gridKey,JSON.stringify(gridAppearance))}catch{/* UI only */}},[gridAppearance]);
 const maps=adventure?.maps??[];const appliedMapIntent=useRef<number|null>(null);
 const [id,setId]=useState(""),[visited,setVisited]=useState<ReadonlySet<string>>(()=>new Set());
 const map=maps.find(m=>m.id===id)??maps[0];
 function choose(next:string){setId(next);setVisited(old=>new Set([...old,next]));}
 useEffect(()=>{if(map)setVisited(old=>old.has(map.id)?old:new Set([...old,map.id]));},[map?.id]);
 useEffect(()=>{if(active&&intent&&appliedMapIntent.current!==intent.ticket&&maps.some(m=>m.id===intent.mapId)){appliedMapIntent.current=intent.ticket;choose(intent.mapId);}},[active,intent,maps]);
 return maps.length?<>{maps.filter(m=>m.id===map?.id||visited.has(m.id)).map(m=><DraftMap key={m.id} gridAppearance={gridAppearance} onGridAppearance={setGridAppearance} adventure={adventure} map={m} maps={maps} active={active&&m.id===map?.id} intent={intent?.mapId===m.id?intent:null} onMap={choose} snapshot={snapshot} disabled={disabled} send={send} onBack={onBack} backDisabled={backDisabled} {...(onReader?{onReader}:{})} onTools={onTools} onProjectionTarget={onProjectionTarget} {...(repository?{repository}:{})}/>)}</>:active?<div className="sc-v18-no-map"><Status>No map in this adventure.</Status>{onProjectionTarget&&<div ref={onProjectionTarget}/>}</div>:null;
}
