import { useState } from "react";
import { Field, IconButton } from "../primitives";
import { ChoiceField } from "../reader-primitives";
import type { Layer } from "../../domain/map/contracts";
import type { MapTheme } from "./MapRenderer";

export const MAP_LAYERS:readonly {id:Layer;label:string}[]=[
  {id:"architecture",label:"Architecture"},{id:"openings",label:"Openings"},{id:"infrastructure",label:"Infrastructure"},{id:"furnishing",label:"Furnishing"}
];
export function MapLayerControls({visible,onToggle}:{visible:ReadonlySet<Layer>;onToggle:(layer:Layer)=>void}){
  return <div className="sc-b-layer-list" role="group" aria-label="Map layers">
    {MAP_LAYERS.map(layer=><div key={layer.id}><span>{layer.label}</span><IconButton label={layer.label} icon={visible.has(layer.id)?"eye":"eye-off"} aria-pressed={visible.has(layer.id)} onClick={()=>onToggle(layer.id)}/></div>)}
  </div>;
}
export function MapSessionPicker({session,onOpen,disabled}:{session:string;onOpen:(id:string)=>void;disabled:boolean}){
  const [value,setValue]=useState(session);
  const valid=value.length>0&&value.length<=128&&Array.from(value).every(c=>/^[A-Za-z0-9_-]$/.test(c));
  return <div className="sc-b-session">
    <Field label="Session ID"><input className="sc-a-select" value={value} maxLength={128} onChange={event=>setValue(event.currentTarget.value)}
      disabled={disabled} autoComplete="off" spellCheck={false}/></Field>
    <IconButton label="Open session" icon="next" disabled={disabled||!valid||value===session} onClick={()=>onOpen(value)}/>
  </div>;
}
export function MapTools({grid,onGrid,theme,onTheme,onZoom,onFit,onFitRevealed,labels,onLabels}:{grid:boolean;onGrid:()=>void;theme:MapTheme;onTheme:(value:MapTheme)=>void;onZoom:(factor:number)=>void;onFit:()=>void;onFitRevealed?:()=>void;labels?:boolean;onLabels?:()=>void}){
  return <div className="sc-b-toolbar" role="group" aria-label="Map view controls">
    <div className="sc-b-toolgroup">
      <IconButton label="Zoom in" icon="zoom-in" onClick={()=>onZoom(1.25)}/>
      <IconButton label="Zoom out" icon="zoom-out" onClick={()=>onZoom(.8)}/>
      <IconButton label="Fit floor" icon="fit" onClick={onFit}/>
      {onFitRevealed&&<IconButton label="Fit revealed regions" icon="eye" onClick={onFitRevealed}/>}
      {onLabels&&<IconButton label="Toggle region labels" icon="notes" aria-pressed={!!labels} onClick={onLabels}/>}
      <IconButton label="Toggle grid" icon="grid" aria-pressed={grid} onClick={onGrid}/>
    </div>
    <ChoiceField label="Map theme" value={theme} onChange={value=>onTheme(value==="blueprint"?"blueprint":"obsidian")} options={[{value:"blueprint",label:"Blueprint"},{value:"obsidian",label:"Obsidian"}]}/>
  </div>;
}
