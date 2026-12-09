import { memo, useId, useMemo,type MouseEvent,type ReactNode } from "react";
import type { CompiledShape, ProjectionShape, Bounds, Point, Material, ElementKind } from "../../domain/map/contracts";
import {spiralStepMm} from "../../domain/map/spiral-stair";
import {bridgeHitTransform} from "../../domain/map/bridge-motion";
import {BridgeDeck} from "./BridgeDeck";
import {BarrierSymbol} from "./BarrierSymbol";
import {isSolidKind} from "../../domain/map/spatial-volume";
import {ArcaneMark} from "./ArcaneMark";
import {TerrainContours,NaturalMark,hasNaturalMark} from "./TerrainMarks";
import {floorSurfaceKey} from "../../domain/map/floor-surface";
import {FloorPatternDefinition,visibleFloorSurfaces} from "./FloorPatterns";
import { scaleBar } from "./camera";
import {WallNetworkLayer,OpeningSymbol,InfrastructureMark} from "./ArchitecturalSymbols";

export const MAP_THEMES = ["blueprint", "obsidian", "basalt", "limestone"] as const;
export type MapTheme = typeof MAP_THEMES[number];
export type RenderItem = ProjectionShape & { id?:string;regionId?:string;selected?: boolean; undisclosed?: boolean; onSelect?: () => void;onDoorAction?:(point:{clientX:number;clientY:number})=>void;doorLabel?:string;onBridgeAction?:(point:{clientX:number;clientY:number})=>void;bridgeLabel?:string;onMechanismAction?:(point:{clientX:number;clientY:number})=>void;mechanismLabel?:string;onLiftAction?:(point:{clientX:number;clientY:number})=>void;liftLabel?:string;onHatchAction?:(point:{clientX:number;clientY:number})=>void;hatchLabel?:string };
const palettes = {
  blueprint: { canvas:"#e8eef2", grid:"#c1cbd4", stone:"#b9c9d4", wood:"#d9c5a5", metal:"#a5b3c4", glass:"#c5e3e7", neutral:"#d8e2e8", ink:"#253a4e", accent:"#2849a0", muted:"#4d6275", void:"#e8eef2",water:"#91c3d6",magma:"#d58b62",mud:"#a79576",rubble:"#a7a5a1",arcane:"#b5a7d6",chasm:"#626e80" },
  basalt: {canvas:"#15191d",grid:"#65706f",stone:"#30363a",wood:"#bca080",metal:"#b9c9cc",glass:"#86c7d7",neutral:"#3a3b3a",ink:"#d9cfc1",accent:"#d7a47a",muted:"#9c9b91",void:"#0c1115",water:"#275d70",magma:"#9c492c",mud:"#66543f",rubble:"#595a56",arcane:"#65518b",chasm:"#252c35" },
  limestone: {canvas:"#eae6dd",grid:"#b5ac9e",stone:"#f6f2e9",wood:"#927658",metal:"#667777",glass:"#8bb5bd",neutral:"#e5dfd2",ink:"#383a36",accent:"#80592f",muted:"#80786a",void:"#b2a89a",water:"#85b9c9",magma:"#ce7952",mud:"#a29375",rubble:"#b6ac9c",arcane:"#b3a1c9",chasm:"#727577" },
  obsidian: { canvas:"#151e2b", grid:"#344458", stone:"#46596a", wood:"#735d45", metal:"#58697b", glass:"#365d69", neutral:"#35475b", ink:"#d6e4ef", accent:"#a9c2ff", muted:"#bbc9d8", void:"#151e2b",water:"#286477",magma:"#9e492d",mud:"#735c45",rubble:"#626b76",arcane:"#705c9c",chasm:"#242934" },
} as const;
type Palette = {[K in keyof typeof palettes.blueprint]:string};

function ring(points: readonly Point[], closed: boolean): string {
  if (!points.length) return "";
  return points.map((point,index) => (index ? "L" : "M") + point.x + " " + point.y).join(" ") + (closed ? "Z" : "");
}
/** Serialize adapter-owned vertices only; no source path parsing, booleans or tessellation. */
export function shapePath(shape: CompiledShape): string {
  return ring(shape.outer,shape.closed) + shape.holes.map(hole=>ring(hole,true)).join("");
}
/** Exact globally anchored 600 mm crate hatch for axis-aligned rectangles.
 * Avoid one pattern paint per crate on WebKit; fall back for other geometry or
 * very large rectangles. No change to source shape, hit target or clipping. */
export function crateHatch(shape:CompiledShape):string|null{
 if(!shape.closed||shape.holes.length||shape.outer.length!==4)return null;
 const {x,y,width,height}=shape.bounds,r=x+width,b=y+height;
 if(width<=0||height<=0)return null;
 const corners=new Set([x+","+y,r+","+y,r+","+b,x+","+b]);
 if(new Set(shape.outer.map(p=>p.x+","+p.y)).size!==4||!shape.outer.every(p=>corners.has(p.x+","+p.y)))return null;
 const step=600,lines:string[]=[];
 if((width+height)/step>32)return null;
 // Tile diagonals have constant x-y and x+y, anchored at (0,0).
 for(let k=Math.ceil((x-b)/step);k<=Math.floor((r-y)/step);k++){
  const c=k*step,lo=Math.max(x,y+c),hi=Math.min(r,b+c);
  if(hi>lo)lines.push("M"+lo+" "+(lo-c)+"L"+hi+" "+(hi-c));
 }
 for(let k=Math.ceil((x+y)/step);k<=Math.floor((r+b)/step);k++){
  const c=k*step,lo=Math.max(x,c-b),hi=Math.min(r,c-y);
  if(hi>lo)lines.push("M"+lo+" "+(c-lo)+"L"+hi+" "+(c-hi));
 }
 return lines.join("");
}
function materialPaint(p:Palette,material:Material):string { return p[material] ?? p.neutral; }
const paintOrder=(kind:ElementKind)=>kind==="room"?0:kind==="terrain"?0.5:kind==="shaft"||kind==="vertical-opening"?1:kind==="lift"?2:kind==="wall"?6:kind==="door"||kind==="window"?7:kind==="column"?5:kind==="table"||kind==="crate"||kind==="bed"?4:3;
/** Solid top surfaces are painted in ascending absolute Z; preserve legacy layer order otherwise. */
export function compareMapPaint(a:ProjectionShape,b:ProjectionShape){
 const group=(s:ProjectionShape)=>isSolidKind(s.kind)?4:paintOrder(s.kind);
 const byGroup=group(a)-group(b);if(byGroup)return byGroup;
 if(a.kind==="terrain"&&b.kind==="terrain")return Number(a.liquidSurfaceZ!==undefined)-Number(b.liquidSurfaceZ!==undefined)||(a.liquidSurfaceZ??0)-(b.liquidSurfaceZ??0);
 if(isSolidKind(a.kind)&&isSolidKind(b.kind)){
  const top=(s:ProjectionShape)=>s.volume?s.volume.z+s.volume.height:0;
  return top(a)-top(b)||paintOrder(a.kind)-paintOrder(b.kind);
 }
 return paintOrder(a.kind)-paintOrder(b.kind);
}
const lineKinds = new Set<ElementKind>(["wall","door","window"]);
const verticalKinds = new Set<ElementKind>(["shaft","lift","vertical-opening"]);
/** The symbol registry is paint-only. Decorations are clipped to compiled footprints. */
const Shape = memo(function Shape({ item, palette, symbols,detail,stepDetail }: {item:RenderItem;palette:Palette;symbols:Record<string,string>;detail:boolean;stepDetail:boolean}) {
  const {shape,kind,material}=item;
  const path=useMemo(()=>shapePath(shape),[shape]);
  const line=lineKinds.has(kind);
  const vertical=verticalKinds.has(kind);
  const terrainPaint=kind==="terrain"&&item.surface?(item.surface.pattern==="ice"?palette.glass:item.surface.pattern==="obsidian"?palette.void:item.surface.pattern==="vegetation"?palette.stone:item.surface.pattern==="ash"?palette.rubble:Object.hasOwn(palette,item.surface.pattern)?palette[item.surface.pattern as keyof Palette]:undefined):undefined;
  const fill=!shape.closed ? "none" : terrainPaint??(vertical&&item.hatchState!=="closed" ? palette.void : materialPaint(palette,material));
  const stroke=kind==="room"&&item.outline===false?"none":item.undisclosed ? palette.muted : kind==="window"||kind==="platform" ? palette.accent : palette.ink;
  const symbol=(kind==="room"||kind==="platform"||kind==="terrain")&&item.surface?symbols["surface:"+floorSurfaceKey(item.surface)]:(kind==="stairs"&&!item.stair&&!item.stairRoute&&!item.spiralStair) || kind==="ramp" ? symbols.steps : kind==="shaft"||kind==="vertical-opening" ? symbols.void : kind==="bridge" ? symbols.bridge : kind==="crate" ? symbols.crate : kind==="bed" ? symbols.bed : kind==="table" ? symbols.table : undefined;
  const active=item.selected===true;
  const hatch=useMemo(()=>kind==="crate"?crateHatch(shape):null,[kind,shape]);
  const decoration=shape.closed&&symbol&&!item.arcaneMotif;
  const infrastructure=kind==="lift"||kind==="shaft"||kind==="stairs"||kind==="ramp";
  const base=<path {...(kind==="terrain"?{"data-terrain-pattern":item.surface?.pattern,"data-liquid-surface-z":item.liquidSurfaceZ}:{})} {...(kind==="platform"?{"data-platform-top":item.volume?item.volume.z+item.volume.height:undefined}:{})} d={path} fill={fill} fillOpacity={item.undisclosed ? .42 : 1} fillRule="evenodd" stroke={stroke} strokeWidth={kind==="wall" ? 3.2 : kind==="room" ? 1.2 : kind==="platform"?2:line ? 2.4 : 1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={kind==="door" ? "5 3" : kind==="window" ? "2 3" : undefined}
      {...(!decoration&&!active&&item.onSelect?{onClick:item.onSelect,className:"sc-map-selectable"}:{})}/>;
  if(kind==="conduit"){const width=item.section?.thicknessMm??150;return <g data-conduit-variant={item.variant} opacity={item.undisclosed?.5:1} fill="none" strokeLinejoin="round" strokeLinecap="butt" onClick={item.onSelect}><path d={path} stroke={palette.ink} strokeWidth={width}/><path d={path} stroke={item.variant==="channel"?palette.water:palette[material]} strokeWidth={width*.7}/>{detail&&item.variant==="duct"&&<path d={path} stroke={palette.ink} strokeWidth={width*.15} strokeDasharray={width*.35+" "+width*2}/>} {item.riserEnds?.map(end=>{const p=end==="start"?shape.outer[0]!:shape.outer.at(-1)!;return <g key={end} data-riser-end={end}><circle cx={p.x} cy={p.y} r={width*.65} fill={palette[material]} stroke={palette.ink} strokeWidth={width*.18}/><circle cx={p.x} cy={p.y} r={width*.25} fill={palette.ink}/></g>})}</g>;}
  if(kind==="mechanism"){const b=item.shape.bounds,scale=Math.min(b.width,b.height)/24;const mark:Record<string,string>={lever:"M4 20H20M12 20L17 4M15 4H19",valve:"M12 3V21M3 12H21M5 5L19 19M19 5L5 19","pressure-plate":"M5 5H19V19H5ZM9 9H15V15H9Z",trap:"M12 3L22 20H2ZM12 8V14M12 17V18",generator:"M14 2L5 13H11L10 22L19 10H13Z",pump:"M4 12H20M12 4L20 12L12 20",panel:"M4 4H20V20H4ZM8 8H16M8 12H16M8 16H13",container:"M5 5H19V19H5ZM5 9H19M5 15H19"};const stateMarks:Record<string,string>={rest:"M4 20H20M12 20L7 4M5 4H9",engaged:mark.lever!,closed:"M5 5L19 19M19 5L5 19M12 3V21M3 12H21",partial:"M4 12H20M12 4L20 12",open:"M4 12H20M16 8L20 12L16 16",released:"M5 5H19V19H5Z",pressed:mark["pressure-plate"]!,armed:mark.trap!,triggered:"M12 2V8M12 16V22M2 12H8M16 12H22M5 5L9 9M15 15L19 19M5 19L9 15M15 9L19 5",disarmed:"M12 3L22 20H2ZM8 12L11 15L16 9",off:"M7 7H17V17H7Z",on:mark[item.variant??""]??mark.panel!,fault:"M5 5L19 19M19 5L5 19",idle:"M5 5H19V19H5ZM9 8V16M15 8V16",active:"M5 5H19V19H5ZM9 8L16 12L9 16Z",empty:"M5 5H19V19H5Z",full:"M5 5H19V19H5ZM5 8H19M5 11H19M5 14H19M5 17H19"};const statePath=item.mechanismState==="partial"&&item.variant==="container"?"M5 5H19V19H5ZM5 12H19M5 16H19":item.mechanismState?stateMarks[item.mechanismState]:undefined;return <g data-mechanism={item.variant} data-mechanism-state={item.mechanismState} opacity={item.undisclosed?.5:1}>{base}<path d={statePath??mark[item.variant??""]??mark.panel} transform={`translate(${b.x+(b.width-24*scale)/2} ${b.y+(b.height-24*scale)/2}) scale(${scale})`} stroke={palette.ink} fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" pointerEvents="none"/></g>;}
  if(item.hatchState)return <g data-hatch-state={item.hatchState}>{base}{item.hatchState==="open"&&symbol&&<path d={path} fill={`url(#${symbol})`} fillRule="evenodd" pointerEvents="none"/>}{item.hatchState==="closed"&&<path d={path} fill="none" stroke={palette.ink} strokeWidth="2" strokeDasharray="5 3" vectorEffect="non-scaling-stroke" pointerEvents="none"/>}</g>;
  if(kind==="bridge"&&item.bridgeMotion)return <BridgeDeck motion={item.bridgeMotion} stowed={item.bridgeStowed===true} fill={fill} ink={palette.ink} muted={palette.muted} detail={detail} {...(item.undisclosed?{undisclosed:true}:{})} {...(item.selected?{selected:true}:{})} {...(item.onSelect?{onSelect:item.onSelect}:{})}/>;
  const natural=kind==="column"&&hasNaturalMark(item.variant);
  if(!decoration&&!active&&!infrastructure&&!natural&&!item.terrainSlope&&!item.arcaneMotif)return base;
  return <g onClick={item.onSelect} className={item.onSelect ? "sc-map-selectable" : undefined}>
    {base}
    {decoration && (hatch!==null?<path d={hatch} fill="none" stroke={palette.ink} strokeWidth=".8" vectorEffect="non-scaling-stroke" opacity={item.undisclosed?.5:1} pointerEvents="none"/>:<path d={path} fill={`url(#${symbol})`} fillOpacity={item.undisclosed ? .5 : 1} fillRule="evenodd" pointerEvents="none"/> )}
    {natural&&item.variant&&<NaturalMark variant={item.variant} shape={shape} path={path} ink={palette.ink}/>}
    {item.arcaneMotif&&<ArcaneMark motif={item.arcaneMotif} {...(item.arcaneEffect?{effect:item.arcaneEffect}:{})} path={path} ink={palette.ink} detail={detail}/>}
    {item.terrainSlope&&<TerrainContours slope={item.terrainSlope} shape={shape} path={path} ink={palette.ink} detail={detail}/>}
    {infrastructure&&<InfrastructureMark item={item} palette={palette} detail={detail} stepDetail={stepDetail}/>}
    {active && <path d={path} fill="none" stroke={palette.accent} strokeWidth="3" vectorEffect="non-scaling-stroke" strokeDasharray="7 3" pointerEvents="none"/>}
  </g>;
},(before,after)=>before.detail===after.detail&&before.stepDetail===after.stepDetail&&before.item.bridgeMotion===after.item.bridgeMotion&&before.item.bridgeStowed===after.item.bridgeStowed&&before.item.hatchState===after.item.hatchState&&before.item.stair===after.item.stair&&before.item.stairRoute===after.item.stairRoute&&before.item.spiralStair===after.item.spiralStair&&before.item.volume===after.item.volume&&before.item.section===after.item.section&&before.item.variant===after.item.variant&&before.item.surface===after.item.surface&&before.item.liquidSurfaceZ===after.item.liquidSurfaceZ&&before.item.riserEnds===after.item.riserEnds&&before.item.mechanismState===after.item.mechanismState&&before.item.terrainSlope===after.item.terrainSlope&&before.item.arcaneMotif===after.item.arcaneMotif&&before.item.arcaneEffect===after.item.arcaneEffect&&before.item.outline===after.item.outline&&before.palette===after.palette&&before.symbols===after.symbols&&before.item.shape===after.item.shape&&before.item.kind===after.item.kind&&before.item.material===after.item.material&&before.item.undisclosed===after.item.undisclosed&&before.item.selected===after.item.selected&&before.item.onSelect===after.item.onSelect);
type RegionItem={id?:string;explicitArchitecture?:boolean;shape:CompiledShape;selected:boolean;revealed:boolean;onSelect:()=>void;onContextMenu?:(event:MouseEvent<SVGPathElement>)=>void;label:string};
/** Camera and scale updates must not reconcile thousands of unchanged SVG children. */
type CrateBatch={items:RenderItem[];hatch:string|null};
/** Combine only consecutive rectangular crates whose inflated paint envelopes
 * are disjoint. The base paths remain individual, selectable and identical.
 * Keep separate groups for overlap, different alpha, selection and other
 * primitives. The gap is in world mm and covers non-scaling strokes at the
 * current (conservatively bucketed) pixel scale. No geometry is simplified. */
export function crateBatches(items:readonly RenderItem[],gap:number):CrateBatch[]{
 const result:CrateBatch[]=[];let run:RenderItem[]=[],hatches:string[]=[];
 const flush=()=>{if(run.length)result.push({items:run,hatch:run.length>1?hatches.join(""):null});run=[];hatches=[];};
 const overlaps=(a:Bounds,b:Bounds)=>a.x+a.width+gap>=b.x&&b.x+b.width+gap>=a.x&&a.y+a.height+gap>=b.y&&b.y+b.height+gap>=a.y;
 for(const item of items){
  const hatch=item.kind==="crate"&&!item.selected?crateHatch(item.shape):null;
  if(hatch===null||!Number.isFinite(gap)||gap<=0){flush();result.push({items:[item],hatch:null});continue;}
  if(run.length>=128||run.some(other=>!!other.undisclosed!==!!item.undisclosed||other.regionId!==item.regionId||overlaps(other.shape.bounds,item.shape.bounds)))flush();
  run.push(item);hatches.push(hatch);
 }
 flush();return result;
}
const CrateBase=memo(function CrateBase({item,palette}:{item:RenderItem;palette:Palette}){
 const path=useMemo(()=>shapePath(item.shape),[item.shape]);
 return <path d={path} fill={materialPaint(palette,item.material)} fillOpacity={item.undisclosed?.42:1} fillRule="evenodd" stroke={item.undisclosed?palette.muted:palette.ink} strokeWidth="1.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" onClick={item.onSelect} className={item.onSelect?"sc-map-selectable":undefined}/>;
});
const ElementLayer=memo(function ElementLayer({items,palette,symbols,gap,detail,dimUndisclosed=false}:{items:readonly RenderItem[];palette:Palette;symbols:Record<string,string>;gap:number;detail:boolean;dimUndisclosed?:boolean}){
 const batches=useMemo(()=>crateBatches(items,gap),[items,gap]);
 return <>{batches.map((batch,index)=>{const painted=batch.hatch!==null?<g key={batch.items[0]?.id??index}>{batch.items.map((item,i)=><CrateBase key={i} item={item} palette={palette}/>)}<path d={batch.hatch} fill="none" stroke={palette.ink} strokeWidth=".8" vectorEffect="non-scaling-stroke" opacity={batch.items[0]?.undisclosed?.5:1} pointerEvents="none"/></g>:<Shape key={batch.items[0]?.id??index} item={batch.items[0]!} palette={palette} symbols={symbols} detail={detail} stepDetail={batch.items[0]!.spiralStair?spiralStepMm(batch.items[0]!.spiralStair!)>=gap*2:(batch.items[0]!.stairRoute?.flights??(batch.items[0]!.stair?[batch.items[0]!.stair!]:[])).every(f=>Math.hypot(f.end.x-f.start.x,f.end.y-f.start.y)/f.steps>=gap*2)}/>;return dimUndisclosed?<g key={batch.items[0]?.id??index} className="sc-map-visibility-geometry" data-undisclosed={!!batch.items[0]?.undisclosed}>{painted}</g>:painted;})}</>;
});
const RegionLayer=memo(function RegionLayer({regions,palette}:{regions:readonly RegionItem[];palette:Palette}){
 return <>{regions.map((region,index)=><path key={index} d={shapePath(region.shape)} fill={palette.neutral} fillRule="evenodd" opacity={region.revealed?.28:.12} pointerEvents="none"/>)}</>;
});
/* Hit geometry is painted last and remains transparent. Furnishings and
 walls can never intercept a room selection. This layer is private DM only. */
const RegionHitLayer=memo(function RegionHitLayer({regions}:{regions:readonly RegionItem[]}){
 return <>{regions.map((region,index)=><path key={index} d={shapePath(region.shape)} fill="transparent" fillRule="evenodd" pointerEvents="fill" data-region-id={region.id} onClick={region.onSelect} onContextMenu={region.onContextMenu} className="sc-map-selectable sc-map-region-hit"><title>{region.label}</title></path>)}</>;
});
const SelectionLayer=memo(function SelectionLayer({regions,palette}:{regions:readonly RegionItem[];palette:Palette}){
 return <>{regions.filter(region=>region.selected).map((region,index)=><path key={index} d={shapePath(region.shape)} fill="none" stroke={palette.accent} strokeWidth="3" strokeDasharray="7 4" vectorEffect="non-scaling-stroke" pointerEvents="none" fillRule="evenodd"/>)}</>;
});
function FloorScene({animate,children}:{animate:boolean;children:ReactNode}){return animate?<g className="sc-map-floor-scene">{children}</g>:<>{children}</>;}
interface SharedMapRendererProps {
  view:Bounds; theme:MapTheme; gridMm:number; grid:boolean;width:number;height:number;labels?:boolean;ambient?:boolean;gridColor?:string;gridOpacity?:number;fixedGrid?:boolean;
}
export type MapRendererProps=SharedMapRendererProps & (
  {projection:true;items:readonly ProjectionShape[];regions?:never} |
  {projection?:false;items:readonly RenderItem[];regions?:readonly RegionItem[]}
);
export function MapRenderer({items,view,theme,gridMm,grid,width,height,projection=false,regions,labels=false,ambient=false,gridColor="#9aa9df",gridOpacity=.14,fixedGrid=false}:MapRendererProps) {
  const p=useMemo<Palette>(()=>ambient&&!projection&&(theme==="blueprint"||theme==="obsidian")?{...palettes[theme],ink:"var(--sc-text)",grid:"var(--sc-control-line)",accent:"var(--sc-accent)",muted:"var(--sc-muted)",stone:"var(--sc-map-stone,"+palettes[theme].stone+")",wood:"var(--sc-map-wood,"+palettes[theme].wood+")",metal:"var(--sc-map-metal,"+palettes[theme].metal+")",glass:"var(--sc-map-glass,"+palettes[theme].glass+")",neutral:"var(--sc-map-neutral,"+palettes[theme].neutral+")",void:"var(--sc-map-void,"+palettes[theme].void+")"}:palettes[theme],[ambient,projection,theme]);
  const uid=useId().replace(/[^a-zA-Z0-9_-]/g,"");
  const prefix="sc-map-"+uid;
  const baseSymbols=useMemo(()=>({steps:prefix+"steps",void:prefix+"void",bridge:prefix+"bridge",crate:prefix+"crate",bed:prefix+"bed",table:prefix+"table"}),[prefix]);
  // Broadcast/remote snapshots may carry a new array for an unchanged public
  // scene. Reuse its exact sanitized geometry; camera updates stay separate.
  // Serialization includes every rendered field; changed or revoked shapes
  // never reuse a prior scene. No source identity or private fields are kept.
  const sceneKey=useMemo(()=>projection?JSON.stringify(items.map(({kind,layer,shape,material,variant,outline,doorOpen,swing,surface,stair,stairRoute,spiralStair,volume,section,bridgeMotion,bridgeStowed,hatchState,liquidSurfaceZ,riserEnds,mechanismState,terrainSlope,arcaneMotif,arcaneEffect})=>({kind,layer,shape,material,...(variant?{variant}:{}),...(swing?{swing}:{}),...(surface?{surface}:{}),...(stair?{stair}:{}),...(stairRoute?{stairRoute}:{}),...(spiralStair?{spiralStair}:{}),...(volume?{volume}:{}),...(section?{section}:{}),...(bridgeMotion?{bridgeMotion}:{}),...(bridgeStowed===true?{bridgeStowed}:{}),...(hatchState?{hatchState}:{}),...(liquidSurfaceZ!==undefined?{liquidSurfaceZ}:{}),...(riserEnds?{riserEnds}:{}),...(mechanismState?{mechanismState}:{}),...(terrainSlope?{terrainSlope}:{}),...(arcaneMotif?{arcaneMotif}:{}),...(arcaneEffect?{arcaneEffect}:{}),...(outline===false?{outline}: {}),...(doorOpen===true?{doorOpen}: {})}))):null,[items,projection]);
  const publicScene=useMemo(()=>{if(sceneKey===null)return [];const counts=new Map<string,number>();return (JSON.parse(sceneKey) as ProjectionShape[]).sort(compareMapPaint).map(item=>{if(!item.bridgeMotion)return item;const key="public-bridge:"+JSON.stringify([item.bridgeMotion,item.shape,item.material]),n=counts.get(key)??0;counts.set(key,n+1);return {...item,id:key+":"+n};});},[sceneKey]);
  const privateScene=useMemo(()=>projection?[]:[...items].sort(compareMapPaint),[items,projection]);
  const ordered:readonly RenderItem[]=projection?publicScene:privateScene;
  const ordinary=useMemo(()=>ordered.filter(i=>!lineKinds.has(i.kind)&&i.kind!=="barrier"),[ordered]);
  const barriers=useMemo(()=>ordered.filter(i=>i.kind==="barrier"),[ordered]);
  const architectural=useMemo(()=>ordered.filter(i=>lineKinds.has(i.kind)),[ordered]);
  const openings=useMemo(()=>architectural.filter(i=>i.kind!=="wall"),[architectural]);
  // Public shapes have no private IDs. Stable geometry keys prevent a newly
  // disclosed opening from reusing a different door's running animation.
  const openingKeys=useMemo(()=>{const counts=new Map<string,number>();return openings.map(item=>{
   if(item.id)return "id:"+item.id;
   const base=JSON.stringify([item.kind,item.shape.outer,item.variant??null,item.material,item.swing??null]);
   const count=counts.get(base)??0;counts.set(base,count+1);return base+":"+count;
  });},[openings]);
  const explicitRoomIds=useMemo(()=>new Set(ordinary.filter(i=>i.kind==="room").flatMap(i=>(i.regionId?[i.regionId]:[]))),[ordinary]);
  // Grid pattern uses physical millimetres. Suppress dense grids instead of drawing a different scale.
  const privateAmbient=ambient&&!projection;
  const worldPerPixel=view.width/Math.max(1,Math.min(width,height*view.width/view.height));
  const physicalStep=gridMm/worldPerPixel;
  const detail=physicalStep>=14;
  const surfaceDefs=useMemo(()=>visibleFloorSurfaces(ordinary,worldPerPixel),[ordinary,worldPerPixel]);
  const surfaceIds=[...surfaceDefs.keys()].sort().join("|");
  const symbols=useMemo(()=>({...baseSymbols,...Object.fromEntries(surfaceIds.split("|").filter(Boolean).map(key=>["surface:"+key,prefix+"surface-"+key]))}),[baseSymbols,prefix,surfaceIds]);
  // Use integer multiples of the authored grid when zoomed out; never draw an unrelated screen-space grid.
  const displayGrid=privateAmbient&&gridMm>0?gridMm*Math.max(1,Math.ceil(18/Math.max(.00001,physicalStep))):gridMm;
  const gridStep=fixedGrid?gridMm:displayGrid;
  const density=(pixels:number)=>Math.max(0,Math.min(1,(pixels-3)/5));
  const minorAlpha=fixedGrid?density(physicalStep):1,majorStep=gridMm*5,majorAlpha=fixedGrid?(1-minorAlpha)*density(physicalStep*5):0;
  const gridVisible=grid&&gridMm>0&&(fixedGrid?minorAlpha>0:privateAmbient||physicalStep>=8),majorVisible=grid&&gridMm>0&&majorAlpha>0;
  const gridPaint=(alpha:number)=>alpha*(privateAmbient?gridOpacity:ambient&&!projection?.18:.55);
  const drawnWidth=Math.min(width,height*view.width/view.height);
  const scale=scaleBar(view.width,drawnWidth);
  const gap=drawnWidth>0?2**Math.ceil(Math.log2(3*view.width/drawnWidth)):Infinity;
  return <div className="sc-map-renderer" data-map-theme={theme} style={{background:ambient&&!projection&&(theme==="blueprint"||theme==="obsidian")?"transparent":p.canvas,color:p.ink}}>
    <svg role="img" aria-label={projection?"Projected map":"Map plan"} viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">
      <defs>
        {[...surfaceDefs.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([key,surface])=><FloorPatternDefinition key={key} id={prefix+"surface-"+key} surface={surface} ink={p.ink}/>)}
        <pattern id={prefix+"grid"} patternUnits="userSpaceOnUse" width={gridStep||1} height={gridStep||1}><path d={`M${gridStep||1} 0H0V${gridStep||1}`} fill="none" stroke={privateAmbient?gridColor:p.grid} strokeWidth={privateAmbient?worldPerPixel:1} {...(privateAmbient?{}:{vectorEffect:"non-scaling-stroke" as const})}/></pattern>
        {majorVisible&&<pattern id={prefix+"grid-major"} patternUnits="userSpaceOnUse" width={majorStep} height={majorStep}><path d={`M${majorStep} 0H0V${majorStep}`} fill="none" stroke={privateAmbient?gridColor:p.grid} strokeWidth={worldPerPixel} /></pattern>}
        {privateAmbient&&<pattern id={prefix+"stone"} patternUnits="userSpaceOnUse" width={displayGrid||Math.max(1,18*worldPerPixel)} height={displayGrid||Math.max(1,18*worldPerPixel)}><path d={`M0 0H${displayGrid||18*worldPerPixel}M0 ${(displayGrid||18*worldPerPixel)/2}H${displayGrid||18*worldPerPixel}M${(displayGrid||18*worldPerPixel)/2} 0V${(displayGrid||18*worldPerPixel)/2}M0 ${(displayGrid||18*worldPerPixel)/2}V${displayGrid||18*worldPerPixel}`} fill="none" stroke="#92a5d9" strokeWidth={.65*worldPerPixel}/></pattern>}
        <pattern id={symbols.steps} patternUnits="userSpaceOnUse" width="300" height="300"><path d="M0 0H300" stroke={p.ink} strokeWidth="1.2" vectorEffect="non-scaling-stroke"/></pattern>
        <pattern id={symbols.void} patternUnits="userSpaceOnUse" width="450" height="450"><path d="M-225 225 225-225M0 450 450 0M225 675 675 225" stroke={p.muted} strokeWidth=".8" vectorEffect="non-scaling-stroke" opacity=".55"/></pattern>
        <pattern id={symbols.bridge} patternUnits="userSpaceOnUse" width="400" height="400"><path d="M0 0V400" stroke={p.ink} strokeWidth=".9" vectorEffect="non-scaling-stroke"/></pattern>
        <pattern id={symbols.crate} patternUnits="userSpaceOnUse" width="600" height="600"><path d="M0 0 600 600M600 0 0 600" stroke={p.ink} strokeWidth=".8" vectorEffect="non-scaling-stroke"/></pattern>
        <pattern id={symbols.bed} patternUnits="userSpaceOnUse" width="450" height="450"><path d="M0 225H450" stroke={p.ink} strokeWidth=".8" vectorEffect="non-scaling-stroke"/></pattern>
        <pattern id={symbols.table} patternUnits="userSpaceOnUse" width="500" height="500"><circle cx="250" cy="250" r="35" fill={p.ink} opacity=".35"/></pattern>
      </defs>
      <FloorScene animate={privateAmbient}>
      {!projection && !privateAmbient && regions && <RegionLayer regions={regions} palette={p}/>}
      {privateAmbient&&regions&&<g pointerEvents="none">{regions.map((region,i)=>{if(region.id&&explicitRoomIds.has(region.id))return null;const path=shapePath(region.shape);return <g key={region.id??i} className="sc-map-region-appearance" data-revealed={region.revealed} data-selected={region.selected}>
        <path className="sc-map-region-surface" d={path} fillRule="evenodd" stroke="none" style={{stroke:"none"}}/>
        <path className="sc-map-region-texture" d={path} fill={`url(#${prefix}stone)`} fillRule="evenodd" stroke="none"/>
        {!region.explicitArchitecture&&<><path className="sc-map-region-outline-visible" d={path} fill="none" stroke="#b8c6f0" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/><path className="sc-map-region-outline-hidden" d={path} fill="none" stroke="#93a5d2" strokeWidth="1.35" strokeDasharray="5 4" vectorEffect="non-scaling-stroke"/></>}
      </g>})}</g>}
      <ElementLayer items={ordinary} palette={p} symbols={symbols} gap={gap} detail={detail} dimUndisclosed={privateAmbient}/>
      {gridVisible&&<rect x={view.x} y={view.y} width={view.width} height={view.height} fill={`url(#${prefix}grid)`} pointerEvents="none" opacity={gridPaint(minorAlpha)}/>}
      {majorVisible&&<rect x={view.x} y={view.y} width={view.width} height={view.height} fill={`url(#${prefix}grid-major)`} pointerEvents="none" opacity={gridPaint(majorAlpha)}/>}
      {barriers.map((item,i)=><BarrierSymbol key={item.id??i} item={item} gridMm={gridMm} ink={p.ink} muted={p.muted} accent={p.accent} detail={detail}/>)}
      <WallNetworkLayer items={architectural} palette={p} gridMm={gridMm} detail={detail}/>
      {openings.map((item,i)=><OpeningSymbol key={openingKeys[i]} item={item} palette={p} gridMm={gridMm} detail={detail}/>)}
      {!projection && regions && <SelectionLayer regions={regions} palette={p}/>}
      {!projection && labels && regions && <g pointerEvents="none" fill={p.ink} textAnchor="middle" dominantBaseline="middle" fontSize={Math.max(1,14*view.width/Math.max(1,drawnWidth))}>{regions.map((region,i)=>{const b=region.shape.bounds,fs=Math.max(1,12*worldPerPixel);if(privateAmbient&&(b.width/worldPerPixel<52||b.height/worldPerPixel<30))return null;const limit=Math.max(4,Math.floor(b.width/worldPerPixel/7)),name=privateAmbient?region.label.toUpperCase():region.label,label=privateAmbient&&name.length>limit?name.slice(0,Math.max(1,limit-1))+"…":name;return <text key={region.id??i} className={privateAmbient?"sc-map-region-label":undefined} x={b.x+b.width/2} y={b.y+b.height/2} {...(privateAmbient?{fontSize:fs,fontWeight:region.revealed?650:550,opacity:region.revealed?1:.66,stroke:"#101326",strokeWidth:2*worldPerPixel,paintOrder:"stroke",letterSpacing:.45*worldPerPixel}: {})}>{label}</text>})}</g>}

    </FloorScene>
    {!projection && regions && <RegionHitLayer regions={regions}/>}
    {!projection&&<g>{openings.filter(i=>i.kind==="door"&&i.onDoorAction).map((item,i)=><path key={item.id??i} d={shapePath(item.shape)} fill="none" stroke="transparent" strokeWidth={Math.max(gridMm/3,20*worldPerPixel)} pointerEvents="stroke" className="sc-map-door-hit" tabIndex={0} role="button" aria-label={(item.doorLabel??"Door")+" · "+(item.doorOpen?"Open":"Closed")} onClick={e=>{e.preventDefault();e.stopPropagation();item.onDoorAction?.(e)}} onContextMenu={e=>{e.preventDefault();e.stopPropagation();item.onDoorAction?.(e)}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();e.stopPropagation();const rect=e.currentTarget.getBoundingClientRect();item.onDoorAction?.({clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2});}}}><title>{(item.doorLabel??"Door")+" — "+(item.doorOpen?"Open":"Closed")}</title></path>)}</g>}
    {!projection&&<g>{ordinary.filter(i=>i.kind==="bridge"&&i.onBridgeAction).map((item,i)=><path key={item.id??i} d={shapePath(item.shape)} transform={item.bridgeMotion&&(item.bridgeMotion.kind==="rotate"||item.bridgeMotion.kind==="translate")?bridgeHitTransform(item.bridgeMotion,item.bridgeStowed===true):undefined} fill="transparent" stroke="none" pointerEvents="fill" className="sc-map-door-hit" tabIndex={0} role="button" aria-label={(item.bridgeLabel??"Bridge")+" · "+(item.bridgeStowed?"Stowed":"Deployed")} onClick={e=>{e.preventDefault();e.stopPropagation();item.onBridgeAction?.(e)}} onContextMenu={e=>{e.preventDefault();e.stopPropagation();item.onBridgeAction?.(e)}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();e.stopPropagation();const r=e.currentTarget.getBoundingClientRect();item.onBridgeAction?.({clientX:r.left+r.width/2,clientY:r.top+r.height/2});}}}><title>{(item.bridgeLabel??"Bridge")+" — "+(item.bridgeStowed?"Stowed":"Deployed")}</title></path>)}</g>}
    {!projection&&<g>{ordinary.filter(i=>i.onMechanismAction).map((item,i)=><path key={item.id??i} d={shapePath(item.shape)} fill="transparent" stroke="none" pointerEvents="fill" className="sc-map-door-hit" tabIndex={0} role="button" aria-label={(item.mechanismLabel??"Mechanism")+" · "+(item.mechanismState??item.arcaneEffect?.state??"Interactions")} onClick={e=>{e.preventDefault();e.stopPropagation();item.onMechanismAction?.(e)}} onContextMenu={e=>{e.preventDefault();e.stopPropagation();item.onMechanismAction?.(e)}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();e.stopPropagation();const r=e.currentTarget.getBoundingClientRect();item.onMechanismAction?.({clientX:r.left+r.width/2,clientY:r.top+r.height/2});}}}><title>{item.mechanismLabel??"Mechanism"}</title></path>)}</g>}
    {!projection&&<g>{ordinary.filter(i=>i.onLiftAction).map((item,i)=><path key={item.id??i} d={shapePath(item.shape)} fill="transparent" stroke="none" pointerEvents="fill" className="sc-map-door-hit" tabIndex={0} role="button" aria-label={(item.liftLabel??"Lift")+" · "+(item.kind==="lift"?"Cabin present":"Cabin absent")} onClick={e=>{e.preventDefault();e.stopPropagation();item.onLiftAction?.(e)}} onContextMenu={e=>{e.preventDefault();e.stopPropagation();item.onLiftAction?.(e)}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();e.stopPropagation();const r=e.currentTarget.getBoundingClientRect();item.onLiftAction?.({clientX:r.left+r.width/2,clientY:r.top+r.height/2});}}}><title>{item.liftLabel??"Lift"}</title></path>)}</g>}
    {!projection&&<g>{ordinary.filter(i=>i.onHatchAction).map((item,i)=><path key={item.id??i} d={shapePath(item.shape)} fill="transparent" stroke="none" pointerEvents="fill" className="sc-map-door-hit" tabIndex={0} role="button" aria-label={(item.hatchLabel??"Hatch")+" · "+(item.hatchState==="open"?"Open":"Closed")} onClick={e=>{e.preventDefault();e.stopPropagation();item.onHatchAction?.(e)}} onContextMenu={e=>{e.preventDefault();e.stopPropagation();item.onHatchAction?.(e)}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();e.stopPropagation();const r=e.currentTarget.getBoundingClientRect();item.onHatchAction?.({clientX:r.left+r.width/2,clientY:r.top+r.height/2});}}}><title>{item.hatchLabel??"Hatch"}</title></path>)}</g>}
    </svg>
    {scale && height>0 && <div className="sc-map-scale" aria-label={"Map scale "+scale.label} style={{background:ambient&&!projection?"transparent":p.canvas,color:p.ink}}><span>{scale.label}</span><div style={{width:scale.pixels,borderColor:p.ink}}/></div>}
  </div>;
}
