import {memo} from "react";
import type {ProjectionShape} from "../../domain/map/contracts";
type Item=ProjectionShape&{selected?:boolean;undisclosed?:boolean;onSelect?:()=>void};
/** Same normalized graphic section across barrier variants. Physical width is
 * retained in section metadata and deliberately does not drive plan paint. */
export const BarrierSymbol=memo(function BarrierSymbol({item,gridMm,ink,muted,accent,detail}:{item:Item;gridMm:number;ink:string;muted:string;accent:string;detail:boolean}){
 const path=item.shape.outer.map((p,i)=>(i?"L":"M")+p.x+" "+p.y).join(""),width=gridMm*.18;
 const variant=item.variant==="parapet"||item.variant==="balustrade"?item.variant:"railing";
 return <g data-barrier-variant={variant} opacity={item.undisclosed?.5:1} onClick={item.onSelect} className={item.onSelect?"sc-map-selectable":undefined} fill="none" strokeLinejoin="round">
  <path d={path} stroke={ink} strokeWidth={width} strokeLinecap="butt"/>
  {variant==="parapet"?<path d={path} stroke={muted} strokeWidth={width*.56} strokeLinecap="butt"/>:
   <><path d={path} stroke={muted} strokeWidth={width*.55} strokeLinecap="butt"/>
    {detail&&<path d={path} stroke={ink} strokeWidth={variant==="balustrade"?width*.9:width*.62} strokeDasharray={variant==="balustrade"?width*.55+" "+width*1.7:width*.25+" "+width*3.1} strokeLinecap="round"/>}</>}
  {item.selected&&<path d={path} stroke={accent} strokeWidth={width*1.15} strokeDasharray={width*2+" "+width} pointerEvents="none"/>}
 </g>;
});
