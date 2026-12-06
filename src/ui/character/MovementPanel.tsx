import {MOVEMENT_MODES,type MovementSummary} from "../../domain/character/movement-profile";
import {SheetPanel,StatValue} from "./SheetPrimitives";
import {Button} from "../primitives";
export const MOVEMENT_LABELS={walk:"Walk",fly:"Fly",swim:"Swim",climb:"Climb",burrow:"Burrow"} as const;
export function MovementPanel({movement,disabled=false,onReview,walkingOverride,compact=false}:{movement:MovementSummary;disabled?:boolean;onReview?:()=>void;walkingOverride?:number|null;compact?:boolean}){
 const value=(n:number|null)=>n===null?null:String(n)+(movement.unit?" "+movement.unit:"");
 const explicitOverride=walkingOverride!=null&&(movement.unit!=="ft"||movement.speeds.walk===null||walkingOverride!==Math.round(movement.speeds.walk));
 const modes=compact?MOVEMENT_MODES.filter(k=>k==="walk"||movement.speeds[k]!==null&&movement.speeds[k]!==0):MOVEMENT_MODES;
 return <SheetPanel title="Movement" action={onReview?<Button icon="edit" disabled={disabled} onClick={onReview}>Review</Button>:undefined}>
  <div className="sc-c-stat-grid">{modes.map(k=><StatValue key={k} label={MOVEMENT_LABELS[k]} value={k==="walk"&&explicitOverride?walkingOverride+" ft":value(movement.speeds[k])} {...(!compact&&movement.baseline[k]!==null?{detail:"Baseline: "+value(movement.baseline[k])+(movement.unit?"":" (unit unknown)")}: {})}/>)}</div>
  {(compact?movement.hover===true:movement.hover!==null)&&<div className="sc-c-row"><span>Hover</span><strong>{movement.hover?"Yes":"No"}</strong></div>}
  {!compact&&movement.unit===null&&<p className="sc-meta">Source movement unit was not stored. The numeric baseline is retained; choose a reviewed unit before calculating speed.</p>}
  {!compact&&movement.unresolved&&movement.unit!==null&&<p className="sc-meta">Some movement inputs or conditional modifiers remain unresolved. Values are supported baselines, not a full Foundry simulation.</p>}
 </SheetPanel>;
}
