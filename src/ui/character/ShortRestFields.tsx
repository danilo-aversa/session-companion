import type {CharacterSession} from "../../domain/character/contracts";
import type {PlayState} from "../../domain/character/play-contracts";
import {validateShortRestSelection,type ShortRestSelection} from "../../domain/character/short-rest";
import {Field,TextInput} from "../";
export interface ShortRestDraft{healing:string;dice:Record<string,string>}
export const emptyShortRestDraft=():ShortRestDraft=>({healing:"",dice:{}});
export function shortRestSelection(draft:ShortRestDraft):ShortRestSelection{
 const count=(v:string)=>v.trim()===""?0:/^\d+$/.test(v)?Number(v):NaN;
 const hitDice=Object.entries(draft.dice).map(([id,v])=>({id,amount:count(v)})).filter(d=>d.amount!==0);
 return validateShortRestSelection({healing:count(draft.healing),hitDice});
}
export function ShortRestFields({hp,play,draft,onChange,disabled}:{hp:CharacterSession["hp"];play:PlayState|undefined;draft:ShortRestDraft;onChange:(draft:ShortRestDraft)=>void;disabled:boolean}){
 const available=hp.current!==null&&hp.current>0&&hp.max!==null;
 return <div className="sc-c-stack">
  <p className="sc-meta">Optional: record the Hit Dice actually spent and the total healing resolved at the table. The application does not roll dice or calculate the healing result.</p>
  {!available?<p className="sc-meta">Known positive HP and maximum are required for these choices.</p>:<>
   {play?.hitDice.map(d=><Field key={d.id} label={d.name+" d"+d.die+" · "+d.current+" remaining"}><TextInput inputMode="numeric" placeholder="0 spent" maxLength={2} disabled={disabled||d.current===0} value={draft.dice[d.id]??""} onChange={e=>onChange({...draft,dice:{...draft.dice,[d.id]:e.currentTarget.value}})}/></Field>)}
   <Field label="Resolved healing"><TextInput inputMode="numeric" placeholder="0 HP" maxLength={7} disabled={disabled} value={draft.healing} onChange={e=>onChange({...draft,healing:e.currentTarget.value})}/></Field>
  </>}
 </div>;
}
