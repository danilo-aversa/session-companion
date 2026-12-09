import { useEffect,useMemo, useRef, useState,useLayoutEffect,type MouseEvent } from "react";
import {useDMNavigationLock} from "../../app/dm-navigation";
import type {ContextRef,ToolSession} from "../../domain/session-tools/contracts";
import {resolveMapBindings,isBoundMapAction} from "../../domain/map/map-binding";
import {bridgeCommandLabel} from "../../domain/map/bridge-motion";
import {ARCANE_STATES,currentArcaneState} from "../../domain/map/arcane";
import {currentMechanismState,mechanismStates,mechanismStateLabel} from "../../domain/map/mechanism-state";
import {basinDepth,resolveBasinElements} from "../../domain/map/basin";
import {BasinDepthControl} from "../../ui/map/BasinDepthControl";
import {liftLandingKind,liftPosition} from "../../domain/map/lift-motion";
import {hatchIsOpen} from "../../domain/map/hatch-policy";
import type { Adventure } from "../../domain/adventure/contracts";
import { regionKey,type MapDocument,type MapSessionState,type MapAction,type MapStateStore,type Layer } from "../../domain/map/contracts";
import { compileFloor } from "../../domain/map/geometry";
import {doorIsLocked,doorIsDiscovered} from "../../domain/map/door-policy";
import { initialMapState } from "../../domain/map/state";
import {resolveDoorVariant} from "../../domain/map/variants";
import { projectMap } from "../../domain/map/projection";
import {openMapStateStore,withMapDraftFence} from "../../data/map-state";
import type {DirectoryRepository} from "../../data/directory-repository";
import type { OwnerSnapshot } from "../../domain/live/contracts";
import { Button,IconButton,ChoiceField,SearchField,Status,Glyph } from "../../ui";
import { MapRenderer } from "../../ui/map/MapRenderer";
import {MapAnnotations,type AnnotationEditorHandle} from "../../ui/map/MapAnnotations";
import {disclosedMarks,sceneSignature,pingInRegions,pingDuration,type MapPing,type MapMark,type MarkPublication} from "../../ui/map/annotations";
import {readMapAppearance} from "../../app/preferences";
import {MapContextMenu} from "../../ui/map/MapContextMenu";
import { MapViewport,type MapViewportHandle } from "../../ui/map/MapViewport";
import { type ViewRect } from "../../ui/map/camera";
import { MapFrame } from "../../ui/map/MapFrame";
import { MAP_LAYERS,MapLayerControls } from "../../ui/map/MapControls";
import "../../ui/map/map.css";
import type {PlayMapIntent} from "../../app/play-navigation";
import type { SendAction } from "./SharedCharacterSheet";

type GridAppearance={color:string;opacity:number};
const defaultGrid:GridAppearance={color:"#9aa9df",opacity:.14};
const gridKey="session-companion:director-grid:v1";
function readGrid():GridAppearance{try{const x=JSON.parse(localStorage.getItem(gridKey)??"null");if(x&&typeof x.color==="string"&&/^#[a-f0-9]{6}$/i.test(x.color)&&typeof x.opacity==="number"&&Number.isFinite(x.opacity))return {color:x.color,opacity:Math.max(0,Math.min(1,x.opacity))};}catch{/* display-only preference */}return {...defaultGrid};}

function DraftMap({adventure,confirmedTools,map,maps,onMap,snapshot,disabled,send,onBack,backDisabled,active,intent,onReader,onTools,repository,onProjectionTarget,gridAppearance,onGridAppearance,blackout,onBlackout,onPublicMarks}:{onPublicMarks?:((value:MarkPublication|null)=>void)|undefined;blackout:boolean;onBlackout:(value:boolean)=>void;gridAppearance:GridAppearance;onGridAppearance:(value:GridAppearance)=>void;repository?:DirectoryRepository;onProjectionTarget?:((node:HTMLDivElement|null)=>void)|undefined;adventure:Adventure|null;confirmedTools?:ToolSession|null|undefined;map:MapDocument;active:boolean;intent:PlayMapIntent|null;maps:readonly MapDocument[];onMap:(id:string)=>void;snapshot:OwnerSnapshot;disabled:boolean;send:SendAction;onBack:()=>void;backDisabled:boolean;onReader?:()=>void;onTools:(context:ContextRef|undefined)=>void}){
 const stateIdentity=snapshot.stateAdventure??snapshot.adventure;
 const scope=useMemo(()=>({id:stateIdentity.id,revision:stateIdentity.revision,mapId:map.id,sessionId:snapshot.id}),[stateIdentity.id,stateIdentity.revision,map.id,snapshot.id]);
 const [draft,setDraft]=useState<MapSessionState>(()=>initialMapState(scope,map));
 const [error,setError]=useState<string|null>(null);
 const currentDraft=useRef(draft),draftStore=useRef<MapStateStore|null>(null),draftLife=useRef(0),draftWriting=useRef(false);
 const [draftReady,setDraftReady]=useState(false),[draftBusy,setDraftBusy]=useState(true),[draftRetry,setDraftRetry]=useState(0);
 function acceptDraft(next:MapSessionState){currentDraft.current=next;setDraft(next);}
 const [publishing,setPublishing]=useState(false),[syncRetry,setSyncRetry]=useState(0);
 const failedSync=useRef<string|null>(null);

 const viewport=useRef<MapViewportHandle>(null),appliedIntent=useRef<number|null>(null),focusIntent=useRef<{ticket:number;floorId:string;regionId:string}|null>(null);
 const currentIntent=useRef<{active:boolean;ticket:number|null}>({active,ticket:intent?.ticket??null}),pendingIntent=useRef<{ticket:number;life:number}|null>(null);const [intentCycle,setIntentCycle]=useState(0);
 useLayoutEffect(()=>{currentIntent.current={active,ticket:intent?.ticket??null};if(focusIntent.current?.ticket!==intent?.ticket)focusIntent.current=null;},[active,intent?.ticket]);
 useDMNavigationLock(active&&(publishing||draftBusy));
 const [zoomPercent,setZoomPercent]=useState(100);
 const [grid,setGrid]=useState(true),[labels,setLabels]=useState(true),[query,setQuery]=useState("");
 const [openInspector,setOpenInspector]=useState(0);
 const [contextMenu,setContextMenu]=useState<{id:string;floorId:string;x:number;y:number}|null>(null);
 const [doorMenu,setDoorMenu]=useState<{id:string;floorId:string;x:number;y:number}|null>(null);
 const [cameras,setCameras]=useState<Record<string,ViewRect>>({}),[selections,setSelections]=useState<Record<string,string>>({});
 useEffect(()=>{
  const life=++draftLife.current;let opened:MapStateStore|undefined;draftWriting.current=false;draftStore.current=null;failedSync.current=null;setPublishing(false);setDraftReady(false);setDraftBusy(true);setError(null);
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
  if(!active||!intent||!draftReady||draftBusy||draftWriting.current||disabled||publishing||appliedIntent.current===intent.ticket||intent.mapId!==map.id)return;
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
 },[active,intent,map,draftReady,draftBusy,disabled,publishing,intentCycle]);
 const compiled=useMemo(()=>compileFloor(map,floor.id),[map,floor.id]);
 const revealed=useMemo(()=>new Set(draft.revealed),[draft.revealed]);
 useLayoutEffect(()=>{const target=focusIntent.current;if(!active||!target||target.ticket!==currentIntent.current.ticket||target.floorId!==floor.id||!viewport.current)return;const region=compiled.regions.find(r=>r.id===target.regionId);if(region){focusIntent.current=null;const b=region.shape.bounds,pad=Math.max(map.gridMm,Math.min(b.width,b.height)*.12);viewport.current.fitBounds({x:b.x-pad,y:b.y-pad,width:b.width+pad*2,height:b.height+pad*2});}},[active,floor.id,selections,compiled,map.gridMm]);
 const explicitRegions=useMemo(()=>new Set(floor.elements.filter(e=>e.kind==="wall").map(e=>e.regionId)),[floor]);
 const bindingView=useMemo(()=>resolveMapBindings(map,draft,adventure?.interactions?.bridgeBindings??[],adventure?.interactions?.mapBindings??[],confirmedTools,stateIdentity.digest),[map,draft,adventure,confirmedTools,stateIdentity.digest]);
 const openDoors=useMemo(()=>new Set(bindingView.state.openDoors??[]),[bindingView.state.openDoors]),stowedBridges=useMemo(()=>new Set(bindingView.state.stowedBridges??[]),[bindingView.state.stowedBridges]);
 const doorDefinitions=useMemo(()=>new Map(floor.elements.filter(e=>e.kind==="door").map(e=>[e.id,e])),[floor]);
 const items=useMemo(()=>resolveBasinElements(compiled.elements,bindingView.state).filter(element=>layers.has(element.layer)).map(element=>({id:element.id,regionId:element.regionId,kind:liftLandingKind(element,bindingView.state),layer:element.layer,shape:element.shape,material:element.material,...(element.variant?{variant:element.variant}:{}),...(element.swing?{swing:element.swing}:{}),...(element.surface?{surface:element.surface}:{}),...(element.liquidSurfaceZ!==undefined?{liquidSurfaceZ:element.liquidSurfaceZ}:{}),...(element.riserEnds?{riserEnds:element.riserEnds}:{}),...(element.terrainSlope?{terrainSlope:element.terrainSlope}:{}),...(element.arcaneMotif?{arcaneMotif:element.arcaneMotif}:{}),...(element.arcaneEffect?{arcaneEffect:{state:currentArcaneState(element,bindingView.state)!,z:element.arcaneEffect.z,height:element.arcaneEffect.height},mechanismLabel:element.label,onMechanismAction:(event:{clientX:number;clientY:number})=>{setContextMenu(null);setDoorMenu({id:element.id,floorId:floor.id,x:event.clientX,y:event.clientY});}}:{}),...(element.mechanismInitial!==undefined?{mechanismState:currentMechanismState(element,bindingView.state)!}:{}),...(element.stair?{stair:element.stair}:{}),...(element.stairRoute?{stairRoute:element.stairRoute}:{}),...(element.spiralStair?{spiralStair:element.spiralStair}:{}),...(element.volume?{volume:element.volume}:{}),...(element.section?{section:element.section}:{}),...(element.hatchPolicy?{hatchState:hatchIsOpen(element.hatchPolicy,element.id,bindingView.state)?"open" as const:"closed" as const,hatchLabel:element.label,onHatchAction:(event:{clientX:number;clientY:number})=>{setContextMenu(null);setDoorMenu({id:element.id,floorId:floor.id,x:event.clientX,y:event.clientY});}}:{}),...((element.liftInitial||element.liftInitialFloorId)?{liftLabel:element.label,onLiftAction:(event:{clientX:number;clientY:number})=>{setContextMenu(null);setDoorMenu({id:element.id,floorId:floor.id,x:event.clientX,y:event.clientY});}}:{}),...(element.kind==="mechanism"?{mechanismLabel:element.label,onMechanismAction:(event:{clientX:number;clientY:number})=>{setContextMenu(null);setDoorMenu({id:element.id,floorId:floor.id,x:event.clientX,y:event.clientY});}}:{}),...(element.bridgeMotion?{bridgeMotion:element.bridgeMotion,bridgeLabel:element.label,...(stowedBridges.has(element.id)?{bridgeStowed:true as const}:{}),onBridgeAction:(event:{clientX:number;clientY:number})=>{setContextMenu(null);setDoorMenu({id:element.id,floorId:floor.id,x:event.clientX,y:event.clientY});}}:{}),...(element.kind==="door"&&resolveDoorVariant(element.variant,element.material)!=="archway"?{doorLabel:element.label+(doorDefinitions.has(element.id)&&doorIsLocked(doorDefinitions.get(element.id)!,bindingView.state)?" · Locked":"")+(doorDefinitions.has(element.id)&&!doorIsDiscovered(doorDefinitions.get(element.id)!,draft)?" · Secret":""),...(openDoors.has(element.id)?{doorOpen:true as const}:{}),onDoorAction:(event:{clientX:number;clientY:number})=>{setContextMenu(null);setDoorMenu({id:element.id,floorId:floor.id,x:event.clientX,y:event.clientY});}}:{}),...(element.kind==="room"&&explicitRegions.has(element.regionId)?{outline:false as const}:{}),undisclosed:!revealed.has(regionKey(floor.id,element.regionId))})),[compiled,revealed,floor.id,layers,explicitRegions,openDoors,doorDefinitions,bindingView.state.lockOverrides,draft.discoveredDoors,stowedBridges,bindingView.state.liftOverrides,bindingView.state.liftFloorOverrides,bindingView.state.hatchOverrides,bindingView.state.basinDepthOverrides,bindingView.state.mechanismOverrides,bindingView.state.arcaneOverrides]);
 const sceneBounds=useMemo(()=>{let x=Infinity,y=Infinity,right=-Infinity,bottom=-Infinity;for(const row of [...compiled.regions,...compiled.elements]){const b=row.shape.bounds;x=Math.min(x,b.x);y=Math.min(y,b.y);right=Math.max(right,b.x+b.width);bottom=Math.max(bottom,b.y+b.height);}return Number.isFinite(x+y+right+bottom)&&right>x&&bottom>y?{x,y,width:right-x,height:bottom-y}:floor.bounds},[compiled,floor.bounds]);
 const regions=useMemo(()=>compiled.regions.map(r=>({id:r.id,shape:r.shape,label:r.label,explicitArchitecture:explicitRegions.has(r.id),revealed:revealed.has(regionKey(floor.id,r.id)),selected:selected===r.id,onSelect:()=>{setContextMenu(null);setSelected(r.id);setOpenInspector(n=>n+1)},onContextMenu:(event:MouseEvent<SVGPathElement>)=>{event.preventDefault();event.stopPropagation();setContextMenu({id:r.id,floorId:floor.id,x:event.clientX,y:event.clientY})}})),[compiled,revealed,floor.id,selected,explicitRegions]);
 async function applyDraft(action:MapAction):Promise<boolean>{
  if(isBoundMapAction(action,bindingView.boundIds)){setError("Use the linked interaction; this state is controlled by session tools.");return false;}
  if(disabled||publishing||!draftReady||draftWriting.current)return false;const life=draftLife.current,store=draftStore.current;
  if(!store)return false;draftWriting.current=true;setDraftBusy(true);setError(null);
  try{const before=currentDraft.current,next=await store.apply(scope,map,before.version,action);if(life!==draftLife.current)return false;acceptDraft(next);return true;}
  catch(e){if(life===draftLife.current){setError(e instanceof Error?e.message:"Map draft save not confirmed.");if(store)try{const latest=await store.get(scope,map);if(life===draftLife.current)acceptDraft(latest);}catch{if(life===draftLife.current)setDraftReady(false);}}return false;}
  finally{if(life===draftLife.current){draftWriting.current=false;setDraftBusy(false);}}
 }
 function change(action:MapAction){void applyDraft(action);}
 function focusRegion(id:string){const region=compiled.regions.find(r=>r.id===id);if(region){const b=region.shape.bounds,pad=Math.max(map.gridMm,Math.min(b.width,b.height)*.12);viewport.current?.fitBounds({x:b.x-pad,y:b.y-pad,width:b.width+pad*2,height:b.height+pad*2})}}
 function focusSelected(){focusRegion(selected)}
 const selectedRegion=floor.regions.find(r=>r.id===selected);
 const selectedDescription=selectedRegion?.locationId?adventure?.entities.find(e=>e.type==="location"&&e.id===selectedRegion.locationId)?.description:undefined;
 // The Master explicitly discloses a region by Reveal/Hide. Sync only the
 // saved, validated public DTO; private camera and source never leave Director.
 const publicScene=useMemo(()=>{if(!draftReady)return null;return projectMap(map,{...bindingView.state,projectedFloorId:draft.selectedFloorId,camera:null,blackout:blackout||!bindingView.ready});},[map,draft.selectedFloorId,bindingView,draftReady,blackout]);
 const [annotationState,setAnnotationState]=useState<{floorId:string;marks:MapMark[]}|null>(null);
 const [mapPing,setMapPing]=useState<{floorId:string;ping:MapPing}|null>(null);
 const currentPing=mapPing?.floorId===floor.id?mapPing.ping:undefined;
 const annotationEditor=useRef<AnnotationEditorHandle>(null),annotationKey=useMemo(()=>crypto.randomUUID(),[floor.id,scope]);
 const allowedMarks=useMemo(()=>compiled.regions.filter(r=>revealed.has(regionKey(floor.id,r.id))).map(r=>r.shape),[compiled,revealed,floor.id]);
 const desired=publicScene?sceneSignature(publicScene):null,actual=sceneSignature(snapshot.projection);
 useLayoutEffect(()=>{
  if(!active||!onPublicMarks)return;
  if(desired===null||desired!==actual||blackout||snapshot.projection.blackout||annotationState?.floorId!==floor.id){onPublicMarks(null);return}
  const marks=disclosedMarks(annotationState.marks,allowedMarks);
  const editable=!disabled&&!publishing&&!draftBusy&&draftReady&&allowedMarks.length>0;
  onPublicMarks({signature:actual,marks,...(currentPing&&currentPing.until>Date.now()&&pingInRegions(currentPing.point,allowedMarks)?{ping:currentPing}:{}),...(editable?{editor:{key:annotationKey,apply:(before:MapMark[],after:MapMark[])=>!draftWriting.current&&currentDraft.current.version===draft.version&&currentDraft.current.selectedFloorId===floor.id&&annotationEditor.current?.applyShared(before,after,allowedMarks)===true,ping:point=>{if(draftWriting.current||currentDraft.current.version!==draft.version||!pingInRegions(point,allowedMarks))return false;setMapPing({floorId:floor.id,ping:{id:crypto.randomUUID(),point,until:Date.now()+pingDuration}});return true}}}:{})});
 },[active,onPublicMarks,desired,actual,blackout,snapshot.projection.blackout,annotationState,floor.id,allowedMarks,annotationKey,disabled,publishing,draftBusy,draftReady,draft.version,currentPing]);
 useEffect(()=>{
  if(!active||disabled||publishing||draftBusy||draftWriting.current||!draftReady||!publicScene||desired===null||desired===actual||failedSync.current===desired)return;
  const life=draftLife.current,store=draftStore.current,base=structuredClone(currentDraft.current);
  if(!store)return;
  draftWriting.current=true;setPublishing(true);setError(null);
  void (async()=>{try{
   const dispatch=async()=>{if(life!==draftLife.current)return false;if(store){const saved=await store.get(scope,map);if(life!==draftLife.current)return false;if(JSON.stringify(saved)!==JSON.stringify(base)){setDraftReady(false);throw Error("Saved map changed. Reload before synchronizing.");}}return publicScene.blackout?send({kind:"blackout"}):send({kind:"publish",projection:publicScene});};
   const ok=await (repository||navigator.locks?withMapDraftFence(scope,dispatch):dispatch());
   if(life===draftLife.current){if(!ok){failedSync.current=desired;setError("Projection not confirmed. Resolve any pending session request, then retry synchronization.");}else failedSync.current=null;}
  }catch(e){if(life===draftLife.current){failedSync.current=desired;setError(e instanceof Error?e.message:"Projection synchronization failed.");}}
  finally{if(life===draftLife.current){draftWriting.current=false;setPublishing(false);}}
  })();
 },[active,disabled,publishing,draftBusy,draftReady,desired,actual,syncRetry,publicScene,repository,scope,map,send]);
 const disclosed=compiled.regions.filter(r=>revealed.has(regionKey(floor.id,r.id))).map(r=>r.shape.bounds);
 function fitRevealed(){if(!disclosed.length){viewport.current?.fit();return;}const x=Math.min(...disclosed.map(b=>b.x)),y=Math.min(...disclosed.map(b=>b.y));viewport.current?.fitBounds({x,y,width:Math.max(...disclosed.map(b=>b.x+b.width))-x,height:Math.max(...disclosed.map(b=>b.y+b.height))-y});}
 const locked=disabled||publishing||!draftReady||draftBusy;
 const menuRegion=contextMenu?.floorId===floor.id?floor.regions.find(r=>r.id===contextMenu.id):undefined;
 const menuArcane=doorMenu?.floorId===floor.id?floor.elements.find(e=>e.id===doorMenu.id&&e.arcaneEffect):undefined;
 const menuMechanism=doorMenu?.floorId===floor.id?floor.elements.find(e=>e.id===doorMenu.id&&e.kind==="mechanism"):undefined;
 const menuHatch=doorMenu?.floorId===floor.id?floor.elements.find(e=>e.id===doorMenu.id&&e.hatchPolicy):undefined;
 const menuLift=doorMenu?.floorId===floor.id&&compiled.elements.some(e=>e.id===doorMenu.id&&(e.liftInitial||e.liftInitialFloorId))?liftPosition(map,doorMenu.id,bindingView.state):null;
 const menuBridge=doorMenu?.floorId===floor.id?floor.elements.find(e=>e.id===doorMenu.id&&e.kind==="bridge"&&e.bridgeMotion):undefined;
 const menuDoor=doorMenu?.floorId===floor.id?floor.elements.find(e=>e.id===doorMenu.id&&e.kind==="door"&&resolveDoorVariant(e.variant,e.material)!=="archway"):undefined;
 const selectedShown=!!selectedRegion&&revealed.has(regionKey(floor.id,selectedRegion.id));
 function toggleRegion(id:string){if(locked||!floor.regions.some(r=>r.id===id))return;change({kind:revealed.has(regionKey(floor.id,id))?"hide":"reveal",floorId:floor.id,regionId:id})}
 function inspectRegion(id:string){setSelected(id);setOpenInspector(n=>n+1)}
 function regionTools(id:string){onTools({kind:"region",ref:{mapId:map.id,floorId:floor.id,regionId:id}})}
 if(!active)return null;
 return <div>
  <MapFrame scope="director" openRequest={openInspector} openRequestTab="region" drawerTitle={snapshot.title} title={map.title} mapChoice={{value:map.id,options:maps.map(m=>({value:m.id,label:m.title})),onChange:onMap}} locked={disabled||publishing||draftBusy} cameraToolbar={<><IconButton label="Zoom out" icon="minus" onClick={()=>viewport.current?.zoom(.8)}/><output className="sc-meta" aria-label="Map zoom">{zoomPercent}%</output><IconButton label="Zoom in" icon="plus" onClick={()=>viewport.current?.zoom(1.25)}/><IconButton label="Fit map" icon="fit" onClick={()=>viewport.current?.fit()}/><IconButton label="Toggle grid" icon="grid" aria-pressed={grid} onClick={()=>setGrid(v=>!v)}/><IconButton className="sc-blackout-control" label={blackout?"Resume projection":"Blackout projection"} icon={blackout?"eye":"eye-off"} aria-pressed={blackout} disabled={disabled||publishing||draftBusy} onClick={()=>onBlackout(!blackout)}/>{onProjectionTarget&&<div className="sc-projection-launch" ref={onProjectionTarget}/>}</>} extraCameraControls={<><IconButton label="Fit revealed regions" icon="eye" onClick={fitRevealed}/><IconButton label="Toggle region labels" icon="notes" aria-pressed={labels} onClick={()=>setLabels(v=>!v)}/></>} quickActions={null} toolbar={<>
   <IconButton label="Open table" icon="person" disabled={backDisabled||publishing} onClick={onBack}/>
   {onReader&&<IconButton label="Open adventure Reader" icon="book" disabled={disabled||publishing||draftBusy} onClick={onReader}/>}
   <IconButton label="Open session tools" icon="reference" disabled={locked} onClick={()=>onTools(undefined)}/>
  </>} mapFields={map.floors.length>1?<ChoiceField label="Floor" value={floor.id} disabled={locked} options={map.floors.map(f=>({value:f.id,label:f.label}))} onChange={floorId=>change({kind:"select-floor",floorId})}/>:null} status={!draftReady?<Status tone={error?"error":"info"}>{error??"Opening saved map draft…"}{!draftBusy&&<IconButton label="Reload saved map draft" icon="reset" onClick={()=>setDraftRetry(n=>n+1)}/>}</Status>:draftBusy?<Status>Saving map draft…</Status>:error?<Status tone="error">{error}{failedSync.current&&<IconButton label="Retry projection synchronization" icon="reset" disabled={disabled} onClick={()=>{failedSync.current=null;setSyncRetry(n=>n+1)}}/>}</Status>:publishing?<Status>Confirming projection…</Status>:!bindingView.ready?<Status>Waiting for confirmed map interactions. Projection remains blacked out.</Status>:disabled?<Status>Read only · return to Director to recover the session before publishing</Status>:null} tabs={[
   {id:"map",label:"Map tools",icon:"map",content:<>
    <section className="sc-map-option-group" aria-label="Grid appearance"><div className="sc-map-option-heading"><h3>Grid</h3><IconButton label="Reset grid appearance" icon="reset" onClick={()=>onGridAppearance({...defaultGrid})}/></div>
     <label className="sc-map-setting"><span>Visible</span><input type="checkbox" checked={grid} onChange={e=>setGrid(e.currentTarget.checked)}/></label>
     <label className="sc-map-setting"><span>Color</span><span className="sc-grid-color"><output>{gridAppearance.color.toUpperCase()}</output><input type="color" aria-label="Grid color" value={gridAppearance.color} onChange={e=>onGridAppearance({...gridAppearance,color:e.currentTarget.value})}/></span></label>
     <label className="sc-map-opacity"><span>Opacity <span className="sc-map-opacity-value">{Math.round(gridAppearance.opacity*100)}%</span></span><input type="range" aria-label="Grid opacity" min="0" max="100" step="1" value={Math.round(gridAppearance.opacity*100)} onChange={e=>onGridAppearance({...gridAppearance,opacity:Number(e.currentTarget.value)/100})}/></label>
    </section>
    <section className="sc-map-option-group" aria-label="Map layers"><h3>Layers</h3><MapLayerControls visible={layers} onToggle={layer=>setLayers(old=>{const next=new Set(old);if(next.has(layer))next.delete(layer);else next.add(layer);return next;})}/></section>
    {compiled.elements.filter(e=>e.basin).map(e=>bindingView.boundIds.has(e.id)?<section key={e.id} className="sc-map-option-group" aria-label={e.label}><h3>{e.label} · {(basinDepth(e.id,e.basin!.initialDepthMm,bindingView.state)/1000).toFixed(2)} m</h3><Button icon="reference" disabled={locked} onClick={()=>onTools(undefined)}>Open linked interactions</Button></section>:<BasinDepthControl key={e.id} label={e.label} depth={basinDepth(e.id,e.basin!.initialDepthMm,bindingView.state)} max={e.basin!.maxDepthMm} disabled={locked} onApply={depthMm=>change({kind:"set-basin-depth",basinId:e.id,depthMm})}/>)}
    <section className="sc-map-option-group" aria-label="Visible regions"><div className="sc-map-option-heading"><h3>Visible regions</h3><span className="sc-meta">{compiled.regions.filter(r=>revealed.has(regionKey(floor.id,r.id))).length}/{floor.regions.length}</span><IconButton label="Hide all regions" icon="reset" disabled={locked} onClick={()=>change({kind:"reset"})}/></div>
     {(floor.regions.length>8||query)&&<SearchField label="Search regions" value={query} onChange={setQuery}/>}
     <ul className="sc-meridian-disclosure-list">{floor.regions.filter(r=>r.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map(region=>{const shown=revealed.has(regionKey(floor.id,region.id));return <li key={region.id} data-revealed={shown} data-selected={selected===region.id}><button type="button" className="sc-meridian-region-name" aria-current={selected===region.id?"true":undefined} onClick={()=>inspectRegion(region.id)}>{region.label}<span className="sc-visually-hidden">{shown?" · Revealed":" · Hidden"}</span></button><IconButton className="sc-meridian-region-eye" label={(shown?"Hide ":"Reveal ")+region.label} icon={shown?"eye":"eye-off"} aria-pressed={shown} disabled={locked} onClick={()=>{setSelected(region.id);toggleRegion(region.id)}}/></li>})}</ul>
     
    </section>
   </>},
   {id:"region",label:"Selected region",icon:"reference",content:<section className="sc-map-option-group sc-selected-region" aria-label="Selected region">{selectedRegion?<><div className="sc-selected-region-heading"><h3>{selectedRegion.label}</h3><span className="sc-region-disclosure" data-visible={selectedShown}><Glyph name={selectedShown?"eye":"eye-off"}/>{selectedShown?"Visible":"Hidden"}</span></div><div className="sc-selected-region-actions"><Button icon={selectedShown?"eye-off":"eye"} variant="primary" disabled={locked} onClick={()=>toggleRegion(selectedRegion.id)}>{selectedShown?"Hide region":"Reveal region"}</Button><IconButton label="Fit selected region" icon="fit" onClick={focusSelected}/><IconButton label="Region session tools" icon="reference" disabled={locked} onClick={()=>regionTools(selectedRegion.id)}/></div>{selectedDescription&&<div className="sc-selected-region-description"><h3>Description</h3><p>{selectedDescription}</p></div>}</>:<p className="sc-meta">Select a region on the map.</p>}</section>}

  ]}>
    <MapViewport liveMouse active={active} onHoldPing={!locked?point=>setMapPing({floorId:floor.id,ping:{id:crypto.randomUUID(),point,until:Date.now()+pingDuration}}):undefined} onMapContext={(id,x,y)=>{if(!floor.regions.some(r=>r.id===id))return false;setContextMenu({id,floorId:floor.id,x,y});return true}} controls={viewport} sceneKey={floor.id} bounds={sceneBounds} onZoomChange={setZoomPercent} view={cameras[floor.id]??null} onView={view=>setCameras(old=>({...old,[floor.id]:view}))}>{(view,size)=><><MapRenderer key={floor.id} items={items} regions={regions} view={view} theme={theme} ambient fixedGrid gridMm={map.gridMm} grid={grid} gridColor={gridAppearance.color} gridOpacity={gridAppearance.opacity} labels={labels} width={size.width} height={size.height}/><MapAnnotations key={floor.id} active={active} ping={currentPing} onPing={point=>setMapPing({floorId:floor.id,ping:{id:crypto.randomUUID(),point,until:Date.now()+pingDuration}})} onFocusPin={point=>{const v=viewport.current?.currentView();if(v)setCameras(old=>({...old,[floor.id]:{...v,x:point.x-v.width/2,y:point.y-v.height/2}}))}} gridMm={map.gridMm} editorRef={annotationEditor} storageKey={"session-companion:annotations:v1:"+JSON.stringify([scope.id,scope.revision,scope.sessionId,scope.mapId,floor.id])} floorId={floor.id} bounds={floor.bounds} view={view} size={size} party={snapshot.characters.map(c=>({id:c.id,name:c.sheet.name}))} disabled={locked} onMarks={setAnnotationState}/></>}</MapViewport>
    {doorMenu&&menuArcane&&<MapContextMenu x={doorMenu.x} y={doorMenu.y} title={menuArcane.label+" · "+currentArcaneState(menuArcane,bindingView.state)} onClose={()=>setDoorMenu(null)} actions={bindingView.boundIds.has(menuArcane.id)?[{label:"Open linked interactions",icon:"reference",disabled:locked,run:()=>onTools(undefined)}]:ARCANE_STATES.map(state=>({label:state[0]!.toUpperCase()+state.slice(1),icon:"arrow" as const,disabled:locked||currentArcaneState(menuArcane,bindingView.state)===state,run:()=>change({kind:"set-arcane-state",effectId:menuArcane.id,state})}))}/>}
    {doorMenu&&menuMechanism&&<MapContextMenu x={doorMenu.x} y={doorMenu.y} title={menuMechanism.label+(menuMechanism.mechanismInitial!==undefined?" · "+mechanismStateLabel(currentMechanismState(menuMechanism,bindingView.state)!):"")} onClose={()=>setDoorMenu(null)} actions={[...(menuMechanism.mechanismInitial!==undefined&&!bindingView.boundIds.has(menuMechanism.id)?mechanismStates(menuMechanism.variant).map(state=>({label:mechanismStateLabel(state),icon:"arrow" as const,disabled:locked||currentMechanismState(menuMechanism,bindingView.state)===state,run:()=>change({kind:"set-mechanism-state",mechanismId:menuMechanism.id,state})})):[]),{label:"Open linked interactions",icon:"reference",disabled:locked,run:()=>onTools(bindingView.boundIds.has(menuMechanism.id)?undefined:{kind:"element",mapId:map.id,floorId:floor.id,elementId:menuMechanism.id})}]}/>}
    {doorMenu&&menuHatch?.hatchPolicy&&<MapContextMenu x={doorMenu.x} y={doorMenu.y} title={menuHatch.label} onClose={()=>setDoorMenu(null)} actions={bindingView.boundIds.has(menuHatch.id)?[{label:"Open linked interactions",icon:"reference",disabled:locked,run:()=>onTools(undefined)}]:[{label:hatchIsOpen(menuHatch.hatchPolicy,menuHatch.id,bindingView.state)?"Close hatch":"Open hatch",icon:"arrow",disabled:locked,run:()=>change({kind:"set-hatch",hatchId:menuHatch.id,open:!hatchIsOpen(menuHatch.hatchPolicy!,menuHatch.id,bindingView.state)})}]}/>}
    {doorMenu&&menuLift&&<MapContextMenu x={doorMenu.x} y={doorMenu.y} title={menuLift.label+" · "+(menuLift.elevation/1000)+" m"} onClose={()=>setDoorMenu(null)} actions={bindingView.boundIds.has(doorMenu.id)?[{label:"Open linked interactions",icon:"reference",disabled:locked,run:()=>onTools(undefined)}]:menuLift.stops.map(stop=>({label:"Move to "+stop.label,icon:"arrow" as const,disabled:locked||menuLift.stop===stop.value,run:()=>change(stop.action)}))}/>}
    {doorMenu&&menuBridge&&<MapContextMenu x={doorMenu.x} y={doorMenu.y} title={menuBridge.label} onClose={()=>setDoorMenu(null)} actions={bindingView.boundIds.has(menuBridge.id)?[{label:"Open linked interactions",icon:"reference",disabled:locked,run:()=>onTools(undefined)}]:[{label:bridgeCommandLabel(menuBridge.bridgeMotion!,stowedBridges.has(menuBridge.id)),icon:"arrow",disabled:locked,run:()=>change({kind:"set-bridge",bridgeId:menuBridge.id,stowed:!stowedBridges.has(menuBridge.id)})}]}/>}
    {doorMenu&&menuDoor&&<MapContextMenu x={doorMenu.x} y={doorMenu.y} title={menuDoor.label} onClose={()=>setDoorMenu(null)} actions={[...(bindingView.boundIds.has(menuDoor.id)?[{label:"Open linked interactions",icon:"reference" as const,disabled:locked,run:()=>onTools(undefined)}]:[{label:openDoors.has(menuDoor.id)?"Close door":"Open door",icon:openDoors.has(menuDoor.id)?"eye-off" as const:"eye" as const,disabled:locked||doorIsLocked(menuDoor,bindingView.state),run:()=>change({kind:"set-door",doorId:menuDoor.id,open:!openDoors.has(menuDoor.id)})},{label:doorIsLocked(menuDoor,bindingView.state)?"Unlock door":"Lock door",icon:doorIsLocked(menuDoor,bindingView.state)?"unlock" as const:"lock" as const,disabled:locked||openDoors.has(menuDoor.id),run:()=>change({kind:"set-door-lock",doorId:menuDoor.id,locked:!doorIsLocked(menuDoor,bindingView.state)})}]),...(menuDoor.doorPolicy?.concealed?[{label:doorIsDiscovered(menuDoor,draft)?"Conceal door":"Discover door",icon:doorIsDiscovered(menuDoor,draft)?"eye-off" as const:"eye" as const,disabled:locked,run:()=>change({kind:"set-door-discovery",doorId:menuDoor.id,discovered:!doorIsDiscovered(menuDoor,draft)})}]:[])]}/>}
    {contextMenu&&menuRegion&&<MapContextMenu x={contextMenu.x} y={contextMenu.y} title={menuRegion.label} onClose={()=>setContextMenu(null)} actions={[{label:revealed.has(regionKey(floor.id,menuRegion.id))?"Hide region":"Reveal region",icon:revealed.has(regionKey(floor.id,menuRegion.id))?"eye-off":"eye",disabled:locked,run:()=>toggleRegion(menuRegion.id)},{label:"Inspect region",icon:"reference",run:()=>inspectRegion(menuRegion.id)},{label:"Fit region",icon:"fit",run:()=>focusRegion(menuRegion.id)},{label:"Region session tools",icon:"list",disabled:locked,run:()=>regionTools(menuRegion.id)}]}/>}
  </MapFrame>

 </div>;
}
export function DirectorProjection({adventure,confirmedTools,snapshot,disabled,send,onBack,backDisabled,active=true,intent=null,onReader,onTools,repository,onProjectionTarget,onPublicMarks}:{onPublicMarks?:((value:MarkPublication|null)=>void)|undefined;repository?:DirectoryRepository;onProjectionTarget?:((node:HTMLDivElement|null)=>void)|undefined;adventure:Adventure|null;confirmedTools?:ToolSession|null|undefined;snapshot:OwnerSnapshot;disabled:boolean;send:SendAction;onBack:()=>void;backDisabled:boolean;active?:boolean;intent?:PlayMapIntent|null;onReader?:()=>void;onTools:(context:ContextRef|undefined)=>void}){
 const [gridAppearance,setGridAppearance]=useState(readGrid);
 const blackoutKey="session-companion:projection-blackout:"+snapshot.id;
 const [blackout,setBlackout]=useState(()=>{try{return localStorage.getItem(blackoutKey)==="true"}catch{return false}});
 function changeBlackout(value:boolean){setBlackout(value);try{localStorage.setItem(blackoutKey,String(value))}catch{/* display preference */}}
 useEffect(()=>{try{localStorage.setItem(gridKey,JSON.stringify(gridAppearance))}catch{/* UI only */}},[gridAppearance]);
 const maps=adventure?.maps??[];const appliedMapIntent=useRef<number|null>(null);
 const [id,setId]=useState(""),[visited,setVisited]=useState<ReadonlySet<string>>(()=>new Set());
 const map=maps.find(m=>m.id===id)??maps[0];
 function choose(next:string){setId(next);setVisited(old=>new Set([...old,next]));}
 useEffect(()=>{if(map)setVisited(old=>old.has(map.id)?old:new Set([...old,map.id]));},[map?.id]);
 useEffect(()=>{if(active&&intent&&appliedMapIntent.current!==intent.ticket&&maps.some(m=>m.id===intent.mapId)){appliedMapIntent.current=intent.ticket;choose(intent.mapId);}},[active,intent,maps]);
 return maps.length?<>{maps.filter(m=>m.id===map?.id||visited.has(m.id)).map(m=><DraftMap key={m.id} onPublicMarks={onPublicMarks} blackout={blackout} onBlackout={changeBlackout} gridAppearance={gridAppearance} onGridAppearance={setGridAppearance} adventure={adventure} confirmedTools={confirmedTools} map={m} maps={maps} active={active&&m.id===map?.id} intent={intent?.mapId===m.id?intent:null} onMap={choose} snapshot={snapshot} disabled={disabled} send={send} onBack={onBack} backDisabled={backDisabled} {...(onReader?{onReader}:{})} onTools={onTools} onProjectionTarget={onProjectionTarget} {...(repository?{repository}:{})}/>)}</>:active?<div className="sc-v18-no-map"><Status>No map in this adventure.</Status>{onProjectionTarget&&<div ref={onProjectionTarget}/>}</div>:null;
}
