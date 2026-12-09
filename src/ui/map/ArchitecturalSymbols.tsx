import {memo,useMemo,useId,useLayoutEffect,useRef} from "react";
import type {ProjectionShape} from "../../domain/map/contracts";
import {spiralPoint} from "../../domain/map/spiral-stair";
import {flightGeometry} from "../../domain/map/stair-flight";
import {doorLeaves} from "../../domain/map/door-swing";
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
/** Animate only the presentation, using hinge-local SVG coordinates (including older WebKit).
 * Keep the same element on state changes; reverse cleanly from the current angle.
 * First paint/reconnect uses the actual state, with no replay or private state changes. */
function HingedLeaf({open,detail,pivot,direction,length,angle:maximum,border,palette}:{open:boolean;detail:boolean;pivot:number;direction:number;length:number;angle:number;border:number;palette:Paint}){
 const blade=useRef<SVGGElement>(null),arc=useRef<SVGPathElement>(null);
 const angle=useRef(open?maximum:0);
 useLayoutEffect(()=>{
  const target=open?maximum:0,start=angle.current;
  let frame=0;
  function paint(value:number){
   angle.current=value;
   blade.current?.setAttribute("transform","rotate("+value+")");
   arc.current?.setAttribute("opacity",String(Math.min(1,Math.abs(value/maximum))));
  }
  if(start===target||window.matchMedia("(prefers-reduced-motion: reduce)").matches){paint(target);return;}
  paint(start);
  const began=performance.now(),duration=220*Math.abs(target-start)/Math.abs(maximum);
  function tick(now:number){
   const progress=Math.max(0,Math.min(1,(now-began)/duration)),eased=progress*progress*(3-2*progress);
   paint(progress===1?target:start+(target-start)*eased);
   if(progress<1)frame=requestAnimationFrame(tick);
  }
  frame=requestAnimationFrame(tick);
  return ()=>cancelAnimationFrame(frame);
 },[open,maximum]);
 const rad=maximum*Math.PI/180,tip=direction*length,ox=pivot+tip*Math.cos(rad),oy=tip*Math.sin(rad);
 return <>
  <path ref={arc} data-door-swing="" d={`M${pivot+tip} 0A${length} ${length} 0 0 ${maximum>0?1:0} ${ox} ${oy}`} stroke={palette.muted} strokeWidth={border*.45} strokeDasharray={border*.95+" "+border*.65} opacity={open?1:0} visibility={detail?"visible":"hidden"} pointerEvents="none"/>
  <g transform={`translate(${pivot} 0)`}><g ref={blade} className="sc-map-door-leaf" transform={open?`rotate(${maximum})`:"rotate(0)"}><path data-door-leaf="" d={`M0 0H${tip}`} stroke={palette.ink} strokeWidth={Math.min(border*1.1,length*.13)}/></g></g>
  <circle cx={pivot} cy={0} r={Math.min(border*.48,length*.09)} fill={palette.ink} stroke="none"/>
 </>;
}
/** The portcullis rises out of the plan; a sliding wall retreats toward its authored start.
 * The persistent door state is the target; animation is purely presentational. */
function MovingBarrier({open,variant,length,j,h,border,ticks,detail,palette}:{open:boolean;variant:"portcullis"|"sliding-wall";length:number;j:number;h:number;border:number;ticks:number[];detail:boolean;palette:Paint}){
 const ref=useRef<SVGGElement>(null),progress=useRef(open?1:0);
 useLayoutEffect(()=>{
  let frame=0;const start=progress.current,target=open?1:0;
  const paint=(v:number)=>{progress.current=v;const node=ref.current;if(!node)return;node.setAttribute("opacity",String(variant==="portcullis"?1-v:1));node.setAttribute("transform",variant==="sliding-wall"?"scale("+Math.max(0,1-v)+" 1)":"scale(1 1)");};
  if(start===target||window.matchMedia("(prefers-reduced-motion: reduce)").matches){paint(target);return;}
  const began=performance.now(),duration=240*Math.abs(target-start);paint(start);
  const tick=(now:number)=>{const t=Math.max(0,Math.min(1,(now-began)/duration)),ease=t*t*(3-2*t);paint(t===1?target:start+(target-start)*ease);if(t<1)frame=requestAnimationFrame(tick);};
  frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame);
 },[open,variant]);
 return <g transform={`translate(${j} 0)`} pointerEvents="none"><g ref={ref} data-moving-barrier={variant} opacity={variant==="portcullis"&&open?0:1} transform={variant==="sliding-wall"&&open?"scale(0 1)":"scale(1 1)"}>
  {variant==="portcullis"?<><path d={`M0 0H${length}`} stroke={palette.ink} strokeWidth={border}/>{detail&&ticks.map((x,i)=><line key={i} x1={x-j} x2={x-j} y1={-h*.82} y2={h*.82} stroke={palette.ink} strokeWidth={border*.65}/>)}</>:<><rect x={0} y={-h} width={length} height={h*2} fill={palette.ink} stroke="none"/><rect x={0} y={-h+border} width={length} height={Math.max(0,h*2-border*2)} fill={palette.stone} stroke="none"/>{detail&&<path d={`M0 0H${length}`} stroke={palette.muted} strokeWidth={border*.45}/>}</>}
 </g></g>;
}
export const OpeningSymbol=memo(function OpeningSymbol({item,palette,gridMm,detail}:{item:Item;palette:Paint;gridMm:number;detail:boolean}){
 const a=item.shape.outer[0],b=item.shape.outer.at(-1);if(!a||!b)return null;
 const d=Math.hypot(b.x-a.x,b.y-a.y);if(d<=0)return null;
 const {width,border}=wallSection(gridMm),j=Math.min(border,d*.18),h=width/2,angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
 const v=resolveDoorVariant(item.variant,item.material),ink=palette.ink,accent=palette.accent,open=item.doorOpen===true,leaf=d-2*j;
 const curved=item.shape.outer.length>2,first=item.shape.outer[1]!,last=item.shape.outer.at(-2)!;
 const startTangent=Math.atan2(first.y-a.y,first.x-a.x)*180/Math.PI-angle,endTangent=Math.atan2(b.y-last.y,b.x-last.x)*180/Math.PI-angle;
 const rad=-angle*Math.PI/180,curvePath=item.shape.outer.map((p,i)=>{const x=p.x-a.x,y=p.y-a.y;return (i?"L":"M")+(x*Math.cos(rad)-y*Math.sin(rad))+" "+(x*Math.sin(rad)+y*Math.cos(rad));}).join("");
 const line=(x1:number,y1:number,x2:number,y2:number,key?:number)=><line key={key} x1={x1} y1={y1} x2={x2} y2={y2}/>;
 const ticks=Array.from({length:Math.min(96,Math.max(0,Math.floor((d-2*j)/(width*.85))))},(_,i)=>j+(i+1)*(d-2*j)/(Math.min(96,Math.max(0,Math.floor((d-2*j)/(width*.85))))+1));
 return <g data-opening-variant={item.kind==="window"?"window":v} data-door-state={item.kind==="door"&&v!=="archway"?(open?"open":"closed"):undefined} transform={`translate(${a.x} ${a.y}) rotate(${angle})`} onClick={item.onSelect} className={item.onSelect?"sc-map-selectable":undefined} opacity={item.undisclosed?.78:1}>
  <g fill={ink}><g transform={curved?`rotate(${startTangent})`:undefined}><rect x={0} y={-h} width={j} height={width}/></g><g transform={curved?`rotate(${endTangent} ${d} 0)`:undefined}><rect x={d-j} y={-h} width={j} height={width}/></g></g>
  <g fill="none" stroke={accent} strokeWidth={Math.min(border*.8,d*.12)} strokeLinecap="butt">
   {item.kind==="window"?(curved?<path data-curved-glazing="" d={curvePath}/>:<>{line(j,-h*.4,d-j,-h*.4)}{line(j,h*.4,d-j,h*.4)}</>):
    v==="hinged"?doorLeaves(j,d-j,item.swing).map((part,i)=><HingedLeaf key={i+":"+part.angle+":"+part.direction+":"+part.length} open={open} detail={detail} {...part} border={border} palette={palette}/>): 
    v==="portcullis"||v==="sliding-wall"?<MovingBarrier open={open} variant={v} length={leaf} j={j} h={h} border={border} ticks={ticks} detail={detail} palette={palette}/>:
    open&&v!=="archway"?<>{line(j,-h*.5,j+Math.min(leaf*.18,width*.45),-h*.5)}{line(d-j-Math.min(leaf*.18,width*.45),h*.5,d-j,h*.5)}</>:
    v==="bulkhead"?<><rect x={j} y={-h+border*.55} width={d-2*j} height={width-border*1.1} fill={palette.metal} stroke={ink}/>{line(d/2,-h+border*.55,d/2,h-border*.55)}</>:
    v==="gate"?<>{line(j,0,d-j,0)}{detail&&ticks.map((x,i)=>line(x,-h*.75,x,h*.75,i))}</>:
    v==="sliding"?<>{line(j,-h*.38,d*.61,-h*.38)}{line(d*.39,h*.38,d-j,h*.38)}</>:null}
  </g>
  {item.selected&&<rect x={0} y={-h} width={d} height={width} fill="none" stroke={accent} strokeWidth={border*.6}/>}
 </g>;
});
export function InfrastructureMark({item,palette,detail,stepDetail=detail}:{item:Item;palette:Paint;detail:boolean;stepDetail?:boolean}){
 const clip="sc-infra-"+useId().replace(/[^a-zA-Z0-9_-]/g,"");
 if(!detail)return null;
 if(item.kind==="stairs"&&item.spiralStair){
  const s=item.spiralStair,r=(s.innerRadiusMm+s.outerRadiusMm)/2,fmt=(p:{x:number;y:number})=>p.x+" "+p.y;
  const rings=[item.shape.outer,...item.shape.holes].map(r=>r.map((p,i)=>(i?"L":"M")+fmt(p)).join("")+"Z").join("");
  const treads=stepDetail?Array.from({length:s.steps-1},(_,i)=>"M"+fmt(spiralPoint(s,(i+1)/s.steps,s.innerRadiusMm))+"L"+fmt(spiralPoint(s,(i+1)/s.steps,s.outerRadiusMm))).join(""):"";
  const points=Array.from({length:33},(_,i)=>spiralPoint(s,.08+.82*i/32,r)),tip=points.at(-1)!,prev=points.at(-2)!,len=Math.max(1,Math.hypot(tip.x-prev.x,tip.y-prev.y)),ux=(tip.x-prev.x)/len,uy=(tip.y-prev.y)/len,head=(s.outerRadiusMm-s.innerRadiusMm)*.24;
  const arrow=points.map((p,i)=>(i?"L":"M")+fmt(p)).join("")+"M"+fmt({x:tip.x-ux*head-uy*head*.6,y:tip.y-uy*head+ux*head*.6})+"L"+fmt(tip)+"L"+fmt({x:tip.x-ux*head+uy*head*.6,y:tip.y-uy*head-ux*head*.6});
  return <g pointerEvents="none" data-stair-flight="spiral"><defs><clipPath id={clip}><path d={rings} clipRule="evenodd"/></clipPath></defs><g clipPath={"url(#"+clip+")"} fill="none" stroke={palette.ink}>{treads&&<path data-stair-treads={s.steps} d={treads} strokeWidth=".9" vectorEffect="non-scaling-stroke" opacity=".65"/>}<path data-stair-ascent="" d={arrow} strokeWidth="1.8" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round"/></g></g>;
 }
 if(item.kind==="stairs"&&(item.stair||item.stairRoute)){
  const flights=item.stairRoute?.flights??[item.stair!];
  const rings=[item.shape.outer,...item.shape.holes].map(r=>r.map((p,i)=>(i?"L":"M")+p.x+" "+p.y).join("")+"Z").join("");
  return <g pointerEvents="none" data-stair-flight={item.stairRoute?"composite":"straight"}><defs><clipPath id={clip}><path d={rings} clipRule="evenodd"/></clipPath></defs><g clipPath={"url(#"+clip+")"} fill="none" stroke={palette.ink}>
  {item.stairRoute?.landings.map((l,i)=><path key={"landing"+i} data-stair-landing="" d={l.outer.map((p,j)=>(j?"L":"M")+p.x+" "+p.y).join("")+"Z"} strokeWidth=".7" opacity=".55" vectorEffect="non-scaling-stroke"/>)}
  {flights.map((flight,i)=>{
  const {at,length,ux,uy,nx,ny}=flightGeometry(flight),fmt=(p:{x:number;y:number})=>p.x.toFixed(3)+" "+p.y.toFixed(3),h=flight.widthMm/2;
  const treads=stepDetail?Array.from({length:Math.max(0,flight.steps-1)},(_,i)=>"M"+fmt(at((i+1)/flight.steps,-h))+"L"+fmt(at((i+1)/flight.steps,h))).join(""):"";
  const tip=at(.85,0),tail=at(.15,0),head=Math.min(length*.18,h*.6),a={x:tip.x-ux*head+nx*head*.55,y:tip.y-uy*head+ny*head*.55},b={x:tip.x-ux*head-nx*head*.55,y:tip.y-uy*head-ny*head*.55};
  const arrow="M"+fmt(tail)+"L"+fmt(tip)+"M"+fmt(a)+"L"+fmt(tip)+"L"+fmt(b);

  return <g key={i}>{treads&&<path data-stair-treads={flight.steps} d={treads} strokeWidth=".9" vectorEffect="non-scaling-stroke" opacity=".65"/>}<path data-stair-ascent="" d={arrow} strokeWidth="1.8" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round"/></g>;
  })}
  </g></g>;
 }
 const {x,y,width:w,height:h}=item.shape.bounds;
 const size=Math.min(w,h),cx=x+w/2,cy=y+h/2;
 if(size<=0)return null;
 const t=size*.18,s=size*.26;
 const path=item.kind==="lift"?`M${cx-t} ${cy+s}V${cy-s}l${-t*.55} ${t*.55}m${t*.55} ${-t*.55} ${t*.55} ${t*.55} M${cx+t} ${cy-s}V${cy+s}l${-t*.55} ${-t*.55}m${t*.55} ${t*.55} ${t*.55} ${-t*.55}`:
 item.kind==="shaft"?`M${cx-t} ${cy-t}L${cx+t} ${cy+t}M${cx+t} ${cy-t}L${cx-t} ${cy+t}`:
 item.kind==="stairs"||item.kind==="ramp"?`M${cx} ${cy+s}V${cy-s}l${-t} ${t}m${t} ${-t} ${t} ${t}`:"";
 const rings=[item.shape.outer,...item.shape.holes].map(r=>r.map((p,i)=>(i?"L":"M")+p.x+" "+p.y).join("")+"Z").join("");
 return path?<g pointerEvents="none"><defs><clipPath id={clip}><path d={rings} clipRule="evenodd"/></clipPath></defs><path clipPath={"url(#"+clip+")"} d={path} fill="none" stroke={palette.ink} strokeWidth="1.5" vectorEffect="non-scaling-stroke"/></g>:null;
}
