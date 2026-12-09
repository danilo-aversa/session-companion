import { useEffect, useMemo, useRef, useState } from "react";
import { type NativeStore } from "../domain/adventure/contracts";
import type { MapRoute, NativeRoute } from "../app/native-router";
import { regionKey, scopeKey, type Layer, type MapAction, type MapDocument, type MapScope, type MapSessionState, type MapStateStore } from "../domain/map/contracts";
import { compileFloor, validateMap } from "../domain/map/geometry";
import {ARCANE_STATES,currentArcaneState,isArcaneState} from "../domain/map/arcane";
import {currentMechanismState,mechanismStates,mechanismStateLabel,isMechanismState} from "../domain/map/mechanism-state";
import {basinDepth,resolveBasinElements} from "../domain/map/basin";
import {BasinDepthControl} from "../ui/map/BasinDepthControl";
import {liftLandingKind,liftPosition} from "../domain/map/lift-motion";
import {hatchIsOpen} from "../domain/map/hatch-policy";
import { openMapStateStore } from "../data/map-state";
import { Button, ChoiceField, ConfirmDialog, IconButton, SearchField, Status, type Theme } from "../ui";
import {useMasterRepository} from "../app/master-storage";
import {useDMFrameMounted,useDMNavigationLock} from "../app/dm-navigation";
import { errorText } from "../ui/presentation";
import { MapRenderer } from "../ui/map/MapRenderer";
import {readMapAppearance} from "../app/preferences";
import {openActivePlayMap} from "../app/play-navigation";
import { cameraInsideFloor } from "../ui/map/camera";
import { MapContextTools } from "./session-tools/MapContextTools";
import { MapFrame } from "../ui/map/MapFrame";
import { MapViewport, type MapViewportHandle } from "../ui/map/MapViewport";
import { MAP_LAYERS, MapLayerControls, MapTools } from "../ui/map/MapControls";
import { launchProjection, publishLocalProjection, projectionStatus, projectedState, suspendLocalProjection, revokeLocalProjection, closeLocalProjection, watchProjection } from "./local-projection";
import "../ui/styles.css";
import "../ui/reader.css";
import "../ui/map/map.css";

export interface MapWorkspaceProps {
  store:NativeStore|null;storageError:string|null;route:MapRoute;onNavigate:(r:NativeRoute)=>void;
  theme:Theme;offlineReady:boolean;
}
interface LoadedMap { map:MapDocument; maps:readonly MapDocument[]; title:string; digest:string; boundBridges:boolean }

function viewRoute(route:MapRoute,mapId:string):MapRoute {
  return {page:"map",id:route.id,revision:route.revision,mapId};
}
function elevationText(mm:number){return (mm/1000).toLocaleString("en-US",{maximumFractionDigits:3})+" m";}

function MapSession({map,maps,route,session,onNavigate,nativeStore,digest}:{map:MapDocument;maps:readonly MapDocument[];route:MapRoute;session:string;onNavigate:(r:NativeRoute)=>void;nativeStore:NativeStore;digest:string}){
  const repository=useMasterRepository();
  const scope:MapScope={id:route.id,revision:route.revision,mapId:map.id,sessionId:session};
  const key=scopeKey(scope);
  const [service,setService]=useState<MapStateStore|null>(null);
  const [state,setState]=useState<MapSessionState|null>(null);
  const [error,setError]=useState<string|null>(null);
  const [retry,setRetry]=useState(0);
  const [busy,setBusy]=useState(false),[toolsOperation,setToolsOperation]=useState<"idle"|"busy"|"unknown">("idle");
  const locked=busy||toolsOperation!=="idle";
  useDMNavigationLock(locked);
  const [selected,setSelected]=useState<string|null>(null);
  const [cameraReset,resetCamera]=useState(0);
  const [grid,setGrid]=useState(true),[labels,setLabels]=useState(false),[query,setQuery]=useState("");
  const mapTheme=readMapAppearance();
  const [visibleLayers,setVisibleLayers]=useState<ReadonlySet<Layer>>(()=>new Set(MAP_LAYERS.map(layer=>layer.id)));
  const [confirmReset,setConfirmReset]=useState(false);
  const [projection,setProjection]=useState(()=>projectionStatus(scope));
  const projectionActive=projection.open;
  const [notice,setNotice]=useState<string|null>(null);
  const viewport=useRef<MapViewportHandle>(null);
  const generation=useRef(0);
  const active=useRef(false);
  const currentState=useRef<MapSessionState|null>(null);
  const routeFloor=route.floorId,routeRegion=route.regionId;

  useEffect(()=>{
    let disposed=false;
    const token=++generation.current;
    let connection:MapStateStore|undefined;
    currentState.current=null;setState(null);setService(null);setError(null);setBusy(true);setSelected(null);resetCamera(n=>n+1);
    active.current=true;
    void (async()=>{
      try{
        const opened=await openMapStateStore(repository);connection=opened;
        if(disposed){opened.close();return;}
        let loaded=await opened.get(scope,map);
        if(disposed)return;
        if(routeFloor&&routeRegion){
          const floor=map.floors.find(f=>f.id===routeFloor);
          if(!floor?.regions.some(r=>r.id===routeRegion))throw Error("Linked map region not found.");
          if(loaded.selectedFloorId!==floor.id)loaded=await opened.apply(scope,map,loaded.version,{kind:"select-floor",floorId:floor.id});
          if(disposed)return;
          setSelected(routeRegion);
        }
        if(generation.current!==token)return;
        currentState.current=loaded;setService(opened);setState(loaded);
      }catch(reason){if(!disposed){setError(errorText(reason));connection?.close();}}
      finally{if(!disposed){active.current=false;setBusy(false);}}
    })();
    return()=>{disposed=true;generation.current++;connection?.close();};
    // The map/session identity and explicit Reader link determine the persisted target.
  },[key,map,routeFloor,routeRegion,retry,repository]);

  useEffect(()=>{
    const update=()=>setProjection(old=>{const next=projectionStatus(scope);return old.open===next.open&&old.hasView===next.hasView&&old.blackout===next.blackout?old:next;});
    const unwatch=watchProjection(update);const timer=window.setInterval(update,500);update();
    return()=>{unwatch();window.clearInterval(timer);};
  },[key]);

  const floor=state?map.floors.find(f=>f.id===state.selectedFloorId):undefined;
  const compiled=useMemo(()=>floor?compileFloor(map,floor.id):null,[map,floor]);
  // The canonical store reconstructs the sorted reveal array after every CAS, including camera-only writes.
  // Reuse the scene when its exact revealed keys have not changed.
  const revealKey=JSON.stringify(state?.revealed??[]);
  const revealed=useMemo(()=>new Set<string>(JSON.parse(revealKey) as string[]),[revealKey]);
  const selectedRegion=compiled?.regions.find(region=>region.id===selected);
  const isRevealed=!!(floor&&selectedRegion&&revealed.has(regionKey(floor.id,selectedRegion.id)));

  const selectRegion=useMemo(()=>new Map(compiled?.regions.map(region=>[region.id,()=>setSelected(region.id)])??[]),[compiled]);
  const items=useMemo(()=>compiled?resolveBasinElements(compiled.elements,state??{}).filter(element=>visibleLayers.has(element.layer)).map(element=>({
    kind:state?liftLandingKind(element,state):element.kind,layer:element.layer,shape:element.shape,material:element.material,...(element.section?{section:element.section}:{}),...(element.volume?{volume:element.volume}:{}),...(element.stair?{stair:element.stair}:{}),...(element.stairRoute?{stairRoute:element.stairRoute}:{}),...(element.spiralStair?{spiralStair:element.spiralStair}:{}),...(element.swing?{swing:element.swing}:{}),...(element.surface?{surface:element.surface}:{}),...(element.liquidSurfaceZ!==undefined?{liquidSurfaceZ:element.liquidSurfaceZ}:{}),...(element.riserEnds?{riserEnds:element.riserEnds}:{}),...(element.terrainSlope?{terrainSlope:element.terrainSlope}:{}),...(element.arcaneMotif?{arcaneMotif:element.arcaneMotif}:{}),...(element.arcaneEffect?{arcaneEffect:{state:currentArcaneState(element,state??{})!,z:element.arcaneEffect.z,height:element.arcaneEffect.height}}:{}),...(element.bridgeMotion?{bridgeMotion:element.bridgeMotion,...(state?.stowedBridges?.includes(element.id)?{bridgeStowed:true as const}:{})}:{}),...(element.mechanismInitial!==undefined?{mechanismState:currentMechanismState(element,state??{})!}:{}),...(element.variant?{variant:element.variant}:{}),...(element.hatchPolicy&&state?{hatchState:hatchIsOpen(element.hatchPolicy,element.id,state)?"open" as const:"closed" as const}:{}),
    undisclosed:!revealed.has(regionKey(compiled.id,element.regionId)),...(selectRegion.get(element.regionId)?{onSelect:selectRegion.get(element.regionId)!}:{})
  })):[],[compiled,visibleLayers,revealed,selectRegion,state?.liftOverrides,state?.liftFloorOverrides,state?.hatchOverrides,state?.basinDepthOverrides,state?.mechanismOverrides,state?.stowedBridges,state?.arcaneOverrides]);
  const regions=useMemo(()=>compiled?.regions.map(region=>({shape:region.shape,label:region.label,selected:region.id===selected,revealed:revealed.has(regionKey(compiled.id,region.id)),onSelect:selectRegion.get(region.id)!}))??[],[compiled,selected,revealed,selectRegion]);

  async function apply(action:MapAction,after?:(next:MapSessionState)=>void){
    const snapshot=currentState.current;
    if(!service||!snapshot||active.current||toolsOperation!=="idle")return;
    const token=generation.current;
    const prior=projectedState(scope);
    active.current=true;setBusy(true);setError(null);setNotice(null);
    try{
      // Hiding, reset and blackout revoke before async persistence; fail closed on conflict.
      if(action.kind==="hide"||action.kind==="reset"||(action.kind==="blackout"&&action.value)){
        suspendLocalProjection(scope,snapshot);
      }
      const next=await service.apply(scope,map,snapshot.version,action);
      if(generation.current!==token)return;
      currentState.current=next;setState(next);
      if(action.kind==="send"){
        const sent=publishLocalProjection(scope,next);
        setNotice(sent?(next.blackout?"View sent. Projection remains blacked out.":"Projection updated."):"View saved. Open projection to display it.");
      }else if(action.kind==="set-lift"||action.kind==="set-lift-floor"||action.kind==="set-hatch"||action.kind==="set-basin-depth"||action.kind==="set-mechanism-state"||action.kind==="set-bridge"||action.kind==="set-arcane-state"){if(prior){const view={...prior,version:next.version};if(next.liftOverrides)view.liftOverrides=[...next.liftOverrides];else delete view.liftOverrides;if(next.liftFloorOverrides)view.liftFloorOverrides=next.liftFloorOverrides.map(x=>({...x}));else delete view.liftFloorOverrides;if(next.hatchOverrides)view.hatchOverrides=[...next.hatchOverrides];else delete view.hatchOverrides;if(next.basinDepthOverrides)view.basinDepthOverrides=next.basinDepthOverrides.map(x=>({...x}));else delete view.basinDepthOverrides;if(next.mechanismOverrides)view.mechanismOverrides=next.mechanismOverrides.map(x=>({...x}));else delete view.mechanismOverrides;if(next.stowedBridges)view.stowedBridges=[...next.stowedBridges];else delete view.stowedBridges;if(next.arcaneOverrides)view.arcaneOverrides=next.arcaneOverrides.map(x=>({...x}));else delete view.arcaneOverrides;publishLocalProjection(scope,view);}}
      else if(action.kind==="hide"||action.kind==="reset"){
        revokeLocalProjection(scope,next,prior);
      }else if(action.kind==="blackout"){
        if(next.blackout){if(prior)publishLocalProjection(scope,{...prior,version:next.version,blackout:true});else suspendLocalProjection(scope,next);}
        else if(prior){
          // Unblackout only the last explicit camera and still-revealed regions.
          const allowed=new Set(next.revealed);
          const view={...prior,version:next.version,blackout:false,revealed:prior.revealed.filter(id=>allowed.has(id))};if(next.liftOverrides)view.liftOverrides=[...next.liftOverrides];else delete view.liftOverrides;if(next.liftFloorOverrides)view.liftFloorOverrides=next.liftFloorOverrides.map(x=>({...x}));else delete view.liftFloorOverrides;if(next.hatchOverrides)view.hatchOverrides=[...next.hatchOverrides];else delete view.hatchOverrides;if(next.basinDepthOverrides)view.basinDepthOverrides=next.basinDepthOverrides.map(x=>({...x}));else delete view.basinDepthOverrides;if(next.mechanismOverrides)view.mechanismOverrides=next.mechanismOverrides.map(x=>({...x}));else delete view.mechanismOverrides;if(next.stowedBridges)view.stowedBridges=[...next.stowedBridges];else delete view.stowedBridges;if(next.arcaneOverrides)view.arcaneOverrides=next.arcaneOverrides.map(x=>({...x}));else delete view.arcaneOverrides;publishLocalProjection(scope,view);
        }
      }
      after?.(next);
    }catch(reason){
      if(generation.current!==token)return;
      // Do not continue projecting a stale version when the compare-and-swap fails.
      try{suspendLocalProjection(scope,snapshot);}catch{closeLocalProjection();}
      setError(errorText(reason));
      try{
        const latest=await service.get(scope,map);
        if(generation.current===token){currentState.current=latest;setState(latest);resetCamera(n=>n+1);setSelected(null);}
      }catch{if(generation.current===token){currentState.current=null;setState(null);}}
    }finally{if(generation.current===token){active.current=false;setBusy(false);setConfirmReset(false);}}
  }
  function selectFloor(floorId:string){
    if(floorId===floor?.id)return;
    void apply({kind:"select-floor",floorId},()=>{
      resetCamera(n=>n+1);setSelected(null);
      if(route.floorId)onNavigate(viewRoute(route,map.id));
    });
  }
  function toggleLayer(layer:Layer){setVisibleLayers(old=>{const next=new Set(old);if(next.has(layer))next.delete(layer);else next.add(layer);return next;});}
  function openProjection(){
    if(!currentState.current)return;
    try{const wasOpen=launchProjection(scope,map,nativeStore,digest,repository);if(!wasOpen)suspendLocalProjection(scope,currentState.current);setProjection(projectionStatus(scope));setNotice(wasOpen?"Projection window focused.":"Projection window opened blacked out. Send a view explicitly.");}
    catch(reason){setError(errorText(reason));}
  }
  function send(){
    if(!floor)return;
    const camera=cameraInsideFloor(viewport.current?.currentView()??null,floor.bounds);
    // null is the domain fit-floor sentinel, not an empty viewport. Never
    // replace an entirely off-floor DM view with a full projected view.
    if(!camera){setNotice("Fit the floor or pan back to the map before sending.");return;}
    void apply({kind:"send",floorId:floor.id,camera});
  }
  if(!state||!floor||!compiled)return <div className="sc-b-shell">
    {error?<Status tone="error"><p>{error}</p><Button disabled={busy} onClick={()=>setRetry(value=>value+1)}>Retry map state</Button></Status>:<Status>Opening map state…</Status>}
  </div>;
  const revealedBounds=compiled.regions.filter(r=>revealed.has(regionKey(floor.id,r.id))).map(r=>r.shape.bounds);
  function fitRevealed(){if(!revealedBounds.length){viewport.current?.fit();return;}const x=Math.min(...revealedBounds.map(b=>b.x)),y=Math.min(...revealedBounds.map(b=>b.y));viewport.current?.fitBounds({x,y,width:Math.max(...revealedBounds.map(b=>b.x+b.width))-x,height:Math.max(...revealedBounds.map(b=>b.y+b.height))-y});}
  const projectionControls=<div className="sc-b-toolgroup" role="group" aria-label="Projection controls">
   <IconButton label="Open projection" icon="project" disabled={locked} onClick={openProjection}/>
   <IconButton label="Send to projection" icon="upload" variant="primary" disabled={locked||!projectionActive} onClick={send}/>
   <IconButton label={projection.blackout?"Show projection":"Blackout projection"} icon={projection.blackout?"eye":"eye-off"} disabled={locked||!projectionActive||!projection.hasView} onClick={()=>void apply({kind:"blackout",value:!projection.blackout})}/>
   {projectionActive&&<IconButton label="Disconnect projection" icon="close" onClick={closeLocalProjection}/>}
  </div>;
  return <div aria-busy={busy}>
   <MapFrame scope="local" title={map.title} mapChoice={{value:map.id,options:maps.map(m=>({value:m.id,label:m.title})),onChange:value=>onNavigate(viewRoute(route,value))}} locked={locked} toolbar={<>
     <IconButton label="Reader" icon="book" disabled={locked} onClick={()=>onNavigate({page:"reader",id:route.id,revision:route.revision})}/>
     <IconButton label="Reference" icon="reference" disabled={locked} onClick={()=>onNavigate({page:"reference",id:route.id,revision:route.revision})}/>
     <MapTools grid={grid} onGrid={()=>setGrid(v=>!v)} labels={labels} onLabels={()=>setLabels(v=>!v)} onZoom={factor=>viewport.current?.zoom(factor)} onFit={()=>viewport.current?.fit()} onFitRevealed={fitRevealed}/>
     {map.floors.length>1&&<ChoiceField label="Floor" value={floor.id} onChange={selectFloor} disabled={locked} options={map.floors.map(f=>({value:f.id,label:f.label+" · "+elevationText(f.elevation)}))}/>}
     {projectionControls}
   </>} status={error?<Status tone="error"><p>{error}</p><IconButton label="Reload map state" icon="reset" disabled={busy} onClick={()=>setRetry(v=>v+1)}/></Status>:notice?<Status>{notice}</Status>:null} tabs={[
    {id:"regions",label:"Regions",icon:"map",content:<section aria-label="Reveal regions">
      <div className="sc-b-panel-heading"><span className="sc-meta">{revealedBounds.length}/{compiled.regions.length} revealed</span></div>
      {(compiled.regions.length>8||query)&&<SearchField label="Search regions" value={query} onChange={setQuery}/>}
      <ul className="sc-b-regions">{compiled.regions.filter(r=>r.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())).map(region=>{const visible=revealed.has(regionKey(floor.id,region.id));return <li key={region.id}>
       <Button aria-current={selected===region.id?"true":undefined} onClick={()=>setSelected(region.id)}><span className="sc-b-region-copy">{region.label}<span className="sc-visually-hidden">{visible?" · Revealed":" · Hidden"}</span></span></Button>
       <IconButton label={(visible?"Hide ":"Reveal ")+region.label} icon={visible?"eye-off":"eye"} aria-pressed={visible} disabled={locked} onClick={()=>void apply({kind:visible?"hide":"reveal",floorId:floor.id,regionId:region.id})}/>
      </li>;})}</ul>
      {selectedRegion&&<div className="sc-b-panel-heading"><strong>{selectedRegion.label}</strong><IconButton label={isRevealed?"Hide region":"Reveal region"} icon={isRevealed?"eye-off":"eye"} variant="primary" disabled={locked} onClick={()=>void apply({kind:isRevealed?"hide":"reveal",floorId:floor.id,regionId:selectedRegion.id})}/></div>}
    </section>},
    {id:"layers",label:"Layers",icon:"layers",content:<MapLayerControls visible={visibleLayers} onToggle={toggleLayer}/>},
    {id:"tools",label:"Contextual tools",icon:"reference",keepMounted:true,content:<MapContextTools disabled={busy} onOperationState={setToolsOperation} nativeStore={nativeStore} identity={{id:route.id,revision:route.revision}} digest={digest} sessionId={session} mapId={map.id} floor={floor} regionId={selectedRegion?.id}/>},
    {id:"session",label:"Session & projection",icon:"project",content:<>{compiled.elements.filter(e=>e.arcaneEffect).map(e=><section key={e.id} aria-label={e.label}><ChoiceField label={e.label} value={currentArcaneState(e,state)!} disabled={locked} options={ARCANE_STATES.map(value=>({value,label:value[0]!.toUpperCase()+value.slice(1)}))} onChange={value=>{if(isArcaneState(value))void apply({kind:"set-arcane-state",effectId:e.id,state:value});}}/></section>)}{compiled.elements.filter(e=>e.bridgeMotion).map(e=><section key={e.id} aria-label={e.label}><ChoiceField label={e.label} value={state.stowedBridges?.includes(e.id)?"stowed":"deployed"} disabled={locked} options={[{value:"deployed",label:"Deployed"},{value:"stowed",label:"Stowed"}]} onChange={value=>{if(value==="deployed"||value==="stowed")void apply({kind:"set-bridge",bridgeId:e.id,stowed:value==="stowed"});}}/></section>)}{compiled.elements.filter(e=>e.mechanismInitial!==undefined).map(e=><section key={e.id} aria-label={e.label}><ChoiceField label={e.label} value={currentMechanismState(e,state)!} disabled={locked} options={mechanismStates(e.variant).map(value=>({value,label:mechanismStateLabel(value)}))} onChange={value=>{if(isMechanismState(e.variant,value))void apply({kind:"set-mechanism-state",mechanismId:e.id,state:value});}}/></section>)}{compiled.elements.filter(e=>e.basin).map(e=><BasinDepthControl key={e.id} label={e.label} depth={basinDepth(e.id,e.basin!.initialDepthMm,state)} max={e.basin!.maxDepthMm} disabled={locked} onApply={depthMm=>{void apply({kind:"set-basin-depth",basinId:e.id,depthMm});}}/>)}{compiled.elements.filter(e=>e.hatchPolicy).map(e=><section key={e.id} aria-label={e.label}><ChoiceField label={e.label} value={hatchIsOpen(e.hatchPolicy!,e.id,state)?"open":"closed"} disabled={locked} options={[{value:"open",label:"Open"},{value:"closed",label:"Closed"}]} onChange={value=>{if(value==="open"||value==="closed")void apply({kind:"set-hatch",hatchId:e.id,open:value==="open"});}}/></section>)}{compiled.elements.filter(e=>e.liftInitial||e.liftInitialFloorId).map(e=>{const p=liftPosition(map,e.id,state);return p?<section key={e.id} aria-label={e.label}><ChoiceField label={e.label+" · "+elevationText(p.elevation)} value={p.stop} disabled={locked} options={p.stops.map(({value,label})=>({value,label}))} onChange={stop=>{const target=p.stops.find(x=>x.value===stop);if(target)void apply(target.action);}}/></section>:null})}<section aria-label="Map session"><div className="sc-b-panel-heading"><span>Reset reveal state</span><IconButton label="Reset reveal state" icon="reset" disabled={locked||state.revealed.length===0&&state.blackout} onClick={()=>setConfirmReset(true)}/></div></section><section aria-label="Projection status"><p role="status">{projectionActive?(!projection.hasView?"Window open · No view sent":projection.blackout?"Window open · Blackout":"Window open · Live"):"Window closed"}</p></section></>}
   ]}>
     <MapViewport key={floor.id+":"+cameraReset} bounds={compiled.bounds} controls={viewport}>{(camera,size)=><MapRenderer items={items} regions={regions} view={camera} theme={mapTheme} gridMm={map.gridMm} grid={grid} labels={labels} width={size.width} height={size.height}/>}</MapViewport>
   </MapFrame>
    {confirmReset&&<ConfirmDialog title="Reset reveal state?" confirmLabel="Reset reveal state" pending={busy} onCancel={()=>setConfirmReset(false)} onConfirm={()=>void apply({kind:"reset"})}>
      <p>Hide every region and black out the projection?</p>
    </ConfirmDialog>}
  </div>;
}

export function MapWorkspace(props:MapWorkspaceProps){return <MapWorkspaceContent key={JSON.stringify([props.route.id,props.route.revision,props.route.mapId])} {...props}/>;}
function MapWorkspaceContent({store,storageError,route,onNavigate,theme}:MapWorkspaceProps){
  const [loaded,setLoaded]=useState<LoadedMap|null>(null);
  const [error,setError]=useState<string|null>(null);
  const [retry,setRetry]=useState(0);
  const [routing,setRouting]=useState(true);
  const {id,revision,mapId}=route;
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    let live=true;setLoaded(null);setError(null);
    if(!store)return;
    void (async()=>{
      // Native store returns the exact validated, prepared immutable map references.
      // Avoid cloning and validating the entire map package again on every entry.
      if(store.getMapWorkspace){
        const source=await store.getMapWorkspace({id,revision});
        if(!live)return;
        const map=source?.maps.find(m=>m.id===mapId);
        if(!source||!map)throw Error("Map or adventure revision not found.");
        setLoaded({map,maps:source.maps,title:source.title,digest:source.digest,boundBridges:source.boundBridgeMapIds?.includes(map.id)??false});
        return;
      }
      const before=(await store.list()).find(item=>item.id===id&&item.revision===revision);
      if(!before)throw Error("Adventure revision not found.");
      const adventure=await store.get({id,revision});
      const after=(await store.list()).find(item=>item.id===id&&item.revision===revision);
      if(!after||after.digest!==before.digest)throw Error("Adventure revision changed. Reload the map.");
      if(!live)return;
      const maps=adventure?.maps??[];
      const map=maps.find(m=>m.id===mapId);
      if(!map)throw Error("Map or adventure revision not found.");
      setLoaded({map:validateMap(map),maps,title:adventure!.manifest.title,digest:after.digest,boundBridges:!![...(adventure?.interactions?.bridgeBindings??[]),...(adventure?.interactions?.mapBindings??[])].some(b=>b.mapId===map.id)});
    })().catch(reason=>{if(live)setError(errorText(reason));});
    return()=>{live=false;};
  },[store,id,revision,mapId,retry]);
  useEffect(()=>{if(!loaded)return;let alive=true;setRouting(true);void openActivePlayMap(route,loaded.digest,()=>alive).then(redirected=>{if(alive&&!redirected){setRouting(false);heading.current?.focus()}}).catch(reason=>{if(alive){setError(errorText(reason));setRouting(false)}});return()=>{alive=false}},[loaded,route.id,route.revision,route.mapId,route.floorId,route.regionId]);
  const framed=useDMFrameMounted();
  return <div className={(framed?"sc-dm-view":"sc-theme")+" sc-native-workspace sc-map-route"} data-theme={theme}>
    <main aria-label="Map workspace">
      <h1 className="sc-visually-hidden" tabIndex={-1} ref={heading}>{loaded?.map.title??"Map"}</h1>
      {storageError?<Status tone="error"><p>{storageError}</p><Button onClick={()=>window.location.reload()}>Retry storage connection</Button></Status>
        :error?<Status tone="error"><p>{error}</p><Button onClick={()=>setRetry(value=>value+1)}>Retry map load</Button></Status>
        :!loaded||!store?<Status>Opening map…</Status>
        :routing?<Status>Opening map…</Status>:loaded.boundBridges?<Status>Open this map in a live Director session to resolve its linked map interactions.</Status>:<MapSession key={JSON.stringify([id,revision,mapId,"local"])} map={loaded.map} maps={loaded.maps} route={route} session="local" onNavigate={onNavigate} nativeStore={store} digest={loaded.digest}/>} 
    </main>
  </div>;
}
