import {memo,useMemo,useId} from "react";
import type {ProjectionShape} from "../../domain/map/contracts";
import {resolveDoorVariant} from "../../domain/map/variants";
import {buildWallNetwork,wallSection} from "./wall-network";

type Paint={ink:string;neutral:string;stone:string;wood:string;metal:string;muted:string;accent:string;void:string;canvas:string};
type Item=ProjectionShape&{selected?:boolean;onSelect?:()=>void;undisclosed?:boolean};
export const WallNetworkLayer=memo(function WallNetworkLayer({items,palette,gridMm,detail}:{items:readonly Item[];palette:Paint;gridMm:number;detail:boolean}){
 const id="sc-walls-"+useId().replace(/[^a-zA-Z0-9_-]/g,""),{width,border}=wallSection(gridMm);
 const network=useMemo(()=>buildWallNetwork(items,width,border,detail),[items,width,border,detail]);
 if(!network.outer)return null;
 return <g data-wall-network="uniform">
  <defs><clipPath id={id+"-core"}><path d={network.core} fillRule="nonzero"/></clipPath></defs>
  <g pointerEvents="none">
   <path data-wall-outline="" d={network.outer} fill={palette.ink} fillRule="nonzero"/>
   <path data-wall-core="" d={network.core} fill={palette.stone} fillRule="nonzero"/>
   <g clipPath={"url(#"+id+"-core)"} fill="none" strokeLinecap="butt">
    <path d={network.details.brick} stroke={palette.muted} strokeWidth={border*.46}/>
    <path d={network.details.rock} stroke={palette.muted} strokeWidth={border*.7}/>
    <path d={network.details.metal} stroke={palette.metal} strokeWidth={border*.7}/>
    <path d={network.details.fence} stroke={palette.wood} strokeWidth={border*.95}/>
   </g>
  </g>
  {items.filter(i=>i.kind==="wall"&&(i.onSelect||i.selected)).map((i,n)=><path key={n} d={i.shape.outer.map((p,j)=>(j?"L":"M")+p.x+" "+p.y).join("")} fill="none" stroke={i.selected?palette.accent:"transparent"} strokeWidth={width} pointerEvents={i.onSelect?"stroke":"none"} onClick={i.onSelect}/>)}
 </g>;
});
export const OpeningSymbol=memo(function OpeningSymbol({item,palette,gridMm,detail}:{item:Item;palette:Paint;gridMm:number;detail:boolean}){
 const a=item.shape.outer[0],b=item.shape.outer.at(-1);if(!a||!b)return null;
 const d=Math.hypot(b.x-a.x,b.y-a.y);if(d<=0)return null;
 const {width,border}=wallSection(gridMm),j=Math.min(border,d*.18),h=width/2,angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
 const v=resolveDoorVariant(item.variant,item.material),ink=palette.ink,accent=palette.accent,open=item.doorOpen===true,leaf=d-2*j;
 const line=(x1:number,y1:number,x2:number,y2:number,key?:number)=><line key={key} x1={x1} y1={y1} x2={x2} y2={y2}/>;
 const ticks=Array.from({length:Math.min(96,Math.max(0,Math.floor((d-2*j)/(width*.85))))},(_,i)=>j+(i+1)*(d-2*j)/(Math.min(96,Math.max(0,Math.floor((d-2*j)/(width*.85))))+1));
 return <g data-opening-variant={item.kind==="window"?"window":v} data-door-state={item.kind==="door"&&v!=="archway"?(open?"open":"closed"):undefined} transform={`translate(${a.x} ${a.y}) rotate(${angle})`} onClick={item.onSelect} className={item.onSelect?"sc-map-selectable":undefined} opacity={item.undisclosed?.78:1}>
  <g fill={ink}><rect x={0} y={-h} width={j} height={width}/><rect x={d-j} y={-h} width={j} height={width}/></g>
  <g fill="none" stroke={accent} strokeWidth={Math.min(border*.8,d*.12)} strokeLinecap="butt">
   {item.kind==="window"?<>{line(j,-h*.4,d-j,-h*.4)}{line(j,h*.4,d-j,h*.4)}</>:
    v==="hinged"?<>{detail&&<path data-door-swing="" d={`M${j} ${-leaf}A${leaf} ${leaf} 0 0 1 ${d-j} 0`} stroke={palette.muted} strokeWidth={border*.45} strokeDasharray={border*.95+" "+border*.65}/> }<g transform={`translate(${j} 0)`}><g className="sc-map-door-leaf" style={{transform:open?"rotate(-90deg)":"rotate(0deg)"}}><path data-door-leaf="" d={`M0 0H${leaf}`} stroke={ink} strokeWidth={Math.min(border*1.1,d*.13)}/></g></g><circle cx={j} cy={0} r={Math.min(border*.48,d*.09)} fill={ink} stroke="none"/></>:
    open&&v!=="archway"?<>{line(j,-h*.5,j+Math.min(leaf*.18,width*.45),-h*.5)}{line(d-j-Math.min(leaf*.18,width*.45),h*.5,d-j,h*.5)}</>:
    v==="bulkhead"?<><rect x={j} y={-h+border*.55} width={d-2*j} height={width-border*1.1} fill={palette.metal} stroke={ink}/>{line(d/2,-h+border*.55,d/2,h-border*.55)}</>:
    v==="gate"?<>{line(j,0,d-j,0)}{detail&&ticks.map((x,i)=>line(x,-h*.75,x,h*.75,i))}</>:
    v==="sliding"?<>{line(j,-h*.38,d*.61,-h*.38)}{line(d*.39,h*.38,d-j,h*.38)}</>:null}
  </g>
  {item.selected&&<rect x={0} y={-h} width={d} height={width} fill="none" stroke={accent} strokeWidth={border*.6}/>}
 </g>;
});
export function InfrastructureMark({item,palette,detail}:{item:Item;palette:Paint;detail:boolean}){
 const clip="sc-infra-"+useId().replace(/[^a-zA-Z0-9_-]/g,"");
 if(!detail)return null;const {x,y,width:w,height:h}=item.shape.bounds;
 const size=Math.min(w,h),cx=x+w/2,cy=y+h/2;
 if(size<=0)return null;
 const t=size*.18,s=size*.26;
 const path=item.kind==="lift"?`M${cx-t} ${cy+s}V${cy-s}l${-t*.55} ${t*.55}m${t*.55} ${-t*.55} ${t*.55} ${t*.55} M${cx+t} ${cy-s}V${cy+s}l${-t*.55} ${-t*.55}m${t*.55} ${t*.55} ${t*.55} ${-t*.55}`:
 item.kind==="shaft"?`M${cx-t} ${cy-t}L${cx+t} ${cy+t}M${cx+t} ${cy-t}L${cx-t} ${cy+t}`:
 item.kind==="stairs"||item.kind==="ramp"?`M${cx} ${cy+s}V${cy-s}l${-t} ${t}m${t} ${-t} ${t} ${t}`:"";
 const rings=[item.shape.outer,...item.shape.holes].map(r=>r.map((p,i)=>(i?"L":"M")+p.x+" "+p.y).join("")+"Z").join("");
 return path?<g pointerEvents="none"><defs><clipPath id={clip}><path d={rings} clipRule="evenodd"/></clipPath></defs><path clipPath={"url(#"+clip+")"} d={path} fill="none" stroke={palette.ink} strokeWidth="1.5" vectorEffect="non-scaling-stroke"/></g>:null;
}
