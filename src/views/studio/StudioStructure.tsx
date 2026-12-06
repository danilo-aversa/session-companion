import { useEffect,useMemo,useRef,useState } from "react";
import { ENTITY_TYPES,LIMITS,validId,type Adventure,type AssetDescriptor,type AssetMedia,type Entity,type EntityType,type PackageManifest,type Visibility } from "../../domain/adventure/contracts";
import type { DraftEdit } from "../../domain/studio/contracts";
import { Button,ChoiceField,ConfirmDialog,FileInput,Status } from "../../ui";
import { StudioPanel,StudioText,SourceArea } from "../../ui/studio/StudioPrimitives";
import { jsonSource,readText,replaceJson,replaceText,moveItem } from "./source-tools";

type Props={files:ReadonlyMap<string,Uint8Array>;validated:Adventure|null;selected:string;onSelect:(path:string)=>void;stage:(edits:readonly DraftEdit[])=>void;disabled:boolean};
const visibility=[{value:"private",label:"DM only"},{value:"public",label:"Public"}];
const entityTypes=ENTITY_TYPES.map(value=>({value,label:value}));
const isObject=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const strings=(v:unknown,keys:string[])=>isObject(v)&&keys.every(key=>typeof v[key]==="string");
/** A presentation-shape check only; the engine remains the sole validator. */
export function editableManifest(files:ReadonlyMap<string,Uint8Array>):PackageManifest|null{
 const m=jsonSource<PackageManifest>(files.get("manifest.json"));
 if(!m||!strings(m,["id","revision","title","summary"])||!Array.isArray(m.chapters)||!Array.isArray(m.entities)||!Array.isArray(m.assets)||!m.chapters.every(c=>strings(c,["id","title","path"]))||!m.entities.every(e=>strings(e,["id","type","path"]))||!m.assets.every(a=>strings(a,["id","path","mediaType","visibility"])))return null;
 if(m.schemaVersion!==1&&m.schemaVersion!==2&&m.schemaVersion!==3)return null;
 if((m.schemaVersion===2||m.schemaVersion===3)&&(!Array.isArray(m.maps)||!m.maps.every(d=>strings(d,["id","title","path"]))))return null;
 return m;
}
function EntityEditor({entity,manifest,disabled,onChange}:{entity:Entity;manifest:PackageManifest;disabled:boolean;onChange:(entity:Entity)=>void}){
 const [target,setTarget]=useState("");
 const relations=entity.relationships;
 const options=manifest.entities.filter(e=>e.id!==entity.id||e.type!==entity.type).map(e=>({value:JSON.stringify([e.type,e.id]),label:e.type+" · "+e.id}));
 return <StudioPanel title="Entity properties">
  <p className="sc-meta">{entity.type} · {entity.id}</p>
  <StudioText label="Entity title" value={entity.title} disabled={disabled} onChange={title=>onChange({...entity,title})}/>
  <SourceArea label="Entity description" rows={6} value={entity.description} maxLength={LIMITS.text} disabled={disabled} onChange={e=>onChange({...entity,description:e.currentTarget.value})}/>
  <ChoiceField label="Entity visibility" value={entity.visibility} options={visibility} disabled={disabled} onChange={v=>onChange({...entity,visibility:v as Visibility})}/>
  <h3>Relationships</h3>
  {relations.map((ref,i)=><div className="sc-e-row" key={i}><span>{ref.type} · {ref.id}</span><Button disabled={disabled} onClick={()=>onChange({...entity,relationships:relations.filter((_,index)=>index!==i)})}>Remove relationship</Button></div>)}
  <ChoiceField label="Relationship target" value={target} options={[{value:"",label:"Select entity"},...options]} disabled={disabled} onChange={setTarget}/>
  <Button disabled={disabled||!options.some(o=>o.value===target)||relations.some(r=>JSON.stringify([r.type,r.id])===target)} onClick={()=>{const e=manifest.entities.find(e=>JSON.stringify([e.type,e.id])===target);if(e)onChange({...entity,relationships:[...relations,{id:e.id,type:e.type}]});setTarget("");}}>Add relationship</Button>
 </StudioPanel>;
}
export function StudioStructure({files,validated,selected,onSelect,stage,disabled}:Props){
 const manifestBytes=files.get("manifest.json");
 const manifest=useMemo(()=>editableManifest(files),[manifestBytes]);
 const currentFiles=useRef(files),mounted=useRef(true);currentFiles.current=files;
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 const [newId,setNewId]=useState(""),[title,setTitle]=useState(""),[kind,setKind]=useState<"chapter"|"entity"|"asset">("chapter"),[type,setType]=useState<EntityType>("location"),[assetVisibility,setAssetVisibility]=useState<Visibility>("private");
 const [error,setError]=useState<string|null>(null),[busy,setBusy]=useState(false),[remove,setRemove]=useState<{kind:"chapters"|"entities"|"assets";path:string}|null>(null);
 const [ref,setRef]=useState(""),[refLabel,setRefLabel]=useState("");
 if(!manifest)return <Status tone="error">Manifest properties unavailable. Correct manifest.json using the source editor.</Status>;
 const m=manifest;
 const commit=(next:PackageManifest,extra:readonly DraftEdit[]=[])=>stage([replaceJson("manifest.json",next),...extra]);
 const addId=validId(newId)&&![...m.chapters,...m.entities,...m.assets,...(m.maps??[])].some(item=>item.id===newId);
 const entityDescriptor=m.entities.find(e=>e.path===selected);
 const e=entityDescriptor?jsonSource<Entity>(files.get(selected)):null;
 const entity=e&&strings(e,["id","type","title","description","visibility"])&&Array.isArray(e.relationships)&&e.relationships.every(r=>strings(r,["id","type"]))?e:null;
 const chapter=m.chapters.find(c=>c.path===selected);
 const refOptions=[...m.entities.map(e=>({value:"entity:"+e.type+"/"+e.id,label:e.type+" · "+e.id})),...m.assets.map(a=>({value:"asset:"+a.id,label:"Image · "+a.id})),...(validated?.chapters??[]).flatMap(c=>c.sections.map(s=>({value:"section:"+c.id+"/"+s.id,label:"Section · "+c.title+" / "+s.title}))),...(validated?.maps??[]).flatMap(map=>map.floors.flatMap(f=>f.regions.map(region=>({value:"map:"+map.id+"/"+f.id+"/"+region.id,label:"Map · "+map.title+" / "+region.label}))))];
 function appendReference(){
  const raw=readText(files.get(selected));
  if(!chapter||raw===null||!refOptions.some(option=>option.value===ref)||!refLabel.trim()||/[\[\]\r\n]/.test(refLabel))return;
  stage([replaceText(selected,raw+"\n\n"+(ref.startsWith("asset:")?"!":"")+"["+refLabel+"]("+ref+")\n")]);
 }
 function add(){
  if(!addId||!title.trim()||disabled||/[\r\n]/.test(title))return;
  const path=kind==="chapter"?"chapters/"+newId+".md":"entities/"+newId+".json";
  if(files.has(path)){setError("A source file already uses this path.");return;}
  if(kind==="chapter"){commit({...m,chapters:[...m.chapters,{id:newId,title,path}]},[replaceText(path,"# "+title+" {#"+newId+"}\n\n")]);}
  else if(kind==="entity"){const entity:Entity={id:newId,type,title,description:"",visibility:"private",relationships:[]};commit({...m,entities:[...m.entities,{id:newId,type,path}]},[replaceJson(path,entity)]);}
  else return;
  setNewId("");setTitle("");setError(null);onSelect(path);
 }
 async function asset(file:File,replacement?:AssetDescriptor){
  if((!replacement&&!addId)||disabled||busy)return;
  const media=file.type as AssetMedia;
  const extension=media==="image/png"?"png":media==="image/jpeg"?"jpg":media==="image/webp"?"webp":null;
  if(!extension||file.size<1||file.size>LIMITS.asset){setError("Select a local PNG, JPEG or WebP of at most 8 MiB.");return;}
  const path=replacement?.path??"assets/"+newId+"."+extension;
  if(replacement&&media!==replacement.mediaType){setError("Replacement must match the declared raster media type.");return;}
  if(!replacement&&files.has(path)){setError("A source file already uses this path.");return;}
  setBusy(true);setError(null);
  try{const bytes=new Uint8Array(await file.arrayBuffer());if(bytes.length!==file.size)throw Error("Read size mismatch");
   if(!mounted.current)return;
   if(currentFiles.current!==files){setError("Draft changed during the file read. Select the asset again.");return;}
   if(replacement)stage([{kind:"replace",path,bytes}]);else {const descriptor:AssetDescriptor={id:newId,path,mediaType:media,visibility:assetVisibility};commit({...m,assets:[...m.assets,descriptor]},[{kind:"add",path,bytes}]);setNewId("");}onSelect(path);
  }catch{if(mounted.current)setError("Asset could not be read.");}finally{if(mounted.current)setBusy(false);}
 }
 function deleteSelected(){
  if(!remove)return;
  const next={...m,[remove.kind]:m[remove.kind].filter(item=>item.path!==remove.path)} as PackageManifest;
  commit(next,[{kind:"remove",path:remove.path}]);if(selected===remove.path)onSelect("manifest.json");setRemove(null);
 }
 return <div className="sc-e-stack">
  <StudioPanel title="Adventure metadata">
   <p className="sc-meta">{m.id} · schema {m.schemaVersion} · {m.revision}</p>
   <StudioText label="Adventure title" value={m.title} disabled={disabled} onChange={title=>commit({...m,title})}/>
   <SourceArea label="Adventure summary" value={m.summary} rows={3} maxLength={4096} disabled={disabled} onChange={e=>commit({...m,summary:e.currentTarget.value})}/>
  </StudioPanel>
  <StudioPanel title="Chapters">
   {m.chapters.map((c,index)=><div key={c.path} className="sc-e-chapter-row"><div className="sc-e-grow"><Button aria-current={selected===c.path?"page":undefined} onClick={()=>onSelect(c.path)}>{index+1}. {c.title}</Button><StudioText label={"Chapter title: "+c.id} value={c.title} disabled={disabled} onChange={title=>commit({...m,chapters:m.chapters.map((item,i)=>i===index?{...item,title}:item)})}/></div><div className="sc-e-inline"><Button disabled={disabled||index===0} onClick={()=>commit({...m,chapters:moveItem(m.chapters,index,-1)})}>Move up</Button><Button disabled={disabled||index===m.chapters.length-1} onClick={()=>commit({...m,chapters:moveItem(m.chapters,index,1)})}>Move down</Button><Button disabled={disabled} onClick={()=>setRemove({kind:"chapters",path:c.path})}>Remove</Button></div></div>)}
   {chapter&&<><ChoiceField label="Reference target" value={ref} options={[{value:"",label:"Select entity or asset"},...refOptions]} disabled={disabled} onChange={setRef}/><StudioText label="Reference label / image alt text" value={refLabel} disabled={disabled} onChange={setRefLabel}/><Button disabled={disabled||!ref||!refLabel.trim()} onClick={appendReference}>Insert reference in chapter</Button></>}
  </StudioPanel>
  <StudioPanel title="Entities">{m.entities.map(item=><div className="sc-e-row" key={item.path}><Button aria-current={selected===item.path?"page":undefined} onClick={()=>onSelect(item.path)}>{item.type} · {item.id}</Button><Button disabled={disabled} onClick={()=>setRemove({kind:"entities",path:item.path})}>Remove</Button></div>)}</StudioPanel>
  {entity&&<EntityEditor key={selected} entity={entity} manifest={m} disabled={disabled} onChange={next=>stage([replaceJson(selected,next)])}/>}
  <StudioPanel title="Assets">
   <p className="sc-meta">Local raster images only. Alt text belongs to the chapter reference. Public visibility requires explicit review.</p>{selected&&m.assets.some(a=>a.path===selected)&&<FileInput label="Replace selected raster asset" accept={m.assets.find(a=>a.path===selected)!.mediaType} disabled={disabled||busy} onFile={file=>void asset(file,m.assets.find(a=>a.path===selected))}/>} 
   {m.assets.map(a=><div className="sc-e-stack" key={a.path}><div className="sc-e-row"><Button onClick={()=>onSelect(a.path)}>{a.id} · {Math.ceil((files.get(a.path)?.length??0)/1024)} KiB</Button><Button disabled={disabled} onClick={()=>setRemove({kind:"assets",path:a.path})}>Remove</Button></div><ChoiceField label={"Visibility: "+a.id} value={a.visibility} options={visibility} disabled={disabled} onChange={v=>commit({...m,assets:m.assets.map(item=>item.path===a.path?{...item,visibility:v as Visibility}:item)})}/></div>)}
  </StudioPanel>
  <StudioPanel title="Add source">
   {error&&<Status tone="error">{error}</Status>}
   <ChoiceField label="Source type" value={kind} options={[{value:"chapter",label:"Chapter"},{value:"entity",label:"Entity"},{value:"asset",label:"Raster asset"}]} disabled={disabled||busy} onChange={v=>setKind(v as typeof kind)}/>
   <StudioText label="Stable source ID" value={newId} maxLength={128} disabled={disabled||busy} onChange={setNewId}/>
   {kind==="asset"?<><ChoiceField label="New asset visibility" value={assetVisibility} options={visibility} disabled={disabled||busy} onChange={v=>setAssetVisibility(v as Visibility)}/><FileInput label="Import raster asset" accept="image/png,image/jpeg,image/webp" disabled={disabled||busy||!addId} onFile={file=>void asset(file)}/></>:<>
    {kind==="entity"&&<ChoiceField label="Entity type" value={type} options={entityTypes} disabled={disabled} onChange={v=>setType(v as EntityType)}/>}
    <StudioText label="New source title" value={title} disabled={disabled} onChange={setTitle}/><Button variant="primary" icon="plus" disabled={disabled||!addId||!title.trim()} onClick={add}>Add {kind}</Button>
   </>}
  </StudioPanel>
  {remove&&<ConfirmDialog title="Remove source from draft?" confirmLabel="Remove source" onCancel={()=>setRemove(null)} onConfirm={deleteSelected}><p>{remove.path}</p><p>References are not silently rewritten. Validation will identify unresolved links. Approved revisions are unaffected.</p></ConfirmDialog>}
 </div>;
}
