import type {Bounds,CompiledShape,Point,ProjectionDTO} from "../../domain/map/contracts";
export const MARK_COLORS=["#bca8ff","#83e3d2","#eb8ba4","#eacb85","#e5e9f2","#78b9fa"] as const;
export type MarkKind="pen"|"text"|"symbol"|"pin";
export type MapMark={id:string;kind:MarkKind;color:string;width:number;points:Point[];text:string;shared:boolean;size?:number};
export const MARK_SIZE_MIN=12,MARK_SIZE_MAX=96;
export const defaultMarkSize=(kind:MarkKind)=>kind==="pin"?36:kind==="symbol"?32:24;
export const markSize=(mark:MapMark)=>mark.size??defaultMarkSize(mark.kind);
// Stable grid-relative units: 40 size units = one authored cell.
// Preserve all existing stored sizes and wire values, independent of camera.
export const MARK_UNITS_PER_CELL=40;
export const markUnitMm=(gridMm:number)=>gridMm/MARK_UNITS_PER_CELL;
export const markWorldSize=(mark:MapMark,gridMm:number)=>markSize(mark)*markUnitMm(gridMm);
export const markSizeLabel=(value:number)=>`${Number((value/MARK_UNITS_PER_CELL*100).toFixed(1))}%`;
export const clampMarkSize=(n:number)=>Math.max(MARK_SIZE_MIN,Math.min(MARK_SIZE_MAX,Math.round(n)));
export type MapPing={id:string;point:Point;until:number};
export const pingDuration=1800;
export function pingInRegions(p:Point,regions:readonly CompiledShape[]){return disclosedMarks([{id:"ping",kind:"pin",color:MARK_COLORS[0],width:1,points:[p],text:"",shared:true}],regions).length===1}
export type MarkEditor={key:string;apply:(before:MapMark[],after:MapMark[])=>boolean;ping?:(point:Point)=>boolean};
export type MarkPublication={signature:string;marks:MapMark[];editor?:MarkEditor;ping?:MapPing};
const markKey=(marks:readonly MapMark[])=>JSON.stringify(marks.map(m=>[m.id,m.kind,m.color,m.width,m.text,m.shared,m.kind==="pen"?null:markSize(m),m.points.map(p=>[p.x,p.y])]));
export const equalMarks=(a:readonly MapMark[],b:readonly MapMark[])=>markKey(a)===markKey(b);
export const MAX_MARKS=128,MAX_POINTS=256;
const record=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const within=(p:Point,b:Bounds)=>p.x>=b.x&&p.x<=b.x+b.width&&p.y>=b.y&&p.y<=b.y+b.height;
export function validateMarks(value:unknown,bounds?:Bounds,publicOnly=false):MapMark[]{
 if(!Array.isArray(value)||value.length>MAX_MARKS)throw Error("Invalid annotation count");
 const ids=new Set<string>();
 return value.map((m:unknown)=>{
  if(!record(m)||Object.keys(m).length!==(Object.hasOwn(m,"size")?8:7)||typeof m.id!=="string"||!/^[-a-zA-Z0-9]{1,64}$/.test(m.id)||ids.has(m.id)||typeof m.kind!=="string"||!["pen","text","symbol","pin"].includes(m.kind)||typeof m.color!=="string"||!MARK_COLORS.includes(m.color as typeof MARK_COLORS[number])||typeof m.width!=="number"||!Number.isInteger(m.width)||m.width<1||m.width>8||typeof m.text!=="string"||m.text.length>100||typeof m.shared!=="boolean"||(publicOnly&&!m.shared)||!Array.isArray(m.points)||m.points.length<1||m.points.length>MAX_POINTS||(m.kind!=="pen"&&m.points.length!==1)||(Object.hasOwn(m,"size")&&(m.kind==="pen"||typeof m.size!=="number"||!Number.isInteger(m.size)||m.size<MARK_SIZE_MIN||m.size>MARK_SIZE_MAX)))throw Error("Invalid annotation");
  const points=m.points.map((q:unknown)=>{if(!record(q)||Object.keys(q).length!==2||typeof q.x!=="number"||typeof q.y!=="number"||!Number.isInteger(q.x)||!Number.isInteger(q.y)||Math.abs(q.x)>1000000||Math.abs(q.y)>1000000)throw Error("Invalid annotation coordinate");const pt={x:q.x,y:q.y};if(bounds&&!within(pt,bounds))throw Error("Annotation outside floor");return pt});
  ids.add(m.id);return {id:m.id,kind:m.kind as MarkKind,color:m.color,width:m.width,text:m.text,shared:m.shared,points,...(m.kind!=="pen"?{size:typeof m.size==="number"?m.size:defaultMarkSize(m.kind as MarkKind)}:{})};
 });
}
export const sceneSignature=(dto:ProjectionDTO)=>JSON.stringify([dto.blackout,dto.bounds,dto.gridMm,dto.shapes]);
// Strict interior and edge intersection: never transmit a pen crossing the
// boundary of a disclosed region or a hole, even if its endpoints are inside.
const cross=(a:Point,b:Point,c:Point)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const on=(a:Point,b:Point,c:Point)=>cross(a,b,c)===0&&c.x>=Math.min(a.x,b.x)&&c.x<=Math.max(a.x,b.x)&&c.y>=Math.min(a.y,b.y)&&c.y<=Math.max(a.y,b.y);
function hit(a:Point,b:Point,c:Point,d:Point){const x=cross(a,b,c),y=cross(a,b,d),u=cross(c,d,a),v=cross(c,d,b);return on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b)||(x*y<0&&u*v<0)}
function inside(p:Point,ring:Point[]){let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i]!,b=ring[j]!;if(on(a,b,p))return false;if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside}return inside}
function covered(mark:MapMark,s:CompiledShape){
 if(!s.closed||!mark.points.every(p=>within(p,s.bounds)&&inside(p,s.outer)&&s.holes.every(h=>!inside(p,h)&&!h.some((a,i)=>on(a,h[(i+1)%h.length]!,p)))))return false;
 if(mark.points.length<2)return true;
 for(let i=1;i<mark.points.length;i++){const a=mark.points[i-1]!,b=mark.points[i]!;for(const ring of [s.outer,...s.holes])if(ring.some((c,j)=>hit(a,b,c,ring[(j+1)%ring.length]!)))return false}
 return true;
}
export function disclosedMarks(marks:MapMark[],regions:readonly CompiledShape[]){return marks.filter(m=>m.shared&&regions.some(s=>covered(m,s)))}

/** Snap to the closest authored cell centre that is within the current bounds. */
export function snapPinToGrid(point:Point,bounds:Bounds,gridMm:number):Point|null{
 if(!Number.isInteger(gridMm)||gridMm<100||gridMm>100000)return null;
 const offset=Math.round(gridMm/2);
 const axis=(v:number,min:number,max:number)=>{const first=Math.ceil((min-offset)/gridMm),last=Math.floor((max-offset)/gridMm);return first>last?null:offset+gridMm*Math.max(first,Math.min(last,Math.round((v-offset)/gridMm)))};
 const x=axis(point.x,bounds.x,bounds.x+bounds.width),y=axis(point.y,bounds.y,bounds.y+bounds.height);
 return x===null||y===null?null:{x,y};
}
export function pinGridCell(point:Point,gridMm:number):Bounds{
 const offset=Math.round(gridMm/2);return {x:point.x-offset,y:point.y-offset,width:gridMm,height:gridMm};
}
