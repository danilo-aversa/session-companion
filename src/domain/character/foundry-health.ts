import {recordedHpMaximum} from "./foundry-baselines.ts";
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const read=(v:unknown,...keys:string[])=>keys.reduce<unknown>((a,k)=>obj(a)[k],v);
const number=(v:unknown,min:number,max:number)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=min&&v<=max?v:null;
/** Foundry stores a nullable base maximum and a signed temporary maximum
 * adjustment. Do not compare current HP to the unadjusted maximum. */
export function foundryHealth(raw:unknown){
 const root=obj(raw),system=obj(root.system),attributes=obj(system.attributes),hp=obj(attributes.hp);
 const temp=hp.tempmax==null?0:number(hp.tempmax,-1000000,1000000);
 const explicit=number(hp.max,0,1000000);
 const base=explicit??(hp.max==null?recordedHpMaximum({...root,system:{...system,attributes:{...attributes,hp:{...hp,tempmax:0}}}}):null);
 const effective=base===null||temp===null||base+temp>1000000?null:Math.max(0,base+temp);
 const current=number(hp.value,0,1000000);
 // A saved value outside the supported baseline needs review, not silent clamping.
 return {base,effective:current!==null&&effective!==null&&current>effective?null:effective,temp};
}
