import {useId} from "react";
import type {ArcaneMotif,PublicArcaneEffect} from "../../domain/map/contracts";
export function ArcaneMark({motif,effect,path,ink,detail}:{motif:ArcaneMotif;effect?:PublicArcaneEffect;path:string;ink:string;detail:boolean}){
 const id=useId(),r=motif.radiusMm,s=effect?.state,rot=motif.angleMilliDeg/1000;
 const pts=Array.from({length:motif.spokes},(_,i)=>{const a=i*2*Math.PI/motif.spokes;return {x:Math.cos(a),y:Math.sin(a),a};});
 const poly=(radius:number)=>pts.map((p,i)=>(i?"L":"M")+p.x*radius+" "+p.y*radius).join("")+"Z";
 const spokes=pts.map(p=>`M${p.x*r*.76} ${p.y*r*.76}L${p.x*r*.95} ${p.y*r*.95}`).join("");
 const star=pts.flatMap((p,i)=>{const a=p.a+Math.PI/motif.spokes;return [{x:p.x*r*.76,y:p.y*r*.76},{x:Math.cos(a)*r*.38,y:Math.sin(a)*r*.38}];}).map((p,i)=>(i?"L":"M")+p.x+" "+p.y).join("")+"Z";
 return <g data-arcane-motif={motif.kind} data-arcane-state={s} data-arcane-z={effect?.z} data-arcane-height={effect?.height} pointerEvents="none">
  <defs><clipPath id={id}><path d={path} clipRule="evenodd"/></clipPath></defs>
  <g clipPath={`url(#${id})`}><g transform={`translate(${motif.center.x} ${motif.center.y}) rotate(${rot})`} fill="none" stroke={ink} strokeWidth={s==="active"?2.2:1.3} opacity={s==="exhausted"?.48:1} strokeDasharray={s==="latent"?"5 3":s==="exhausted"?"2 5":undefined}>
   {motif.kind==="portal"?<ellipse rx={r*.62} ry={r} vectorEffect="non-scaling-stroke"/>:<circle r={r} vectorEffect="non-scaling-stroke"/>}
   {detail&&<>{motif.kind==="seal"?<path d={star} vectorEffect="non-scaling-stroke"/>:motif.kind==="rune"?<path d={`M0 ${-r*.64}V${r*.64}M${-r*.52} ${-r*.15}L0 ${-r*.64} ${r*.52} ${-r*.15}M${-r*.44} ${r*.24}L0 ${r*.64} ${r*.44} ${r*.24}`} vectorEffect="non-scaling-stroke"/>:motif.kind==="portal"?<ellipse rx={r*.42} ry={r*.74} vectorEffect="non-scaling-stroke"/>:motif.kind==="field"?<path d={poly(r*.72)} vectorEffect="non-scaling-stroke"/>:<circle r={r*.62} vectorEffect="non-scaling-stroke"/>}<path d={spokes} vectorEffect="non-scaling-stroke"/></>}
   {s==="active"&&<circle r={r*.16} fill={ink} fillOpacity=".15" vectorEffect="non-scaling-stroke"/>}
   {s==="exhausted"&&<path d={`M${-r*.18} ${-r*.18}L${r*.18} ${r*.18}M${-r*.18} ${r*.18}L${r*.18} ${-r*.18}`} vectorEffect="non-scaling-stroke" strokeDasharray="none"/>}
  </g></g>
 </g>;
}
