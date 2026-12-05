import { useEffect, useMemo, useState } from "react";
import type { Adventure, ReaderState, RevisionKey, Position } from "../../domain/adventure/contracts";
import { validatePackageArchive } from "../../domain/adventure/package";
import { createReaderIndex, checkPosition } from "../../domain/adventure/reader";
import type { LiveService, ReaderSnapshot } from "../../domain/live/contracts";
import type { NativeRoute } from "../../app/native-router";
import type { ReaderQueryStore } from "../../ui/adventure-content";
import { ReaderView } from "../ReaderView";
import { Button, Status } from "../../ui";

type Loaded={key:string;adventure:Adventure;store:ReaderQueryStore};
const identityKey=(s:ReaderSnapshot)=>JSON.stringify([s.id,s.adventure.id,s.adventure.revision,s.adventure.digest,s.adventure.bytes]);
/** A trusted Reader gets only the exact authorized package, in memory. Never import into the DM library. */
export function RemoteReader({service,snapshot,online}:{service:LiveService;snapshot:ReaderSnapshot;online:boolean}){
 const key=identityKey(snapshot);
 const [loaded,setLoaded]=useState<Loaded|null>(null),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 const [state,setState]=useState<ReaderState>({position:null,bookmarks:[]});
 const [route,setRoute]=useState<Extract<NativeRoute,{page:"reader"}>>({page:"reader",id:snapshot.adventure.id,revision:snapshot.adventure.revision});
 useEffect(()=>{
  let alive=true;
  if(!snapshot.packageReady||!online)return;
  if(loaded?.key===key)return;
  setError(false);
  void (async()=>{
   try{
    const bytes=await service.downloadPackage(snapshot.id,snapshot.adventure);
    if(bytes.byteLength!==snapshot.adventure.bytes)throw Error("Package length mismatch");
    const validated=await validatePackageArchive(bytes);
    const a=validated.adventure;
    if(validated.digest!==snapshot.adventure.digest||a.manifest.id!==snapshot.adventure.id||a.manifest.revision!==snapshot.adventure.revision)throw Error("Package identity mismatch");
    if(!alive)return;
    const index=createReaderIndex(a);
    const guard=(revision:RevisionKey)=>{if(revision.id!==a.manifest.id||revision.revision!==a.manifest.revision)throw Error("Unauthorized revision");};
    const store:ReaderQueryStore={
     async getAsset(revision,id){guard(revision);const d=a.assets.find(asset=>asset.id===id);const data=d&&validated.files.get(d.path);if(!d||!data)throw Error("Asset unavailable");return new Blob([Uint8Array.from(data).buffer],{type:d.mediaType});},
     async search(revision,query,filter){guard(revision);return index.search(query,filter);},
     async backlinks(revision,ref){guard(revision);return index.backlinks(ref);}
    };
    setState({position:null,bookmarks:[]});setRoute({page:"reader",id:a.manifest.id,revision:a.manifest.revision});
    setLoaded({key,adventure:a,store});
   }catch{if(alive)setError(true);}
  })();
  return()=>{alive=false;};
 },[service,key,online,snapshot.packageReady,retry]);
 const reader=loaded?.key===key&&snapshot.packageReady?loaded:null;
 const display=useMemo(()=>reader?{...route,id:reader.adventure.manifest.id,revision:reader.adventure.manifest.revision}:route,[reader,route]);
 if(!snapshot.packageReady)return <Status>Waiting for Director to publish the adventure package.</Status>;
 if(!reader)return <Status tone={error?"error":"info"}>{error?<><p>Unable to validate the authorized adventure package.</p><Button disabled={!online} onClick={()=>setRetry(v=>v+1)}>Retry package</Button></>:online?"Opening authorized adventure…":"Offline · no authorized package in memory."}</Status>;
 function navigate(next:NativeRoute){if(next.page==="reader"&&next.id===reader!.adventure.manifest.id&&next.revision===reader!.adventure.manifest.revision)setRoute(next);}
 function bookmark(position:Position){const target=checkPosition(reader!.adventure,position);setState(old=>({...old,bookmarks:old.bookmarks.some(b=>b.chapterId===target.chapterId&&b.sectionId===target.sectionId)?old.bookmarks.filter(b=>b.chapterId!==target.chapterId||b.sectionId!==target.sectionId):old.bookmarks.length<128?[...old.bookmarks,target]:old.bookmarks}));}
 return <div className="sc-d-shell">
  {!online&&<Status>Offline · authorized copy in memory. Revocation cannot be checked until reconnect.</Status>}
  <ReaderView store={reader.store} adventure={reader.adventure} readerState={state} route={display} onNavigate={navigate} onPosition={position=>setState(old=>({...old,position}))} onBookmark={bookmark} saving={false} remote/>
 </div>;
}
