import {useEffect,useImperativeHandle,useRef,useState,type PointerEvent,type Ref} from "react";
import type {Bounds,CompiledShape,Point} from "../../domain/map/contracts";
import {IconButton,Status,type GlyphName} from "../index";
import {MARK_COLORS,MAX_MARKS,MAX_POINTS,MARK_SIZE_MIN,MARK_SIZE_MAX,defaultMarkSize,markSize,clampMarkSize,markUnitMm,markWorldSize,markSizeLabel,snapPinToGrid,pinGridCell,validateMarks,disclosedMarks,equalMarks,type MapMark,type MarkKind} from "./annotations";
import type {PixelSize,ViewRect} from "./camera";
type Mode="pan"|"select"|"erase"|MarkKind;
const modes:readonly {id:Mode;icon:GlyphName;label:string}[]=[{id:"pan",icon:"pan",label:"Pan map"},{id:"select",icon:"cursor",label:"Select and move annotation"},{id:"pen",icon:"pen",label:"Draw freehand"},{id:"text",icon:"type",label:"Add text"},{id:"symbol",icon:"shapes",label:"Add symbol"},{id:"pin",icon:"pin",label:"Place party pin"},{id:"erase",icon:"eraser",label:"Erase annotation"}];
const symbols=["!","?","×","★","→","◆"];
const wpp=(view:ViewRect,size:PixelSize)=>view.width/Math.max(1,Math.min(size.width,size.height*view.width/view.height));
function MarkArt({mark,gridMm,selected=false}:{mark:MapMark;gridMm:number;selected?:boolean}){
 const p=mark.points[0]!,scale=markUnitMm(gridMm),px=markSize(mark),r=markWorldSize(mark,gridMm)/2,ink=mark.color;
 if(mark.kind==="pen")return mark.points.length===1?<circle cx={p.x} cy={p.y} r={Math.max(1,mark.width*scale/2)} fill={ink}/>:<polyline points={mark.points.map(p=>p.x+","+p.y).join(" ")} fill="none" stroke={ink} strokeWidth={(mark.width+(selected?2:0))*scale} strokeLinecap="round" strokeLinejoin="round"/>;
 if(mark.kind==="pin")return <g><circle cx={p.x} cy={p.y} r={r} fill={ink} stroke={selected?"#fff":"#101326"} strokeWidth={(selected?3:2)*scale}/><text x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central" fontSize={px*.43*scale} fontWeight="750" fill="#14192e" pointerEvents="none">{mark.text.slice(0,2).toUpperCase()||"•"}</text><text x={p.x} y={p.y+r+px*.43*scale} fontSize={px*.42*scale} textAnchor="middle" fill={ink} stroke="#101326" strokeWidth={2*scale} paintOrder="stroke" pointerEvents="none">{mark.text}</text></g>;
 return <text x={p.x} y={p.y} dominantBaseline="central" textAnchor="middle" fontSize={px*scale} fontWeight="650" fill={ink} stroke={selected?"#fff":"#101326"} strokeWidth={selected?2.5*scale:2*scale} paintOrder="stroke">{mark.text}</text>;
}
export function ProjectionMarks({marks,view,gridMm}:{marks:readonly MapMark[];view:ViewRect;gridMm:number}){return <svg className="sc-map-annotations sc-map-annotations-public" aria-hidden="true" viewBox={view.x+" "+view.y+" "+view.width+" "+view.height} preserveAspectRatio="xMidYMid meet">{marks.map(mark=><g key={mark.id}><MarkArt mark={mark} gridMm={gridMm}/></g>)}</svg>}
type Gesture={id:number;start:Point;original:MapMark;current:MapMark;snap?:boolean;resize?:{clientY:number;size:number;unitsPerPixel:number}};
export interface AnnotationEditorHandle {applyShared:(before:MapMark[],after:MapMark[],allowed:readonly CompiledShape[])=>boolean}
const snapPreferenceKey="session-companion:pin-grid-snap:v1";
function readSnap(){try{return localStorage.getItem(snapPreferenceKey)==="true"}catch{return false}}
export function MapAnnotations({storageKey,floorId,bounds,view,size,party,onMarks,disabled=false,editorRef,remote,gridMm}:{gridMm:number;storageKey:string;floorId:string;bounds:Bounds;view:ViewRect;size:PixelSize;party:readonly {id:string;name:string}[];onMarks?:(state:{floorId:string;marks:MapMark[]})=>void;disabled?:boolean;editorRef?:Ref<AnnotationEditorHandle>;remote?:{marks:MapMark[];submit:(before:MapMark[],after:MapMark[])=>Promise<boolean>}}){
 const [initial]=useState(()=>{try{return {marks:remote?[]:validateMarks(JSON.parse(localStorage.getItem(storageKey)??"[]"),bounds),error:false}}catch{return {marks:[] as MapMark[],error:true}}});
 const [localMarks,setMarks]=useState(initial.marks),[error,setError]=useState(initial.error?"Stored annotations could not be opened.":""),[mode,setMode]=useState<Mode>("pan"),[color,setColor]=useState<string>(MARK_COLORS[0]),[width,setWidth]=useState(3),[sizes,setSizes]=useState({pin:defaultMarkSize("pin"),text:defaultMarkSize("text"),symbol:defaultMarkSize("symbol")}),[text,setText]=useState(""),[symbol,setSymbol]=useState(symbols[0]!),[pin,setPin]=useState("group"),[pinLabel,setPinLabel]=useState(""),[shared,setShared]=useState(false),[selected,setSelected]=useState(""),[preview,setPreview]=useState<MapMark|null>(null),[history,setHistory]=useState<{undo:MapMark[][];redo:MapMark[][]}>({undo:[],redo:[]});
 const marks=remote?.marks??localMarks;
 const [snap,setSnap]=useState(readSnap),[snapHint,setSnapHint]=useState<Point|null>(null);
 useEffect(()=>{const sync=(e:StorageEvent)=>{if(e.key===snapPreferenceKey||e.key===null)setSnap(readSnap())};window.addEventListener("storage",sync);return()=>window.removeEventListener("storage",sync)},[]);
 function toggleSnap(){const value=!snap;setSnap(value);setSnapHint(null);try{localStorage.setItem(snapPreferenceKey,String(value))}catch{/* display preference */}}
 function snapAt(at:Point){return snapPinToGrid(at,bounds,gridMm)}
 const [pending,setPending]=useState(false),pendingRef=useRef(false),historyHead=useRef<MapMark[]|null>(null);
 const validHistory=!remote||historyHead.current!==null&&equalMarks(historyHead.current,marks);
 const svg=useRef<SVGSVGElement>(null),gesture=useRef<Gesture|null>(null),latest=useRef(marks);latest.current=marks;
 const locked=disabled||initial.error||pending;
 useEffect(()=>{if(!remote)onMarks?.({floorId,marks})},[floorId,marks,onMarks,remote]);
 const chosen=marks.find(m=>m.id===selected);
 const sizeKind=mode==="select"&&chosen&&chosen.kind!=="pen"?chosen.kind:mode==="pin"||mode==="text"||mode==="symbol"?mode:null;
 const sizeValue=sizeKind?(mode==="select"&&chosen?markSize(chosen):sizes[sizeKind]):0;
 function changeSize(value:number){if(!sizeKind||locked)return;const next=clampMarkSize(value);if(next===sizeValue)return;if(mode==="select"&&chosen)commit(marks.map(m=>m.id===chosen.id?{...m,size:next}:m));else setSizes(old=>({...old,[sizeKind]:next}));}
 function persist(next:MapMark[]){try{const valid=validateMarks(next,bounds);localStorage.setItem(storageKey,JSON.stringify(valid));latest.current=valid;setMarks(valid);setError("");return true}catch{setError("Annotation not saved. Check browser storage or map bounds.");return false}}
 function sendRemote(next:MapMark[],done:()=>void){if(!remote||pendingRef.current)return;const before=latest.current;pendingRef.current=true;setPending(true);setError("");void remote.submit(before,next).then(ok=>{if(ok){historyHead.current=next;done()}else setError("Annotation not accepted. The map or shared annotations changed, or the mark is outside a revealed region.");},()=>setError("Projection connection lost. Try again.")).finally(()=>{pendingRef.current=false;setPending(false)})}
 function commit(next:MapMark[]){const old=latest.current;if(remote){const keep=validHistory;sendRemote(next,()=>setHistory(h=>({undo:[...(keep?h.undo.slice(-19):[]),old],redo:[]})));return false}if(persist(next)){setHistory(h=>({undo:[...h.undo.slice(-19),old],redo:[]}));return true}return false}
 function undo(){const next=history.undo.at(-1),old=latest.current;if(!next||!validHistory)return;const done=()=>setHistory(h=>({undo:h.undo.slice(0,-1),redo:[...h.redo.slice(-19),old]}));if(remote)sendRemote(next,done);else if(persist(next))done()}
 function redo(){const next=history.redo.at(-1),old=latest.current;if(!next||!validHistory)return;const done=()=>setHistory(h=>({undo:[...h.undo.slice(-19),old],redo:h.redo.slice(0,-1)}));if(remote)sendRemote(next,done);else if(persist(next))done()}
 // The Director is the sole writer. Compare the entire shared subset before
 // applying an edit, keep all private/undisclosed marks, and validate every
 // point against the current revealed geometry before persisting.
 useImperativeHandle(editorRef,()=>({applyShared(before,after,allowed){
  if(remote||locked||gesture.current)return false;
  try{const old=latest.current,visible=disclosedMarks(old,allowed),next=validateMarks(after,bounds,true);
   if(!equalMarks(visible,validateMarks(before,bounds,true))||disclosedMarks(next,allowed).length!==next.length)return false;
   const ids=new Set(visible.map(m=>m.id)),retained=old.filter(m=>!ids.has(m.id)),retainedIds=new Set(retained.map(m=>m.id));
   if(next.some(m=>retainedIds.has(m.id)))return false;
   // Preserve the published subset order; private marks are never sent back.
   return commit([...retained,...next]);
  }catch{return false}
 }}));
 function point(e:PointerEvent<SVGSVGElement>):Point|null{const mat=svg.current?.getScreenCTM();if(!mat)return null;const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(mat.inverse());return {x:Math.round(Math.max(bounds.x,Math.min(bounds.x+bounds.width,p.x))),y:Math.round(Math.max(bounds.y,Math.min(bounds.y+bounds.height,p.y)))}}
 function down(e:PointerEvent<SVGSVGElement>){if(locked||mode==="pan"||e.button!==0||gesture.current)return;const at=point(e);if(!at)return;
  const target=e.target instanceof Element?e.target.closest("[data-mark-id]"):null,existing=marks.find(m=>m.id===target?.getAttribute("data-mark-id"));
  if(mode==="select"||mode==="erase"){if(!existing)return;e.stopPropagation();e.preventDefault();if(mode==="erase"){commit(marks.filter(m=>m.id!==existing.id));setSelected("");return}setSelected(existing.id);const resize=existing.kind!=="pen"&&e.target instanceof Element&&!!e.target.closest("[data-resize-handle]");gesture.current={id:e.pointerId,start:at,original:existing,current:existing,snap:!resize&&existing.kind==="pin"&&snap,...(resize?{resize:{clientY:e.clientY,size:markSize(existing),unitsPerPixel:wpp(view,size)/markUnitMm(gridMm)}}:{})};e.currentTarget.setPointerCapture(e.pointerId);return}
  e.stopPropagation();e.preventDefault();if(marks.length>=MAX_MARKS){setError("Annotation limit reached.");return}
  const label=mode==="text"?text.trim():mode==="symbol"?symbol:mode==="pin"?remote?pinLabel.trim()||"Party":pin==="group"?"Party":party.find(p=>p.id===pin)?.name.slice(0,100)??"Player":"";
  if(mode==="text"&&!label){setError("Enter annotation text first.");return}
  const placement=mode==="pin"&&snap?snapAt(at):at;if(!placement){setError("No grid cell centre within this map. Disable snap to place freely.");return}
  const mark:MapMark={id:crypto.randomUUID(),kind:mode,color,width,points:[placement],text:label,shared:!!remote||shared,...(mode!=="pen"?{size:sizes[mode]}:{})};
  setSelected(mark.id);if(mode!=="pen"){commit([...marks,mark]);return}
  gesture.current={id:e.pointerId,start:at,original:mark,current:mark};setPreview(mark);e.currentTarget.setPointerCapture(e.pointerId);
 }
 function move(e:PointerEvent<SVGSVGElement>){const g=gesture.current;if(!g){if(mode==="pin"&&snap&&!locked){const at=point(e),next=at?snapAt(at):null;setSnapHint(old=>old?.x===next?.x&&old?.y===next?.y?old:next)}return}if(g.id!==e.pointerId)return;const at=point(e);if(!at)return;e.stopPropagation();
  if(g.resize){const next=clampMarkSize(g.resize.size+(g.resize.clientY-e.clientY)*2*g.resize.unitsPerPixel);g.current=next===g.resize.size?g.original:{...g.original,size:next};}
  else if(mode==="pen"){const prev=g.current.points.at(-1)!;if(g.current.points.length>=MAX_POINTS||Math.hypot(at.x-prev.x,at.y-prev.y)<wpp(view,size)*2)return;g.current={...g.current,points:[...g.current.points,at]}}
  else if(g.snap){if(g.current===g.original&&Math.hypot(at.x-g.start.x,at.y-g.start.y)<wpp(view,size)*2)return;const start=g.original.points[0]!,next=snapAt({x:start.x+at.x-g.start.x,y:start.y+at.y-g.start.y});if(!next)return;g.current=next.x===start.x&&next.y===start.y?g.original:{...g.original,points:[next]};}
  else{const pts=g.original.points,dx=Math.max(bounds.x-Math.min(...pts.map(p=>p.x)),Math.min(bounds.x+bounds.width-Math.max(...pts.map(p=>p.x)),at.x-g.start.x)),dy=Math.max(bounds.y-Math.min(...pts.map(p=>p.y)),Math.min(bounds.y+bounds.height-Math.max(...pts.map(p=>p.y)),at.y-g.start.y));g.current={...g.original,points:pts.map(p=>({x:p.x+dx,y:p.y+dy}))}}
  setPreview(g.current);
 }
 function end(e:PointerEvent<SVGSVGElement>,cancel=false){const g=gesture.current;if(!g||g.id!==e.pointerId)return;e.stopPropagation();gesture.current=null;setPreview(null);if(cancel)return;const old=latest.current;if(mode==="pen")commit([...old,g.current]);else if(g.current!==g.original)commit(old.map(m=>m.id===g.original.id?g.current:m))}
 const drawing=mode!=="pan"&&mode!=="select"&&mode!=="erase",interactive=mode!=="pan"&&!locked;
 const shown=preview?[...marks.filter(m=>m.id!==preview.id),preview]:marks;
 const snapTarget=interactive&&snap?(preview?.kind==="pin"&&gesture.current?.snap?preview.points[0]:mode==="pin"?snapHint:null):null;
 const snapCell=snapTarget?pinGridCell(snapTarget,gridMm):null;
 return <>
 <svg ref={svg} className="sc-map-annotations" data-mode={locked?"pan":mode} aria-label="Map annotations" viewBox={view.x+" "+view.y+" "+view.width+" "+view.height} preserveAspectRatio="xMidYMid meet" style={{pointerEvents:drawing&&interactive?"auto":"none"}} onPointerDown={down} onPointerMove={move} onPointerLeave={()=>setSnapHint(null)} onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)} onClick={e=>e.stopPropagation()} onContextMenu={e=>{if(interactive){e.preventDefault();e.stopPropagation()}}}>
 {drawing&&interactive&&<rect x={view.x} y={view.y} width={view.width} height={view.height} fill="transparent" pointerEvents="all"/>}
 {snapCell&&snapTarget&&<g className="sc-map-snap-guide" pointerEvents="none"><rect x={snapCell.x} y={snapCell.y} width={snapCell.width} height={snapCell.height} fill="#68d7ff" fillOpacity=".15" stroke="#a8e1ff" strokeOpacity=".9" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/><circle cx={snapTarget.x} cy={snapTarget.y} r={3*wpp(view,size)} fill="#a8e1ff"/></g>}
 {shown.map(m=><g key={m.id} data-mark-id={m.id} style={{pointerEvents:interactive&&!drawing?"visiblePainted":"none",cursor:mode==="erase"?"crosshair":mode==="select"?"move":undefined}}><MarkArt mark={m} gridMm={gridMm} selected={selected===m.id&&mode==="select"}/>{interactive&&mode==="select"&&selected===m.id&&m.kind!=="pen"&&<g data-resize-handle="true" className="sc-map-resize-handle" style={{pointerEvents:"all",cursor:"nesw-resize"}} transform={`translate(${m.points[0]!.x+Math.max(14*wpp(view,size),markWorldSize(m,gridMm)/2+7*wpp(view,size))} ${m.points[0]!.y-Math.max(14*wpp(view,size),markWorldSize(m,gridMm)/2+7*wpp(view,size))})`}><circle r={9*wpp(view,size)} fill="transparent"/><rect x={-4*wpp(view,size)} y={-4*wpp(view,size)} width={8*wpp(view,size)} height={8*wpp(view,size)} rx={1.5*wpp(view,size)} fill="#e5e9f2" stroke="#171b30" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/></g>}</g>)}
 </svg>
 <div className="sc-map-drawing-tools" aria-label="Drawing tools" onPointerDown={e=>e.stopPropagation()} onPointerMove={e=>e.stopPropagation()} onPointerUp={e=>e.stopPropagation()} onClick={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
 <div className="sc-map-drawing-row sc-map-drawing-primary" role="group" aria-label="Map tools"><div className="sc-map-tool-group">{modes.map(m=><IconButton key={m.id} label={m.label} icon={m.icon} aria-pressed={mode===m.id} disabled={locked&&m.id!=="pan"} onClick={()=>{gesture.current=null;setPreview(null);setSnapHint(null);setMode(m.id)}}/>)}</div><div className="sc-map-tool-group sc-map-tool-utilities"><IconButton label="Snap pins to grid" icon="magnet" aria-pressed={snap} disabled={locked} onClick={toggleSnap}/><IconButton label="Undo annotation" icon="undo" disabled={locked||!validHistory||!history.undo.length} onClick={undo}/><IconButton label="Redo annotation" icon="redo" disabled={locked||!validHistory||!history.redo.length} onClick={redo}/></div></div>
 {mode!=="pan"&&mode!=="erase"&&(mode!=="select"||chosen)&&<div className="sc-map-drawing-row sc-map-drawing-options" role="group" aria-label="Tool options">
 <div className="sc-map-color-palette" role="group" aria-label="Annotation color">{MARK_COLORS.map(c=><button type="button" className="sc-map-ink" key={c} title={c} aria-label={"Ink "+c} aria-pressed={(mode==="select"&&chosen?chosen.color:color)===c} style={{background:c}} disabled={locked} onClick={()=>{setColor(c);if(chosen&&mode==="select")commit(marks.map(m=>m.id===chosen.id?{...m,color:c}:m))}}/>)}</div>
 {sizeKind&&<div className="sc-map-size-control" role="group" aria-label="Annotation size" title="Size relative to one map grid cell; scales with zoom"><span>{sizeKind==="text"?"Font size":sizeKind==="pin"?"Pin size":"Symbol size"}</span><IconButton label="Decrease annotation size" icon="minus" disabled={locked||sizeValue<=MARK_SIZE_MIN} onClick={()=>changeSize(sizeValue-4)}/><select aria-label={sizeKind==="text"?"Font size":sizeKind==="pin"?"Pin size":"Symbol size"} disabled={locked} value={sizeValue} onChange={e=>changeSize(Number(e.currentTarget.value))}>{[...new Set([12,16,20,24,28,32,36,40,48,56,64,72,80,96,sizeValue])].sort((a,b)=>a-b).map(n=><option key={n} value={n}>{markSizeLabel(n)}</option>)}</select><IconButton label="Increase annotation size" icon="plus" disabled={locked||sizeValue>=MARK_SIZE_MAX} onClick={()=>changeSize(sizeValue+4)}/></div>}
 {mode==="pen"&&<select aria-label="Stroke width" title="Width relative to one map grid cell" value={width} onChange={e=>setWidth(Number(e.currentTarget.value))}>{[1,2,3,5,8].map(n=><option key={n} value={n}>{markSizeLabel(n)}</option>)}</select>}
 {mode==="text"&&<input aria-label="Annotation text" maxLength={100} placeholder="Text" value={text} onChange={e=>setText(e.currentTarget.value)}/>}
 {mode==="symbol"&&<select aria-label="Annotation symbol" value={symbol} onChange={e=>setSymbol(e.currentTarget.value)}>{symbols.map(s=><option key={s}>{s}</option>)}</select>}
 {snap&&(mode==="pin"||mode==="select"&&chosen?.kind==="pin")&&<span className="sc-map-snap-label" title="Fixed cell size in world coordinates">Snap · {gridMm>=1000?gridMm/1000+" m":gridMm/10+" cm"}</span>}
 {mode==="pin"&&remote&&<input aria-label="Pin name" placeholder="Party or player" maxLength={100} value={pinLabel} onChange={e=>setPinLabel(e.currentTarget.value)}/>} {mode==="pin"&&!remote&&<select aria-label="Party pin" value={pin} onChange={e=>setPin(e.currentTarget.value)}><option value="group">Group pin</option>{party.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>}
 {(mode==="select"&&chosen||mode!=="select"&&!remote)&&<div className="sc-map-tool-group sc-map-tool-actions">{mode==="select"&&chosen?<>{!remote&&<IconButton label={chosen.shared?"Make annotation private":"Share annotation"} icon={chosen.shared?"eye":"eye-off"} aria-pressed={chosen.shared} disabled={locked} onClick={()=>commit(marks.map(m=>m.id===chosen.id?{...m,shared:!m.shared}:m))}/>}<IconButton label="Delete selected annotation" icon="trash" disabled={locked} onClick={()=>{commit(marks.filter(m=>m.id!==chosen.id));setSelected("")}}/></>:mode!=="select"&&!remote?<IconButton label={shared?"New annotations shared":"New annotations private"} icon={shared?"eye":"eye-off"} aria-pressed={shared} disabled={locked} onClick={()=>setShared(v=>!v)}/>:null}</div>}
 </div>}
 {pending&&<span className="sc-map-edit-pending" role="status">Synchronizing…</span>}{error&&<Status tone="error">{error}</Status>}
 </div></>;
}
