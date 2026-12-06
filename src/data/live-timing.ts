/** Opt-in local timings, with no identity, payload, URLs, or external logging.
 * Enable in this tab with sessionStorage.setItem("sc-live-timing","1").
 * Only fixed stage names and bounded PerformanceEntry durations are retained.
 * Unsupported legacy Performance APIs are deliberately non-fatal. */
export type LiveTimingStage="guest.preflight"|"guest.pending"|"guest.roundtrip"|"guest.confirm"|"guest.reconnect"|"host.resume"|"host.queue"|"host.read"|"host.canonical"|"host.disk"|"host.view"|"relay.push"|"relay.poll";
export function timingStart():number|null{try{return typeof performance!=="undefined"&&typeof sessionStorage!=="undefined"&&sessionStorage.getItem("sc-live-timing")==="1"?performance.now():null}catch{return null}}
export function timingEnd(stage:LiveTimingStage,start:number|null):void{
 if(start===null)return;
 try{const name="sc-live:"+stage,end=performance.now();if(performance.getEntriesByName(name,"measure").length>=32)performance.clearMeasures(name);performance.measure(name,{start,end});}catch{/* diagnostics never own game state */}
}
