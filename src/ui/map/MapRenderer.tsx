import { memo, useId, useMemo } from "react";
import type { CompiledShape, ProjectionShape, Bounds, Point, Material, ElementKind } from "../../domain/map/contracts";
import { scaleBar } from "./camera";

export type MapTheme = "blueprint" | "obsidian";
export const MAP_THEMES = ["blueprint", "obsidian"] as const;
export type RenderItem = ProjectionShape & { selected?: boolean; undisclosed?: boolean; onSelect?: () => void };
const palettes = {
  blueprint: { canvas:"#e8eef2", grid:"#c1cbd4", stone:"#b9c9d4", wood:"#d9c5a5", metal:"#a5b3c4", glass:"#c5e3e7", neutral:"#d8e2e8", ink:"#253a4e", accent:"#2849a0", muted:"#4d6275", void:"#e8eef2" },
  obsidian: { canvas:"#151e2b", grid:"#344458", stone:"#46596a", wood:"#735d45", metal:"#58697b", glass:"#365d69", neutral:"#35475b", ink:"#d6e4ef", accent:"#a9c2ff", muted:"#bbc9d8", void:"#151e2b" },
} as const;
type Palette = typeof palettes[MapTheme];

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
const paintOrder=(kind:ElementKind)=>kind==="room"?0:verticalKinds.has(kind)?1:kind==="wall"?5:kind==="door"||kind==="window"?6:kind==="column"?4:kind==="table"||kind==="crate"||kind==="bed"?3:2;
const lineKinds = new Set<ElementKind>(["wall","door","window"]);
const verticalKinds = new Set<ElementKind>(["shaft","lift","vertical-opening"]);
/** The symbol registry is paint-only. Decorations are clipped to compiled footprints. */
const Shape = memo(function Shape({ item, palette, symbols }: {item:RenderItem;palette:Palette;symbols:Record<string,string>}) {
  const {shape,kind,material}=item;
  const path=useMemo(()=>shapePath(shape),[shape]);
  const line=lineKinds.has(kind);
  const vertical=verticalKinds.has(kind);
  const fill=!shape.closed ? "none" : vertical ? palette.void : materialPaint(palette,material);
  const stroke=item.undisclosed ? palette.muted : kind==="window" ? palette.accent : palette.ink;
  const symbol=kind==="stairs" || kind==="ramp" ? symbols.steps : vertical ? symbols.void : kind==="bridge" ? symbols.bridge : kind==="crate" ? symbols.crate : kind==="bed" ? symbols.bed : kind==="table" ? symbols.table : undefined;
  const active=item.selected===true;
  const hatch=useMemo(()=>kind==="crate"?crateHatch(shape):null,[kind,shape]);
  const decoration=shape.closed&&symbol;
  const base=<path d={path} fill={fill} fillOpacity={item.undisclosed ? .42 : 1} fillRule="evenodd" stroke={stroke} strokeWidth={kind==="wall" ? 3.2 : kind==="room" ? 1.2 : line ? 2.4 : 1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={kind==="door" ? "5 3" : kind==="window" ? "2 3" : undefined}
      {...(!decoration&&!active&&item.onSelect?{onClick:item.onSelect,className:"sc-map-selectable"}:{})}/>;
  if(!decoration&&!active)return base;
  return <g onClick={item.onSelect} className={item.onSelect ? "sc-map-selectable" : undefined}>
    {base}
    {decoration && (hatch!==null?<path d={hatch} fill="none" stroke={palette.ink} strokeWidth=".8" vectorEffect="non-scaling-stroke" opacity={item.undisclosed?.5:1} pointerEvents="none"/>:<path d={path} fill={`url(#${symbol})`} fillOpacity={item.undisclosed ? .5 : 1} fillRule="evenodd" pointerEvents="none"/> )}
    {active && <path d={path} fill="none" stroke={palette.accent} strokeWidth="3" vectorEffect="non-scaling-stroke" strokeDasharray="7 3" pointerEvents="none"/>}
  </g>;
},(before,after)=>before.palette===after.palette&&before.symbols===after.symbols&&before.item.shape===after.item.shape&&before.item.kind===after.item.kind&&before.item.material===after.item.material&&before.item.undisclosed===after.item.undisclosed&&before.item.selected===after.item.selected&&before.item.onSelect===after.item.onSelect);
type RegionItem={shape:CompiledShape;selected:boolean;revealed:boolean;onSelect:()=>void;label:string};
/** Camera and scale updates must not reconcile thousands of unchanged SVG children. */
const ElementLayer=memo(function ElementLayer({items,palette,symbols}:{items:readonly RenderItem[];palette:Palette;symbols:Record<string,string>}){
 return <>{items.map((item,index)=><Shape key={index} item={item} palette={palette} symbols={symbols}/>)}</>;
});
const RegionLayer=memo(function RegionLayer({regions,palette}:{regions:readonly RegionItem[];palette:Palette}){
 return <>{regions.map((region,index)=><path key={index} d={shapePath(region.shape)} fill={palette.neutral} fillRule="evenodd" opacity={region.revealed?.28:.12} onClick={region.onSelect} className="sc-map-selectable"><title>{region.label}</title></path>)}</>;
});
const SelectionLayer=memo(function SelectionLayer({regions,palette}:{regions:readonly RegionItem[];palette:Palette}){
 return <>{regions.filter(region=>region.selected).map((region,index)=><path key={index} d={shapePath(region.shape)} fill="none" stroke={palette.accent} strokeWidth="3" strokeDasharray="7 4" vectorEffect="non-scaling-stroke" pointerEvents="none" fillRule="evenodd"/>)}</>;
});
interface SharedMapRendererProps {
  view:Bounds; theme:MapTheme; gridMm:number; grid:boolean;width:number;height:number;
}
export type MapRendererProps=SharedMapRendererProps & (
  {projection:true;items:readonly ProjectionShape[];regions?:never} |
  {projection?:false;items:readonly RenderItem[];regions?:readonly RegionItem[]}
);
export function MapRenderer({items,view,theme,gridMm,grid,width,height,projection=false,regions}:MapRendererProps) {
  const p=palettes[theme];
  const uid=useId().replace(/[^a-zA-Z0-9_-]/g,"");
  const prefix="sc-map-"+uid;
  const symbols=useMemo(()=>({steps:prefix+"steps",void:prefix+"void",bridge:prefix+"bridge",crate:prefix+"crate",bed:prefix+"bed",table:prefix+"table"}),[prefix]);
  // Broadcast/remote snapshots may carry a new array for an unchanged public
  // scene. Reuse its exact sanitized geometry; camera updates stay separate.
  // Serialization includes every rendered field; changed or revoked shapes
  // never reuse a prior scene. No source identity or private fields are kept.
  const sceneKey=useMemo(()=>projection?JSON.stringify(items.map(({kind,layer,shape,material})=>({kind,layer,shape,material}))):null,[items,projection]);
  const publicScene=useMemo(()=>sceneKey===null?[]:(JSON.parse(sceneKey) as ProjectionShape[]).sort((a,b)=>paintOrder(a.kind)-paintOrder(b.kind)),[sceneKey]);
  const privateScene=useMemo(()=>projection?[]:[...items].sort((a,b)=>paintOrder(a.kind)-paintOrder(b.kind)),[items,projection]);
  const ordered=projection?publicScene:privateScene;
  // Grid pattern uses physical millimetres. Suppress dense grids instead of drawing a different scale.
  const gridVisible=grid && gridMm>0 && gridMm/view.width*Math.min(width,height*view.width/view.height)>=8;
  const drawnWidth=Math.min(width,height*view.width/view.height);
  const scale=scaleBar(view.width,drawnWidth);
  return <div className="sc-map-renderer" data-map-theme={theme} style={{background:p.canvas,color:p.ink}}>
    <svg role="img" aria-label={projection?"Projected map":"Map plan"} viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <pattern id={prefix+"grid"} patternUnits="userSpaceOnUse" width={gridMm||1} height={gridMm||1}><path d={`M${gridMm||1} 0H0V${gridMm||1}`} fill="none" stroke={p.grid} strokeWidth="1" vectorEffect="non-scaling-stroke"/></pattern>
        <pattern id={symbols.steps} patternUnits="userSpaceOnUse" width="300" height="300"><path d="M0 0H300" stroke={p.ink} strokeWidth="1.2" vectorEffect="non-scaling-stroke"/></pattern>
        <pattern id={symbols.void} patternUnits="userSpaceOnUse" width="450" height="450"><path d="M-225 225 225-225M0 450 450 0M225 675 675 225" stroke={p.muted} strokeWidth=".8" vectorEffect="non-scaling-stroke" opacity=".55"/></pattern>
        <pattern id={symbols.bridge} patternUnits="userSpaceOnUse" width="400" height="400"><path d="M0 0V400" stroke={p.ink} strokeWidth=".9" vectorEffect="non-scaling-stroke"/></pattern>
        <pattern id={symbols.crate} patternUnits="userSpaceOnUse" width="600" height="600"><path d="M0 0 600 600M600 0 0 600" stroke={p.ink} strokeWidth=".8" vectorEffect="non-scaling-stroke"/></pattern>
        <pattern id={symbols.bed} patternUnits="userSpaceOnUse" width="450" height="450"><path d="M0 225H450" stroke={p.ink} strokeWidth=".8" vectorEffect="non-scaling-stroke"/></pattern>
        <pattern id={symbols.table} patternUnits="userSpaceOnUse" width="500" height="500"><circle cx="250" cy="250" r="35" fill={p.ink} opacity=".35"/></pattern>
      </defs>
      {!projection && regions && <RegionLayer regions={regions} palette={p}/>}
      <ElementLayer items={ordered} palette={p} symbols={symbols}/>
      {gridVisible && <rect x={view.x} y={view.y} width={view.width} height={view.height} fill={`url(#${prefix}grid)`} pointerEvents="none" opacity=".55"/>}
      {!projection && regions && <SelectionLayer regions={regions} palette={p}/>}

    </svg>
    {scale && height>0 && <div className="sc-map-scale" aria-label={"Map scale "+scale.label} style={{background:p.canvas,color:p.ink}}><span>{scale.label}</span><div style={{width:scale.pixels,borderColor:p.ink}}/></div>}
  </div>;
}
