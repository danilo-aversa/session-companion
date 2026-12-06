import {useEffect,useRef,useState,type ReactNode} from "react";
import {ARTWORK_CHARS,ARTWORK_PAGE,embeddedArtwork} from "../../domain/character/embedded-artwork";
import {validateDetailPage,type DetailRequest} from "../../domain/character/detail-read";
import type {PublicDetailField} from "../../domain/character/detail-contracts";
import {referenceLabel,referenceValue} from "../../domain/character/reference-vocabulary";
import {readAll,type LoadDetail} from "./LoadReference";
import {Button} from "../primitives";

async function readArtwork(scope:"actor"|"entry",id:string,load:LoadDetail,active:()=>boolean){
 let offset=0,data="";
 for(let n=0;n<Math.ceil(ARTWORK_CHARS/ARTWORK_PAGE)+1;n++){
  if(!active())return null;
  const request:DetailRequest={target:"artwork",scope,id,part:"description",offset};
  const page=validateDetailPage(await load(request),request);
  data+=page.description??"";
  if(data.length>ARTWORK_CHARS)throw Error("Artwork limit exceeded");
  if(page.nextOffset===null)return embeddedArtwork(data);
  offset=page.nextOffset;
 }
 throw Error("Artwork page limit exceeded");
}
/** Preserve Lucide/initials if the original only contains a Foundry file path. */
export function EmbeddedArtwork({scope,id,load,disabled,active=true,children,className}:{scope:"actor"|"entry";id:string;load?:LoadDetail|undefined;disabled:boolean;active?:boolean;children:ReactNode;className?:string}){
 const [result,setResult]=useState<{key:string;src:string|null}|null>(null),loader=useRef(load);loader.current=load;
 const key=scope+"/"+id;
 useEffect(()=>{if(disabled||!active||!loader.current||result?.key===key)return;let alive=true;const fn=loader.current;
  void readArtwork(scope,id,fn,()=>alive).then(src=>{if(alive)setResult({key,src});}).catch(()=>{/* retry on reopen/reconnect; keep fallback */});
  return()=>{alive=false;};
 },[scope,id,disabled,active,!!load,result?.key]);
 const src=result?.key===key?result.src:null;
 return <span className={className??"sc-m-artwork"}>{src?<img src={src} alt="" decoding="async" draggable={false} onError={()=>setResult({key,src:null})}/>:children}</span>;
}
export function LiveEffects({load,disabled,active,revision}:{load?:LoadDetail|undefined;disabled:boolean;active:boolean;revision:string}){
 const [data,setData]=useState<{revision:string;rows:PublicDetailField[]}|null>(null),[error,setError]=useState(""),[retry,setRetry]=useState(0),loader=useRef(load);loader.current=load;
 useEffect(()=>{if(!active||disabled||!loader.current||data?.revision===revision)return;let alive=true;setError("");const fn=loader.current;
  void readAll({target:"section",id:"live-effects"},"fields",fn,()=>alive).then(result=>{if(alive)setData({revision,rows:result.fields})}).catch(e=>{if(alive&&!(e instanceof Error&&e.name==="ReferenceInterrupted"))setError(e instanceof Error?e.message:"Effect reference unavailable");});
  return()=>{alive=false;};
 },[active,disabled,!!load,revision,retry,data?.revision]);
 if(!load)return <p className="sc-meta">Live effect reference unavailable for this sheet.</p>;
 if(error)return <><p className="sc-meta" role="status">{error}</p><Button disabled={disabled} onClick={()=>setRetry(n=>n+1)}>Retry</Button></>;
 if(data?.revision!==revision)return <p className="sc-meta" role="status">{disabled?"Awaiting confirmed state…":"Loading current effects…"}</p>;
 return data.rows.length?<dl className="sc-m-live-effects">{data.rows.map((f,i)=><div key={i}><dt>{referenceLabel(f.label)}</dt><dd>{referenceValue(f.label,f.value)}</dd></div>)}</dl>:<p className="sc-meta">No supported effect modifiers supplied.</p>;
}
