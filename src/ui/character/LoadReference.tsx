import {useEffect,useRef,useState} from "react";
import type {PublicDetailActivity,PublicDetailField} from "../../domain/character/detail-contracts";
import {validateDetailPage,type DetailRequest,type DetailPage} from "../../domain/character/detail-read";
import {Button} from "../primitives";
export type LoadDetail=(request:DetailRequest)=>Promise<DetailPage>;
export type ReferenceTarget={target:"entry"|"section";id:string}|{target:"activity";id:string;entryId:string};
export type FullReference={description:string;fields:PublicDetailField[];activities:Pick<PublicDetailActivity,"id"|"name"|"kind">[]};
/** Fetch only an opened reference; pages retain identity and cursor bounds. */
export async function readAll(target:ReferenceTarget,part:"description"|"fields"|"activities",load:LoadDetail,active:()=>boolean=()=>true){
 let offset=0,pages=0;const description:string[]=[],fields:PublicDetailField[]=[],activities:Pick<PublicDetailActivity,"id"|"name"|"kind">[]=[];
 for(;;){
  if(!active())throw Error("Reference closed");
  if(++pages>32)throw Error("Detail page limit");
  if(target.target==="activity"&&part==="activities")throw Error("Activity has no child activities");
  const request:DetailRequest=target.target==="activity"?{...target,part:part as "description"|"fields",offset}:{...target,part,offset};
  const page=validateDetailPage(await load(request),request);if(!active())throw Error("Reference closed");
  if(page.description!==undefined)description.push(page.description);if(page.fields)fields.push(...page.fields);if(page.activities)activities.push(...page.activities);
  if(description.reduce((n,s)=>n+s.length,0)>65536||fields.length>64||activities.length>64)throw Error("Detail aggregate limit");
  if(page.nextOffset===null)break;if(page.nextOffset<=offset)throw Error("Detail cursor did not advance");offset=page.nextOffset;
 }
 if(new Set(activities.map(a=>a.id)).size!==activities.length)throw Error("Duplicate activity identity");
 return {description:description.join(""),fields,activities};
}
export function LoadReference({target,load,onLoaded,disabled}:{target:ReferenceTarget;load:LoadDetail;onLoaded:(v:FullReference)=>void;disabled:boolean}){
 const [pending,setPending]=useState(false),[error,setError]=useState(""),operation=useRef<object|null>(null);
 const identity=JSON.stringify(target);
 useEffect(()=>{setPending(false);setError("");return()=>{operation.current=null;};},[identity,disabled]);
 async function open(){if(operation.current||disabled)return;const token={};operation.current=token;const active=()=>operation.current===token;setPending(true);setError("");try{
  const meta=await readAll(target,"fields",load,active),copy=await readAll(target,"description",load,active),acts=target.target==="entry"?await readAll(target,"activities",load,active):null;
  if(active())onLoaded({description:copy.description,fields:meta.fields,activities:acts?.activities??[]});
 }catch(e){if(active())setError(e instanceof Error?e.message:"Reference unavailable");}finally{if(active()){operation.current=null;setPending(false);}}}
 return <><Button disabled={pending||disabled} onClick={()=>void open()}>{pending?"Loading reference…":"Load complete reference"}</Button>{error&&<p role="alert" className="sc-meta">{error}</p>}</>;
}
