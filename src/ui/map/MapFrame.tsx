import {useEffect,useRef,useState,type ReactNode,type PointerEvent,type KeyboardEvent,type CSSProperties} from "react";
import {IconButton,type GlyphName} from "../index";
import {ChromeDrawer,useChromeDrawerGroup} from "../ChromeDrawer";
import {useMasterDiagnostic} from "../../app/master-storage";
type Tab={id:string;label:string;icon:GlyphName;content:ReactNode;keepMounted?:boolean};
type Preference={width:number;open:boolean;tab:string};
const min=240,max=640;
const clamp=(value:number)=>Math.round(Math.max(min,Math.min(max,value)));
function read(key:string,first:string,defaultOpen:boolean):Preference{
 try{const x=JSON.parse(localStorage.getItem(key)??"null");if(x&&typeof x.width==="number"&&Number.isFinite(x.width)&&typeof x.open==="boolean"&&typeof x.tab==="string")return {width:clamp(x.width),open:x.open,tab:x.tab};}catch{/* display-only preference */}
 return {width:385,open:defaultOpen,tab:first};
}
/** The canvas and inspector are siblings. Inspector resizing never changes the
 * measured viewport or remounts its camera. Stored values are UI only. */
export function MapFrame({scope,title,drawerTitle,mapChoice,toolbar,mapFields,cameraToolbar,quickActions,tabs,children,status,locked=false,extraCameraControls,openRequest,openRequestTab}:{scope:"local"|"director";title:string;drawerTitle?:string;mapChoice?:{value:string;options:readonly {value:string;label:string}[];onChange:(value:string)=>void};toolbar:ReactNode;mapFields?:ReactNode;cameraToolbar?:ReactNode;quickActions?:ReactNode;extraCameraControls?:ReactNode;openRequest?:number;openRequestTab?:string;tabs:readonly Tab[];children:ReactNode;status?:ReactNode;locked?:boolean}){
 const key="session-companion:map-inspector:v1:"+scope;
 const diagnostic=useMasterDiagnostic(),group=useChromeDrawerGroup();
 const [prefs,setPrefs]=useState(()=>read(key,tabs[0]?.id??"",scope==="local"));
 const [immersive,setImmersive]=useState(false);
 useEffect(()=>{if(scope==="director"&&openRequest&&(!group||group.request("right")))setPrefs(p=>({...p,open:true,tab:openRequestTab??tabs[0]?.id??p.tab}));},[openRequest,openRequestTab,scope,group]);
 const drag=useRef<{id:number;x:number;width:number}|null>(null),panel=useRef<HTMLElement>(null),toggle=useRef<HTMLDivElement>(null),tooltip=useRef<HTMLDivElement>(null);
 const tab=tabs.some(t=>t.id===prefs.tab)?prefs.tab:tabs[0]?.id;
 useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(prefs));}catch{/* no claim of persistence when browser refuses */}},[key,prefs]);
 useEffect(()=>{if(!immersive)return;const escape=(e:globalThis.KeyboardEvent)=>{if(e.key==="Escape"&&!document.querySelector("dialog[open]"))setImmersive(false);};window.addEventListener("keydown",escape);return()=>window.removeEventListener("keydown",escape);},[immersive]);
 function start(e:PointerEvent<HTMLDivElement>){
  if(e.button!==0||drag.current)return;
  drag.current={id:e.pointerId,x:e.clientX,width:panel.current?.getBoundingClientRect().width??prefs.width};
  e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault();
 }
 function move(e:PointerEvent<HTMLDivElement>){const d=drag.current;if(d?.id!==e.pointerId)return;setPrefs(p=>({...p,width:clamp(d.width+d.x-e.clientX)}));}
 function end(e:PointerEvent<HTMLDivElement>){if(drag.current?.id===e.pointerId)drag.current=null;}
 function keyboard(e:KeyboardEvent<HTMLDivElement>){
  const delta=e.key==="ArrowLeft"?16:e.key==="ArrowRight"?-16:0;
  if(!delta&&e.key!=="Home"&&e.key!=="End")return;
  e.preventDefault();setPrefs(p=>({...p,width:e.key==="Home"?min:e.key==="End"?max:clamp(p.width+delta)}));
 }
 function explain(target:EventTarget|null){const button=target instanceof Element?target.closest("button.sc-icon-button"):null;if(tooltip.current)tooltip.current.textContent=button?.getAttribute("aria-label")??"";}
 function close(){setPrefs(p=>({...p,open:false}));toggle.current?.querySelector<HTMLButtonElement>("button:last-child")?.focus();}
 if(scope==="director")return <div className="sc-map-frame sc-meridian-map" data-immersive={immersive} data-sidebar={prefs.open} data-scope={scope} onFocusCapture={e=>explain(e.target)} onBlurCapture={e=>explain(e.relatedTarget)} onPointerOver={e=>explain(e.target)} onPointerLeave={()=>explain(null)}>
   <div className="sc-map-canvas">{children}</div>
   <div className="sc-meridian-camera" role="group" aria-label="Map controls toolbar">{cameraToolbar}</div><div className="sc-v18-map-hint" aria-hidden="true">Middle drag to pan · Scroll to zoom · Hold left to ping</div>
   <div className="sc-meridian-map-status"><div ref={tooltip} className="sc-map-tooltip" aria-hidden="true"/>{status&&<div className="sc-map-alerts">{status}</div>}</div>
   <div className="sc-meridian-right-drawer"><ChromeDrawer side="right" active={prefs.open?tab??null:null} tabs={tabs.map(t=>({id:t.id,label:t.label,icon:t.icon,disabled:locked&&tab!==t.id}))} onSelect={id=>setPrefs(p=>({...p,open:true,tab:id}))} onClose={()=>setPrefs(p=>({...p,open:false}))} title={tab===tabs[0]?.id?title:tabs.find(t=>t.id===tab)?.label??drawerTitle??title} width={prefs.width} onWidth={width=>setPrefs(p=>({...p,width}))} closeDisabled={locked}>
     <div className="sc-meridian-map-content">
       <div hidden={tab!==tabs[0]?.id} className="sc-director-map-general">
         <section className="sc-map-option-group sc-map-primary-options" aria-label="Map and view tools">
          <div className="sc-map-tool-pair">
           <div className="sc-map-tool-block" role="group" aria-label="Map selection"><h3>Map</h3><div className="sc-map-tool-buttons">{toolbar}</div></div>
           <div className="sc-map-tool-block" role="group" aria-label="Camera options"><h3>View</h3><div className="sc-map-tool-buttons">{extraCameraControls}<IconButton label={immersive?"Exit immersive map":"Enter immersive map"} icon="fit" aria-pressed={immersive} onClick={()=>setImmersive(v=>!v)}/></div></div>
          </div>
          {((mapChoice&&mapChoice.options.length>1)||mapFields||diagnostic)&&<div className="sc-map-selectors">
           {mapChoice&&mapChoice.options.length>1&&<label className="sc-field"><span className="sc-label">Map</span><select className="sc-a-select" aria-label="Map" value={mapChoice.value} disabled={locked} onChange={e=>mapChoice.onChange(e.currentTarget.value)}>{mapChoice.options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>}
           {mapFields}{diagnostic&&<span className="sc-map-diagnostic">Diagnostic</span>}
          </div>}
         </section>
         {tabs[0]?.content}
         {quickActions&&<section className="sc-map-option-group sc-v18-projection-footer" aria-label="Projection"><h3>Projection</h3>{quickActions}</section>}
       </div>
       {tabs.slice(1).map(t=>(t.id===tab||t.keepMounted)&&<div key={t.id} hidden={t.id!==tab} className="sc-map-inspector-tab">{t.content}</div>)}
     </div>
   </ChromeDrawer></div>
 </div>;
 return <div className="sc-map-frame" data-immersive={immersive} data-sidebar={prefs.open} data-scope={scope} onFocusCapture={e=>explain(e.target)} onBlurCapture={e=>explain(e.relatedTarget)} onPointerOver={e=>explain(e.target)} onPointerLeave={()=>explain(null)} style={{"--sc-map-inspector-width":prefs.width+"px"} as CSSProperties}>
  <div className="sc-map-canvas">{children}</div>
  <div className="sc-map-top">
   <div className="sc-map-toolbar" role="group" aria-label="Map controls toolbar">
    {mapChoice?<label className="sc-map-title" title={title}><select aria-label="Map" value={mapChoice.value} disabled={locked||mapChoice.options.length<2} onChange={e=>mapChoice.onChange(e.currentTarget.value)}>{mapChoice.options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>:<strong className="sc-map-title" title={title}>{title}</strong>}{diagnostic&&<span className="sc-map-diagnostic" title="Browser diagnostics — no disk save">Diagnostic</span>}
    <div className="sc-map-toolbar-scroll">{toolbar}</div>
    <div ref={toggle} className="sc-map-fixed-actions">
     <IconButton label={immersive?"Exit immersive map":"Enter immersive map"} icon="fit" aria-pressed={immersive} onClick={()=>setImmersive(v=>!v)}/>
     <IconButton label={prefs.open?"Collapse map inspector":"Open map inspector"} icon="layers" aria-expanded={prefs.open} disabled={prefs.open&&locked} onClick={()=>prefs.open?close():setPrefs(p=>({...p,open:true}))}/>
    </div>
   </div>
   <div ref={tooltip} className="sc-map-tooltip" aria-hidden="true"/>
   {status&&<div className="sc-map-alerts">{status}</div>}
  </div>
  <aside ref={panel} className="sc-b-inspector sc-map-inspector" aria-label="Map controls" hidden={!prefs.open} inert={!prefs.open}>
   <div className="sc-map-resize" role="separator" aria-label="Map inspector width" aria-orientation="vertical" aria-valuemin={min} aria-valuemax={max} aria-valuenow={prefs.width} tabIndex={0} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onKeyDown={keyboard}/>
   <div className="sc-map-inspector-head"><nav aria-label="Map inspector sections">{tabs.map(t=><IconButton key={t.id} label={t.label} icon={t.icon} aria-current={tab===t.id?"page":undefined} aria-pressed={tab===t.id} disabled={locked&&tab!==t.id} onClick={()=>setPrefs(p=>({...p,tab:t.id}))}/>)}</nav><IconButton label="Close map inspector" icon="close" disabled={locked} onClick={close}/></div>
   <div className="sc-map-inspector-scroll">{tabs.map(t=>(t.id===tab||t.keepMounted)&&<div key={t.id} hidden={t.id!==tab} className="sc-map-inspector-tab">{t.content}</div>)}</div>
  </aside>
 </div>;
}
