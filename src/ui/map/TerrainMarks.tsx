import {useId} from "react";
import type {CompiledShape,CompiledTerrainSlope,MapVariant} from "../../domain/map/contracts";
const natural:Partial<Record<MapVariant,string>>={boulder:"M3 16L7 6 15 3 21 9 18 18 10 21Z M7 6L10 13 3 16M10 13L15 3M10 13L18 18",stalagmite:"M12 3L21 19 3 19ZM12 3V16M7 16H17",stalactite:"M3 5H21L12 21ZM7 8H17M12 8V21",trunk:"M12 4C7 4 4 7 4 12S7 20 12 20 20 17 20 12 17 4 12 4ZM12 8C9 8 8 10 8 12S9 16 12 16 16 14 16 12 14 8 12 8Z"};
export function hasNaturalMark(variant:MapVariant|undefined){return variant!==undefined&&Object.hasOwn(natural,variant);}
export function NaturalMark({variant,shape,path,ink}:{variant:MapVariant;shape:CompiledShape;path:string;ink:string}){
 const id=useId(),b=shape.bounds,k=Math.min(b.width,b.height)/24;
 return <g clipPath={`url(#${id})`} data-natural-solid={variant} pointerEvents="none"><defs><clipPath id={id}><path d={path} clipRule="evenodd"/></clipPath></defs><path d={natural[variant]} transform={`translate(${b.x+(b.width-24*k)/2} ${b.y+(b.height-24*k)/2}) scale(${k})`} fill="none" stroke={ink} strokeWidth="1.2" strokeLinejoin="round" strokeLinecap="round"/></g>;
}
export function TerrainContours({slope,shape,path,ink,detail}:{slope:CompiledTerrainSlope;shape:CompiledShape;path:string;ink:string;detail:boolean}){
 const id=useId(),dx=slope.end.x-slope.start.x,dy=slope.end.y-slope.start.y,len=Math.hypot(dx,dy),nx=-dy/len,ny=dx/len,span=Math.hypot(shape.bounds.width,shape.bounds.height)+1;
 const lines=Array.from({length:detail?slope.contours:0},(_,i)=>{const t=(i+1)/(slope.contours+1),x=slope.start.x+dx*t,y=slope.start.y+dy*t;return `M${x-nx*span} ${y-ny*span}L${x+nx*span} ${y+ny*span}`;}).join("");
 return <g data-terrain-slope="" data-slope-bottom={slope.bottomZ} data-slope-top={slope.bottomZ+slope.riseMm} pointerEvents="none">{lines&&<><defs><clipPath id={id}><path d={path} clipRule="evenodd"/></clipPath></defs><path data-terrain-contours={slope.contours} clipPath={`url(#${id})`} d={lines} fill="none" stroke={ink} strokeWidth="1" vectorEffect="non-scaling-stroke" opacity=".8"/></>}</g>;
}
