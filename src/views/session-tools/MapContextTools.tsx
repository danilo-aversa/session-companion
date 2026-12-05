import {lazy,memo,Suspense,useEffect,useMemo,useState} from "react";
import type {Adventure,NativeStore,RevisionKey} from "../../domain/adventure/contracts";
import type {MapFloor} from "../../domain/map/contracts";
import {IconButton,Status,ChoiceField} from "../../ui";
const NativeToolsLauncher=lazy(()=>import("./SessionTools").then(m=>({default:m.NativeToolsLauncher})));
export const MapContextTools=memo(function MapContextTools({nativeStore,identity,digest,sessionId,mapId,floor,regionId}:{nativeStore:NativeStore;identity:RevisionKey;digest:string;sessionId:string;mapId:string;floor:MapFloor;regionId?:string|undefined}){
 const [open,setOpen]=useState(false),[adventure,setAdventure]=useState<Adventure|null>(null),[error,setError]=useState(false),[element,setElement]=useState("");
 useEffect(()=>{setElement("");},[floor.id,regionId]);
 useEffect(()=>{if(!open)return;let alive=true;setAdventure(null);setError(false);void nativeStore.get(identity).then(a=>{if(alive){if(a)setAdventure(a);else setError(true);}}).catch(()=>{if(alive)setError(true);});return()=>{alive=false;};},[open,nativeStore,identity.id,identity.revision,digest]);
 const elements=useMemo(()=>!open?[]:regionId?floor.elements.filter(e=>e.regionId===regionId):floor.elements,[floor,regionId,open]);
 const target=elements.find(e=>e.id===element);
 return <section aria-label="Map contextual tools"><IconButton label={open?"Close map tools":"Open map tools"} icon={open?"close":"reference"} aria-expanded={open} onClick={()=>setOpen(x=>!x)}/>{open&&<div className="sc-f-stack">{error?<Status tone="error">Exact adventure unavailable.</Status>:adventure?<><ChoiceField label="Interaction target" value={target?.id??""} options={[{value:"",label:regionId?"Selected region":"Floor context"},...elements.map(e=>({value:e.id,label:e.label}))]} onChange={setElement}/><Suspense fallback={<Status>Opening session tools…</Status>}><NativeToolsLauncher adventure={adventure} nativeStore={nativeStore} sourceDigest={digest} sessionId={sessionId} locationContext={target?{kind:"element",mapId,floorId:floor.id,elementId:target.id}:regionId?{kind:"region",ref:{mapId,floorId:floor.id,regionId}}:undefined}/></Suspense></>:<Status>Opening map context…</Status>}</div>}</section>;
},(a,b)=>a.nativeStore===b.nativeStore&&a.identity.id===b.identity.id&&a.identity.revision===b.identity.revision&&a.digest===b.digest&&a.sessionId===b.sessionId&&a.mapId===b.mapId&&a.floor===b.floor&&a.regionId===b.regionId);
