import { useMemo,useState } from "react";
import type { Adventure,ReaderState,RevisionKey,Position } from "../../domain/adventure/contracts";
import type { MapDocument } from "../../domain/map/contracts";
import { createReaderIndex,checkPosition } from "../../domain/adventure/reader";
import { resolveBasinElements } from "../../domain/map/basin";
import { liftLandingKind } from "../../domain/map/lift-motion";
import { hatchIsOpen } from "../../domain/map/hatch-policy";
import { compileFloor } from "../../domain/map/geometry";
import type { NativeRoute } from "../../app/native-router";
import type { ReaderQueryStore } from "../../ui/adventure-content";
import { ChoiceField,Status } from "../../ui";
import { MapRenderer } from "../../ui/map/MapRenderer";
import { fitView } from "../../ui/map/camera";
import { useMeasuredSize } from "../../ui/map/MapViewport";
import { ReaderView } from "../ReaderView";

export function StudioReaderPreview({adventure,files}:{adventure:Adventure;files:ReadonlyMap<string,Uint8Array>}){
 const revision={id:adventure.manifest.id,revision:adventure.manifest.revision};
 const [route,setRoute]=useState<Extract<NativeRoute,{page:"reader"}>>({page:"reader",...revision});
 const [state,setState]=useState<ReaderState>({position:null,bookmarks:[]});
 const store=useMemo<ReaderQueryStore>(()=>{
  const index=createReaderIndex(adventure);
  const guard=(key:RevisionKey)=>{if(key.id!==adventure.manifest.id||key.revision!==adventure.manifest.revision)throw Error("Preview revision mismatch");};
  return {
   async getAsset(key,id){guard(key);const asset=adventure.assets.find(a=>a.id===id);const bytes=asset&&files.get(asset.path);if(!asset||!bytes)throw Error("Preview asset unavailable");return new Blob([Uint8Array.from(bytes).buffer],{type:asset.mediaType});},
   async search(key,query,filter){guard(key);return index.search(query,filter);},
   async backlinks(key,ref){guard(key);return index.backlinks(ref);}
  };
 },[adventure,files]);
 function bookmark(position:Position){const target=checkPosition(adventure,position);setState(old=>({...old,bookmarks:old.bookmarks.some(b=>b.chapterId===target.chapterId&&b.sectionId===target.sectionId)?old.bookmarks.filter(b=>b.chapterId!==target.chapterId||b.sectionId!==target.sectionId):old.bookmarks.length<128?[...old.bookmarks,target]:old.bookmarks}));}
 return <div className="sc-e-reader-preview" aria-label="Draft Reader preview"><ReaderView adventure={adventure} store={store} readerState={state} route={route} onNavigate={next=>{if(next.page==="reader"&&next.id===revision.id&&next.revision===revision.revision)setRoute(next);}} onPosition={position=>setState(old=>({...old,position}))} onBookmark={bookmark} saving={false} remote/></div>;
}
export function StudioMapPreview({map,floorId,selectedId,onSelect,theme="blueprint"}:{map:MapDocument;floorId:string;selectedId?:string;onSelect?:(id:string)=>void;theme?:"blueprint"|"obsidian"}){
 const {ref,size}=useMeasuredSize<HTMLDivElement>();
 const compiled=useMemo(()=>{try{return compileFloor(map,floorId);}catch{return null;}},[map,floorId]);
 const items=useMemo(()=>(compiled?resolveBasinElements(compiled.elements,{}).map(element=>({kind:liftLandingKind(element,{}),layer:element.layer,shape:element.shape,material:element.material,...(element.variant?{variant:element.variant}:{}),...(element.swing?{swing:element.swing}:{}),...(element.surface?{surface:element.surface}:{}),...(element.stair?{stair:element.stair}:{}),...(element.stairRoute?{stairRoute:element.stairRoute}:{}),...(element.spiralStair?{spiralStair:element.spiralStair}:{}),...(element.liquidSurfaceZ!==undefined?{liquidSurfaceZ:element.liquidSurfaceZ}:{}),...(element.riserEnds?{riserEnds:element.riserEnds}:{}),...(element.terrainSlope?{terrainSlope:element.terrainSlope}:{}),...(element.arcaneMotif?{arcaneMotif:element.arcaneMotif}:{}),...(element.arcaneEffect?{arcaneEffect:{state:element.arcaneEffect.initial,z:element.arcaneEffect.z,height:element.arcaneEffect.height}}:{}),...(element.mechanismInitial!==undefined?{mechanismState:element.mechanismInitial}:{}),...(element.hatchPolicy?{hatchState:hatchIsOpen(element.hatchPolicy,element.id,{})?"open" as const:"closed" as const}:{}),...(element.volume?{volume:element.volume}:{}),...(element.section?{section:element.section}:{}),...(element.bridgeMotion?{bridgeMotion:element.bridgeMotion}:{}),...(element.kind==="room"&&compiled.elements.some(e=>e.kind==="wall"&&e.regionId===element.regionId)?{outline:false as const}:{}),selected:element.id.split(":")[0]===selectedId,...(onSelect&&map.floors.find(f=>f.id===floorId)?.elements.some(e=>e.id===element.id.split(":")[0])?{onSelect:()=>onSelect(element.id.split(":")[0]!)}:{})})):[]),[compiled,selectedId,onSelect,map,floorId]);
 if(!compiled)return <Status tone="error">Unable to compile this validated floor.</Status>;
 const dimensions={width:size.width>1?size.width:960,height:size.height>1?size.height:540};
 return <div ref={ref} className="sc-e-map-preview" aria-label="Draft map preview">
  <MapRenderer items={items} view={fitView(compiled.bounds,dimensions)} theme={theme} gridMm={map.gridMm} grid width={dimensions.width} height={dimensions.height}/>
 </div>;
}
export function AdventureMapPreview({adventure}:{adventure:Adventure}){
 const maps=adventure.maps??[];
 const [mapId,setMapId]=useState(maps[0]?.id??"");
 const map=maps.find(m=>m.id===mapId)??maps[0];
 const [floorId,setFloorId]=useState("");
 const floor=map?.floors.find(f=>f.id===floorId)??map?.floors[0];
 const [theme,setTheme]=useState<"blueprint"|"obsidian">("blueprint");
 if(!map||!floor)return <Status>No maps in this package.</Status>;
 return <div className="sc-e-stack"><div className="sc-e-inline"><ChoiceField label="Preview map" value={map.id} options={maps.map(m=>({value:m.id,label:m.title}))} onChange={setMapId}/><ChoiceField label="Preview floor" value={floor.id} options={map.floors.map(f=>({value:f.id,label:f.label}))} onChange={setFloorId}/><ChoiceField label="Map theme" value={theme} options={[{value:"blueprint",label:"Blueprint"},{value:"obsidian",label:"Obsidian"}]} onChange={v=>setTheme(v==="obsidian"?"obsidian":"blueprint")}/></div><StudioMapPreview map={map} floorId={floor.id} theme={theme}/></div>;
}
