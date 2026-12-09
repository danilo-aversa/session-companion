import {useEffect,useState} from "react";
import {Button} from "../index";
export function BasinDepthControl({label,depth,max,disabled,onApply}:{label:string;depth:number;max:number;disabled:boolean;onApply:(depth:number)=>void}){
 const [draft,setDraft]=useState(String(depth));useEffect(()=>setDraft(String(depth)),[depth]);
 const value=Number(draft),valid=draft.trim()!==""&&Number.isSafeInteger(value)&&value>=0&&value<=max;
 return <section className="sc-map-option-group" aria-label={label+" liquid level"}><label className="sc-map-setting"><span>{label} · {(depth/1000).toFixed(2)} m</span><input aria-label={label+" depth (mm)"} type="number" min={0} max={max} step={1} value={draft} disabled={disabled} onChange={event=>setDraft(event.currentTarget.value)}/></label><Button icon="check" disabled={disabled||!valid||value===depth} onClick={()=>onApply(value)}>Apply depth</Button></section>;
}
