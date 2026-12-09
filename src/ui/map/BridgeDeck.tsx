import {useLayoutEffect,useRef} from "react";
import type {BridgeMotion} from "../../domain/map/contracts";
import {bridgeGeometry,bridgePose} from "../../domain/map/bridge-motion";
export function BridgeDeck({motion,stowed,fill,ink,muted,detail,undisclosed,selected,onSelect}:{motion:BridgeMotion;stowed:boolean;fill:string;ink:string;muted:string;detail:boolean;undisclosed?:boolean;selected?:boolean;onSelect?:()=>void}){
 const {length,angleDeg}=bridgeGeometry(motion),h=motion.widthMm/2,target=stowed?1:0,current=useRef(target),deck=useRef<SVGGElement>(null);
 useLayoutEffect(()=>{
  const from=current.current;let frame=0;const paint=(n:number)=>{current.current=n;deck.current?.setAttribute("transform",bridgePose(motion,n));};
  if(from===target||window.matchMedia("(prefers-reduced-motion: reduce)").matches){paint(target);return;}
  paint(from);const begin=performance.now(),duration=280*Math.abs(target-from);
  const tick=(now:number)=>{const t=Math.min(1,Math.max(0,(now-begin)/duration));paint(from+(target-from)*t*t*(3-2*t));if(t<1)frame=requestAnimationFrame(tick);};frame=requestAnimationFrame(tick);return()=>cancelAnimationFrame(frame);
 },[target,motion]);
 const count=detail?Math.min(96,Math.floor(length/400)):0,marks=Array.from({length:count},(_,i)=>"M"+((i+1)*length/(count+1))+" "+(-h)+"V"+h).join("");
 return <g transform={`translate(${motion.start.x} ${motion.start.y}) rotate(${angleDeg})`} data-bridge-motion={motion.kind} data-bridge-state={stowed?"stowed":"deployed"} opacity={undisclosed?.5:1} onClick={onSelect} className={onSelect?"sc-map-selectable":undefined}>
  {stowed&&<rect x={0} y={-h} width={length} height={h*2} fill="none" stroke={muted} strokeDasharray="5 5" strokeWidth="1.3" vectorEffect="non-scaling-stroke" pointerEvents="none"/>}
  <g ref={deck} data-bridge-deck="" transform={bridgePose(motion,current.current)}><rect x={0} y={-h} width={length} height={h*2} fill={fill} stroke={ink} strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>{marks&&<path d={marks} fill="none" stroke={ink} strokeWidth=".8" vectorEffect="non-scaling-stroke" pointerEvents="none"/>}</g>
  {motion.kind!=="translate"&&<path d={`M0 ${-h}V${h}`} stroke={ink} strokeWidth="3" vectorEffect="non-scaling-stroke"/>}
  {selected&&<rect x={0} y={-h} width={length} height={h*2} fill="none" stroke={ink} strokeDasharray="7 3" vectorEffect="non-scaling-stroke"/>}
 </g>;
}
