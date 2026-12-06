import {ChoiceField} from "../";
import {DND_CONDITIONS,standardConditionName} from "../../domain/character/gameplay-state";
export function ConditionPicker({name,onChange,disabled}:{name:string;onChange:(name:string)=>void;disabled:boolean}){
 const canonical=standardConditionName(name),known=DND_CONDITIONS.some(c=>c===canonical);
 return <ChoiceField label="Common condition" value={known?canonical:""} options={[{value:"",label:"Custom / select"},...DND_CONDITIONS.map(value=>({value,label:value}))]} disabled={disabled} onChange={onChange}/>;
}
