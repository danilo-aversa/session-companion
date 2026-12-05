// Opt-in local test telemetry. Fixed names/numbers only; no payload, network,
// IDs or persistent traces. The QA click-to-render threshold remains unchanged.
import type {LocalToolTiming} from "../data/session-tools";
export function uiPhaseEnabled(){return import.meta.env.VITE_SC_UI_PHASES==="1"||typeof location!=="undefined"&&new URLSearchParams(location.search).get("ui-phases")==="1";}
export const uiPhaseStart=()=>uiPhaseEnabled()?performance.now():null;
export function uiPhaseEnd(name:"character-store"|"tools-store",start:number|null){if(start!==null)performance.measure("sc-ui:"+name,{start,end:performance.now()});}
export function recordToolPhases(timing:LocalToolTiming){const end=performance.now();for(const [name,duration] of Object.entries(timing))if(Number.isFinite(duration)&&duration>=0)performance.measure("sc-ui:tools-"+name,{start:Math.max(0,end-duration),end});}
