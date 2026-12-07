import { useEffect, useRef, useState } from "react";
import { LIMITS, PackageError, revisionKey, type Adventure, type Diagnostic, type NativeStore, type RevisionSummary } from "../domain/adventure/contracts";
import { nativeHash,type NativeRoute } from "../app/native-router";
import {useDMReaderTarget} from "../app/dm-navigation";
import { Button, ChoiceField, ConfirmDialog, EmptyState, IconButton, SearchField, Status, Glyph, requestDownload } from "../ui";
import { AdventureArtwork } from "../ui/artwork";
import { LocalImage } from "../ui/adventure-content";
import { errorText } from "../ui/presentation";
import {sameDiskPreimage,type DiskPreimage} from "../data/directory-repository";
import {validatePackageArchive} from "../domain/adventure/package";
import {summarize} from "../domain/adventure/backup";
import { useMasterRepository } from "../app/master-storage";
import {loadCampaignParty,saveCampaignParty,type CampaignCharacterRef} from "../data/campaign-parties";
import { startBrowserSessionFromRevision } from "../data/browser-host";
import { navigateLive } from "../app/live-router";
import {HostLaunchPanel,useHostLaunch} from "../app/host-launch";
import {readHostPlayIntent} from "../app/host-launch-contract";
import {readPartyRoster} from "./session-tools/party-roster";
import {characterRevisionLabel} from "../ui/character/revision-label";
import type {CharacterSummary} from "../domain/character/contracts";
import {LIVE_LIMITS} from "../domain/live/contracts";
import { downloadBlob, readerRoute, referenceRoute, shortText } from "./adventure-presentation";

type Notice = { tone: "info" | "success" | "error"; message: string; diagnostic?: Diagnostic };
type PartyChoice=CharacterSummary&{sessionId?:string;expectedVersion?:number;savedHP?:number};
const partySignature=(rows:readonly CampaignCharacterRef[])=>JSON.stringify(rows.map(c=>[c.id,c.revision,c.digest,c.sessionId??null]));
const samePartyMember=(a:CampaignCharacterRef,b:CampaignCharacterRef)=>a.id===b.id&&a.revision===b.revision&&a.digest===b.digest&&a.sessionId===b.sessionId;
type Confirmation = { kind: "remove"; revision: RevisionSummary };
type ChangeCount={added:number;changed:number;removed:number};
type UpdatePreview={source:RevisionSummary;candidate:RevisionSummary;file:File;changes:{label:string;count:ChangeCount}[];metadataChanged:boolean;existing:boolean};
function countChanges<T>(before:readonly T[],after:readonly T[],key:(item:T)=>string,same:(a:T,b:T)=>boolean):ChangeCount{
  const old=new Map(before.map(item=>[key(item),item])),next=new Map(after.map(item=>[key(item),item]));
  let added=0,changed=0,removed=0;
  for(const [id,item] of next){const prior=old.get(id);if(prior===undefined)added++;else if(!same(prior,item))changed++;}
  for(const id of old.keys())if(!next.has(id))removed++;
  return {added,changed,removed};
}
const sameContent=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const sameBytes=(a:Uint8Array|undefined,b:Uint8Array|undefined)=>!!a&&!!b&&a.length===b.length&&a.every((byte,i)=>byte===b[i]);
function collectionRows(items:readonly RevisionSummary[],selectedKey:string){
  const groups=new Map<string,RevisionSummary>();
  for(const item of items){const old=groups.get(item.id);if(!old||revisionKey(old)!==selectedKey||revisionKey(item)===selectedKey)groups.set(item.id,item);}
  return [...groups.values()];
}
async function previewUpdate(store:NativeStore,source:RevisionSummary,file:File):Promise<UpdatePreview>{
  fileLimit(file,LIMITS.archive);
  const old=await validatePackageArchive(await store.exportPackage(source));
  if(old.digest!==source.digest||revisionKey(old.adventure.manifest)!==revisionKey(source))throw Error("Source revision changed. Select it again.");
  const next=await validatePackageArchive(new Uint8Array(await file.arrayBuffer())),candidate=summarize(next);
  if(candidate.id!==source.id)throw Error("This package belongs to a different adventure. Use Import instead.");
  if(candidate.revision===source.revision)throw Error("An update requires a different revision ID. Existing revisions are immutable.");
  const existing=(await store.list()).find(item=>revisionKey(item)===revisionKey(candidate));
  if(existing&&existing.digest!==candidate.digest)throw Error("This revision ID already contains different bytes. Export a new revision ID.");
  const a=old.adventure,b=next.adventure;
  const sections=(adventure:Adventure)=>adventure.chapters.flatMap(chapter=>chapter.sections.map(section=>({key:JSON.stringify([chapter.id,section.id]),section})));
  const changes=[
    {label:"Chapters",count:countChanges(a.chapters.map(({id,title})=>({id,title})),b.chapters.map(({id,title})=>({id,title})),item=>item.id,sameContent)},
    {label:"Sections",count:countChanges(sections(a),sections(b),item=>item.key,sameContent)},
    {label:"Maps",count:countChanges(a.maps??[],b.maps??[],item=>item.id,sameContent)},
    {label:"References",count:countChanges(a.entities,b.entities,item=>JSON.stringify([item.type,item.id]),sameContent)},
    {label:"Images",count:countChanges(a.assets,b.assets,item=>item.id,(x,y)=>sameContent(x,y)&&sameBytes(old.files.get(x.path),next.files.get(y.path)))}
  ];
  const metadata=(adventure:Adventure)=>[adventure.manifest.title,adventure.manifest.summary,adventure.manifest.schemaVersion,adventure.chapters.map(chapter=>[chapter.id,chapter.sections.map(section=>section.id)]),adventure.maps?.map(x=>x.id),adventure.entities.map(x=>[x.type,x.id]),adventure.assets.map(x=>x.id),adventure.interactions];
  const metadataChanged=!sameContent(metadata(a),metadata(b));
  return {source,candidate,file,changes,metadataChanged,existing:!!existing};
}
const fileLimit = (file: File, max: number) => {
  if (file.size > max) throw new Error("File exceeds the " + Math.floor(max / (1024 * 1024)) + " MiB limit.");
};
function errorNotice(error: unknown, message: string): Notice {
  return error instanceof PackageError
    ? { tone: "error", message, diagnostic: error.diagnostic }
    : { tone: "error", message: errorText(error) };
}

export function NativeLibrary({ store, onNavigate, onActivity }: { store: NativeStore; onNavigate: (route: NativeRoute) => void; onActivity: (busy: boolean, mutating: boolean) => void }) {
  const repository=useMasterRepository();
  const launch=useHostLaunch();
  const handoff=launch.mode==="owner"?readHostPlayIntent(location.hash):null;
  const [partyOpen,setPartyOpen]=useState(false),[partyAdventure,setPartyAdventure]=useState(""),[partyRows,setPartyRows]=useState<PartyChoice[]|null>(null),[partyError,setPartyError]=useState<string|null>(null),[party,setParty]=useState<CampaignCharacterRef[]>([]),[partyScope,setPartyScope]=useState(""),[partyScopes,setPartyScopes]=useState<string[]>([]),[partyLoading,setPartyLoading]=useState(false),[partyPreimage,setPartyPreimage]=useState<DiskPreimage|null>(null);
  const [savedParty,setSavedParty]=useState<CampaignCharacterRef[]>([]);
  const partyDirty=partyOpen&&partySignature(party)!==partySignature(savedParty);
  const missingParty=!!partyRows&&party.some(c=>!partyRows.some(row=>samePartyMember(row,c)));
  const availableParty=partyRows?.filter(row=>!party.some(c=>samePartyMember(row,c)))??[];
  const [selectedAdventure,setSelectedAdventure]=useState<Adventure|null>(null);
  const [selectedKey,setSelectedKey]=useState("");
  const [items, setItems] = useState<RevisionSummary[] | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reading, setReading] = useState(true);
  const [pending, setPending] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [updatePreview,setUpdatePreview]=useState<UpdatePreview|null>(null),[copyParty,setCopyParty]=useState(true);
  const [query, setQuery] = useState("");
  const [cooldown, setCooldown] = useState(false);
  const life = useRef(0);
  const request = useRef(0);
  const active = useRef(false);
  const downloadTimer = useRef<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const importInput=useRef<HTMLInputElement>(null),updateInput=useRef<HTMLInputElement>(null),updateSource=useRef<RevisionSummary|null>(null);

  const liveReady=launch.mode==="entry"||!!repository&&(launch.mode!=="owner"||launch.state.state==="ready");
  const hostBusy=launch.mode==="entry"&&launch.busy;
  useEffect(()=>{
    if(!partyOpen||!repository||partyLoading||!partyPreimage)return;
    let alive=true;setPartyRows(null);setPartyError(null);
    void (async()=>{const {openCharacterStore}=await import("../data/character-store");const archive=await openCharacterStore(repository);try{const summaries=await archive.list();const scopes=new Set<string>();for(const row of summaries)for(const saved of await archive.listSessions({id:row.id,revision:row.revision}))scopes.add(saved.sessionId);const rows:PartyChoice[]=partyScope?(await readPartyRoster(archive,partyScope)).flatMap(({key,state})=>{const row=summaries.find(c=>c.id===key.id&&c.revision===key.revision&&c.digest===state.digest);return row?[{...row,sessionId:partyScope,expectedVersion:state.version,savedHP:state.hp.current}]:[];}):summaries;if(alive){setPartyScopes([...scopes].sort());setPartyRows(rows);}}finally{archive.close();}})().catch(()=>{if(alive)setPartyError("Character archive could not be read. Retry the selection.");});
    return()=>{alive=false;};
  },[partyOpen,repository,partyScope,partyLoading,partyAdventure,!!partyPreimage]);
  async function refresh(generation = life.current) {
    const sequence = ++request.current;
    setReading(true);
    try {
      const result = await store.list();
      if (life.current === generation && request.current === sequence) {
        setItems(result); setLoadError(null);
      }
    } catch (error) {
      if (life.current === generation && request.current === sequence) setLoadError(errorText(error));
    } finally {
      if (life.current === generation && request.current === sequence) setReading(false);
    }
  }
  useEffect(() => {
    const generation = ++life.current;
    setItems(null); setLoadError(null); setNotice(null); setPending(false); setCooldown(false); setUpdatePreview(null); updateSource.current=null; active.current = false;
    void refresh(generation);
    heading.current?.focus();
    return () => {
      life.current++;
      if (downloadTimer.current !== null) window.clearTimeout(downloadTimer.current);
      downloadTimer.current = null;
    };
    // Refresh follows the actual store lifecycle, not each render.
  }, [store]);

  useEffect(() => { onActivity(pending || reading || partyLoading || partyDirty || (items === null && !loadError), pending||partyDirty); }, [pending, reading, partyLoading, partyDirty, items, loadError, onActivity]);

  async function perform(message: string, action: (generation: number) => Promise<void>) {
    if (active.current || hostBusy || reading || items === null || loadError) return;
    const generation = life.current;
    active.current = true; setPending(true); setNotice(null);
    try { await action(generation); }
    catch (error) { if (life.current === generation) setNotice(errorNotice(error, message)); }
    finally {
      if (life.current === generation) {
        active.current = false; setPending(false); setConfirmation(null);
      }
    }
  }
  function startLive(item:RevisionSummary){
    if(partyDirty||partyLoading)return;
    const route=location.hash;
    if(launch.mode==="entry"){launch.begin({id:item.id,revision:item.revision,digest:item.digest});return;}
    if(!repository||active.current||launch.mode==="owner"&&launch.state.state!=="ready")return;
    void perform("Live session launch could not be confirmed.",async generation=>{
        await launch.confirmLocalHost();if(life.current!==generation||location.hash!==route)return;
        const result=await startBrowserSessionFromRevision({adventure:{id:item.id,revision:item.revision,digest:item.digest}});
        if(life.current===generation&&location.hash===route)navigateLive({page:"live-session",sessionId:result.id,audience:"owner"});
    });
  }
  useEffect(()=>{
    const play=launch.autoPlay;if(!play||!repository||!items||reading||pending||partyDirty||partyLoading||loadError||active.current||launch.state.state!=="ready")return;
    const item=items.find(row=>row.id===play.id&&row.revision===play.revision&&row.digest===play.digest);
    // The disk proof was consumed once. Claim the in-memory intent before
    // invoking the existing exact-resume/create path; never replay on remount.
    if(launch.takeAutoPlay()&&item)startLive(item);
  },[launch.autoPlay,launch.state.state,repository,items,reading,pending,partyDirty,partyLoading,loadError]);
  function chooseParty(item:RevisionSummary,force=false){
    if(!repository||active.current||partyLoading||partyDirty&&!force)return;const key=revisionKey(item);
    if(!force&&partyAdventure===key&&partyOpen){setPartyOpen(false);return;}
    setPartyLoading(true);setPartyPreimage(null);setPartyAdventure(key);setPartyOpen(true);setPartyRows(null);setPartyError(null);setParty([]);setSavedParty([]);setPartyScope("");
    const generation=life.current;void loadCampaignParty(repository,item).then(saved=>{if(life.current===generation){setParty(saved.characters);setSavedParty(saved.characters);setPartyScope(saved.characters[0]?.sessionId??"");setPartyPreimage(saved.preimage)}}).catch(e=>{if(life.current===generation)setPartyError(errorText(e))}).finally(()=>{if(life.current===generation)setPartyLoading(false)});
  }
  function importPackage(file: File) {
    void perform("Adventure import rejected.", async generation => {
      fileLimit(file, LIMITS.archive);
      const result = await store.importPackage(file);
      if (life.current !== generation) return;
      setSelectedKey(revisionKey(result.revision));setQuery("");setPartyOpen(false);
      setNotice({ tone: "success", message: result.status === "unchanged" ? "This exact revision is already in your library." : "Adventure package imported." });
      await refresh(generation);
    });
  }
  function chooseUpdate(source:RevisionSummary){
    if(active.current||partyDirty||partyLoading)return;
    updateSource.current=source;updateInput.current?.click();
  }
  function reviewUpdate(file:File,source:RevisionSummary){
    void perform("Adventure update rejected.",async generation=>{
      const preview=await previewUpdate(store,source,file);
      if(life.current===generation){setCopyParty(true);setUpdatePreview(preview);}
    });
  }
  function applyUpdate(){
    const reviewed=updatePreview;if(!reviewed)return;
    // Capture only the choice actually offered in the reviewed dialog.
    const copyReviewedParty=!reviewed.existing&&copyParty&&!!repository;
    void perform("Adventure update failed.",async generation=>{
      try{
        const current=await store.list(),source=current.find(x=>revisionKey(x)===revisionKey(reviewed.source));
        if(!source||source.digest!==reviewed.source.digest)throw Error("Source revision changed. Review the update again.");
        const target=current.find(x=>revisionKey(x)===revisionKey(reviewed.candidate));
        if(!!target!==reviewed.existing||target&&target.digest!==reviewed.candidate.digest)throw Error("Target revision changed. Review the update again.");
        let setup:Awaited<ReturnType<typeof loadCampaignParty>>|null=null;
        let partyWarning=false;
        if(copyReviewedParty&&repository){
          const from=await loadCampaignParty(repository,source),to=await loadCampaignParty(repository,reviewed.candidate);
          if(!sameDiskPreimage(from.preimage,to.preimage))throw Error("Party setup changed. Review the update again.");
          if(from.characters.length){if(to.characters.length)partyWarning=true;else setup={characters:from.characters,preimage:to.preimage};}
        }
        // Selecting an existing revision is strictly read-only; never recreate a
        // target deleted after the review/list check.
        const result=target?await (async()=>{
          const exact=await validatePackageArchive(await store.exportPackage(target));
          if(exact.digest!==target.digest||revisionKey(exact.adventure.manifest)!==revisionKey(target))throw Error("Target revision changed. Review the update again.");
          return {status:"unchanged" as const,revision:target};
        })():await store.importPackage(reviewed.file);
        if(result.revision.digest!==reviewed.candidate.digest||revisionKey(result.revision)!==revisionKey(reviewed.candidate))throw Error("Imported revision differs from the reviewed package.");
        // A concurrent exact import can win the race after the list check.
        // Never overwrite that revision\'s setup, and report a skipped copy.
        partyWarning=partyWarning||!!setup&&result.status!=="imported";
        if(setup&&repository&&result.status==="imported"){
          try{await saveCampaignParty(repository,result.revision,setup.characters,setup.preimage);}catch{partyWarning=true;}
        }
        if(life.current!==generation)return;
        setSelectedKey(revisionKey(result.revision));setQuery("");setPartyOpen(false);
        setNotice({tone:partyWarning?"info":"success",message:partyWarning?"Revision ready. Party setup was not copied; open Party to review it.":"Revision ready. Previous revisions and existing live sessions are unchanged."});
        await refresh(generation);
      }finally{if(life.current===generation)setUpdatePreview(null);}
    });
  }
  function download(bytes: Uint8Array, filename: string, generation: number) {
    if (life.current !== generation) return;
    requestDownload(downloadBlob(bytes, "application/zip"), filename);
    setCooldown(true);
    downloadTimer.current = window.setTimeout(() => {
      downloadTimer.current = null; setCooldown(false);
    }, 1100);
    setNotice({ tone: "info", message: "Download requested. Check your downloads." });
  }
  function exportRevision(item: RevisionSummary) {
    if (downloadTimer.current !== null) return;
    void perform("Adventure export failed.", async generation => {
      const bytes = await store.exportPackage(item);
      download(bytes, item.id + "-" + item.revision + ".scadventure", generation);
    });
  }
  function confirm() {
    if (!confirmation) return;
    const choice = confirmation;
    void perform("Revision deletion failed.", async generation => {
      try {
                  await store.remove(choice.revision, choice.revision.digest);
          if (life.current === generation) setNotice({ tone: "success", message: "Revision deleted." });
      } finally {
        if (life.current === generation) await refresh(generation);
      }
    });
  }
  const disabled = pending || reading || items === null || hostBusy;
  const outsidePartyDisabled=disabled||partyDirty||partyLoading;
  const filtered = (items ?? []).filter(item =>
    (item.title + "\n" + item.id + "\n" + item.revision).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const collection=collectionRows(filtered,selectedKey);
  const selected=collection.find(item=>revisionKey(item)===selectedKey)??collection[0];
  useDMReaderTarget(selected?nativeHash(readerRoute(selected)):null);
  const selectedId=selected?.id,selectedRevision=selected?.revision,selectedDigest=selected?.digest;
  useEffect(()=>{let alive=true;setSelectedAdventure(null);if(selectedId&&selectedRevision)void store.get({id:selectedId,revision:selectedRevision}).then(adventure=>{if(alive)setSelectedAdventure(adventure??null)}).catch(()=>{});return()=>{alive=false}},[store,selectedId,selectedRevision,selectedDigest]);
  const detail=selectedAdventure?.manifest.id===selectedId&&selectedAdventure?.manifest.revision===selectedRevision?selectedAdventure:null;
  const cover=detail?.assets.find(asset=>asset.id==="cover"||asset.id==="cover-image");
  return <div className="sc-a-shell sc-meridian-library" aria-busy={disabled}>
    <input ref={updateInput} className="sc-visually-hidden" type="file" aria-label="Updated adventure package (.scadventure)" accept=".scadventure,application/zip" disabled={outsidePartyDisabled||!!loadError} tabIndex={-1} onChange={event=>{const file=event.currentTarget.files?.[0],source=updateSource.current;event.currentTarget.value="";updateSource.current=null;if(file&&source)reviewUpdate(file,source)}}/>
    <div className="sc-a-heading"><h1 ref={heading} tabIndex={-1}>Adventure library</h1>
      <div className="sc-actions sc-v18-library-actions"><SearchField value={query} onChange={setQuery} label="Find adventure" disabled={partyDirty||partyLoading}/><input ref={importInput} className="sc-visually-hidden" type="file" aria-label="Adventure package (.scadventure)" accept=".scadventure,application/zip" disabled={outsidePartyDisabled||!!loadError} tabIndex={-1} onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value="";if(file)importPackage(file)}}/><Button aria-label="Import adventure" icon="upload" disabled={outsidePartyDisabled||!!loadError} onClick={()=>importInput.current?.click()}>Import</Button></div>
    </div>
    {(launch.mode==="entry"||launch.mode==="owner")&&<HostLaunchPanel launch={launch} compact disabled={pending||reading||partyLoading||partyDirty}/>}
    {handoff&&items&&<section className="sc-panel sc-host-launch" aria-label="Requested campaign">{(()=>{const exact=items.find(item=>item.id===handoff.id&&item.revision===handoff.revision&&item.digest===handoff.digest);return exact?<div className="sc-actions"><strong>{exact.title}</strong><Button icon="play" variant="primary" disabled={outsidePartyDisabled||!liveReady||!!launch.autoPlay} onClick={()=>startLive(exact)}>{launch.autoPlay?"Opening selected campaign…":"Play selected campaign"}</Button><IconButton label="Cancel selected campaign" icon="close" onClick={()=>{location.hash="#/adventures"}}/></div>:<><Status tone="error">The requested campaign revision is not in this Host data folder. Transfer or open the verified archive before playing.</Status><div className="sc-actions"><Button icon="settings" onClick={()=>{location.hash="#/settings"}}>Data folder settings</Button><IconButton label="Cancel selected campaign" icon="close" onClick={()=>{location.hash="#/adventures"}}/></div></>})()}</section>}
    {notice && notice.tone!=="error"&&<Status>{notice.message}</Status>}
    {notice?.tone==="error" && <Status tone={notice.tone}>
      <p>{notice.message}</p>
      {notice.diagnostic && <div className="sc-a-diagnostic">
        <p><strong>{notice.diagnostic.code}</strong> · {notice.diagnostic.path}{notice.diagnostic.line !== undefined ? ":" + notice.diagnostic.line : ""}</p>
        <p>{notice.diagnostic.message}</p>
      </div>}
    </Status>}
    {loadError && <Status tone="error"><p>{loadError}</p><Button disabled={pending || reading} onClick={() => void refresh()}>Retry library load</Button></Status>}
    {items === null && !loadError && <Status>Opening native library…</Status>}
    {pending && <span className="sc-visually-hidden" role="status">Saving…</span>}
    <div className="sc-a-library-layout sc-library-simple sc-meridian-library-layout">
      <section className="sc-panel sc-a-library-collection" aria-label="Native adventures">

        <div className="sc-v18-collection-heading"><h2>Collection</h2><span className="sc-meta">{collection.length} adventures</span></div>
        {items?.length === 0 && !loadError && <EmptyState title="No adventure packages"/>}
        {items && items.length > 0 && !filtered.length && <p className="sc-meta">No matching revisions.</p>}
        {filtered.length > 0 && <ul className="sc-a-package-list">
          {collection.map(item => <li key={revisionKey(item)} className="sc-a-package-row">
            <button type="button" className="sc-meridian-adventure-select" aria-pressed={selected===item} disabled={outsidePartyDisabled||!!loadError} onClick={()=>{setSelectedKey(revisionKey(item));if(partyAdventure!==revisionKey(item))setPartyOpen(false)}}><span className="sc-meridian-cover-mini">{selected===item&&cover?<LocalImage store={store} revision={item} assetId={cover.id} alt="Adventure cover"/>:<AdventureArtwork/>}</span><span className="sc-a-package-copy"><span className="sc-v18-volume-kind">Adventure</span><strong>{item.title}</strong><span className="sc-meta">Revision {item.revision}</span></span></button>
            {partyOpen&&partyAdventure===revisionKey(item)&&<section className="sc-library-party-panel" aria-label="Live character selection">
              <div className="sc-library-party-heading"><h3>Party <span className="sc-meta">· {party.length}</span></h3><div className="sc-actions"><IconButton label="Reload party" icon="reset" disabled={disabled||partyLoading||partyDirty} onClick={()=>chooseParty(item,true)}/>{party.length>0&&<IconButton label="Clear selected party" icon="close" disabled={disabled||partyLoading||!partyRows} onClick={()=>setParty([])}/>}</div></div>
              {partyDirty&&<Status>Unsaved party changes. Save or discard before Play.</Status>}
              <ChoiceField label="Character source" value={partyScope} disabled={disabled||!partyRows||partyLoading} options={[{value:"",label:"Archive · initial character state"},...([...new Set([...(partyScope?[partyScope]:[]),...partyScopes])].sort()).map((value,index)=>({value,label:"Saved party "+(index+1)}))]} onChange={value=>{if(value===partyScope)return;setParty([]);setPartyRows(null);setPartyScope(value);}}/>
              {partyError?<Status tone="error">{partyError}</Status>:!partyRows?<Status>Checking character archive…</Status>:<>
                {party.length>0?<ul className="sc-library-party-members" aria-label="Selected party members">{party.map(ref=>{const row=partyRows.find(c=>samePartyMember(c,ref));return <li key={JSON.stringify([ref.id,ref.revision,ref.digest,ref.sessionId])} data-missing={!row}><span className="sc-library-party-avatar"><Glyph name={row?"person":"warning"}/></span><div className="sc-library-party-name"><strong>{row?.name??ref.id}</strong><span className="sc-meta">{characterRevisionLabel(ref.revision)}{row?.savedHP!==undefined&&row.savedHP!==null?" · HP "+row.savedHP:""}{!row?" · Source unavailable":""}</span></div><IconButton label={"Remove "+(row?.name??ref.id)+" from party"} icon="close" disabled={disabled||partyLoading} onClick={()=>setParty(old=>old.filter(c=>!samePartyMember(c,ref)))}/></li>})}</ul>:<p className="sc-meta">No party members selected.</p>}
                {missingParty&&<Status tone="error">A saved character revision or session is missing. Remove it or choose an available character before saving.</Status>}
                {availableParty.length>0&&<><h4 className="sc-library-party-subheading">Available characters</h4><ul className="sc-library-party-options">{availableParty.map(c=><li key={JSON.stringify([c.id,c.revision,c.digest,c.sessionId])}><button type="button" className="sc-library-party-option" aria-label={c.name+" · "+characterRevisionLabel(c.revision)+(c.savedHP!==undefined&&c.savedHP!==null?" · HP "+c.savedHP:"")} aria-pressed={false} disabled={disabled||partyLoading||party.length>=LIVE_LIMITS.characters&&!party.some(row=>row.id===c.id)} onClick={()=>setParty(old=>[...old.filter(row=>row.id!==c.id),c])}><span className="sc-library-party-avatar"><Glyph name="person"/></span><span className="sc-library-party-name"><strong>{c.name}</strong><span className="sc-meta">{characterRevisionLabel(c.revision)}{c.savedHP!==undefined&&c.savedHP!==null?" · HP "+c.savedHP:""}</span></span><span className="sc-library-party-add"><Glyph name="plus"/></span></button></li>)}</ul></>}
                {!partyRows.length&&!party.length&&<p className="sc-meta">No saved character revisions.</p>}
              </>}
              <div className="sc-actions sc-library-party-actions"><Button icon="check" variant="primary" disabled={disabled||partyLoading||!partyRows||!repository||!partyPreimage||missingParty||!partyDirty} onClick={()=>{if(repository&&partyPreimage)void perform("Party save failed.",async()=>{setPartyPreimage(await saveCampaignParty(repository,item,party,partyPreimage));setSavedParty(party);setNotice({tone:"success",message:"Campaign party saved."})})}}>Save party</Button>{partyDirty&&<Button disabled={disabled||partyLoading} onClick={()=>chooseParty(item,true)}>Discard changes &amp; reload</Button>}</div>
            </section>}
        
          </li>)}
        </ul>}
      </section>
      {selected&&(()=>{const item=selected;return <section className="sc-meridian-library-detail" aria-label="Selected adventure"><div className="sc-meridian-cover-hero">{cover?<LocalImage store={store} revision={item} assetId={cover.id} alt="Adventure cover"/>:<AdventureArtwork/>}<span className="sc-v18-revision-stamp">Revision {item.revision}</span></div><div className="sc-meridian-library-copy"><h2>{item.title}</h2>{(items??[]).filter(row=>row.id===item.id).length>1&&<ChoiceField label="Revision history" value={revisionKey(item)} options={(items??[]).filter(row=>row.id===item.id).map(row=>({value:revisionKey(row),label:row.revision}))} disabled={outsidePartyDisabled||!!loadError} onChange={key=>{setSelectedKey(key);setQuery("");setPartyOpen(false)}}/>}{item.summary&&<p>{shortText(item.summary)}</p>}{detail&&<ul className="sc-v18-metadata"><li><Glyph name="book"/>{detail.chapters.length} chapters</li><li><Glyph name="map"/>{detail.maps?.length??0} maps</li></ul>}            <div className="sc-actions sc-a-package-actions">
              <Button variant="primary" icon="play" disabled={!liveReady||outsidePartyDisabled||!!loadError||hostBusy||launch.mode==="entry"&&launch.state.state==="incompatible"} onClick={()=>startLive(item)}>Play</Button>
              <Button aria-label="Open reader" icon="book" disabled={outsidePartyDisabled || !!loadError} onClick={() => onNavigate(readerRoute(item))}>Reader</Button><Button className="sc-quiet" aria-label="Choose party" disabled={!repository||outsidePartyDisabled} aria-expanded={partyOpen&&partyAdventure===revisionKey(item)} onClick={()=>chooseParty(item)}>Party</Button>
              <details className="sc-library-more"><summary aria-label="More adventure actions">⋯</summary><div className="sc-actions"><IconButton label="Update adventure" icon="upload" disabled={outsidePartyDisabled||!!loadError} onClick={()=>chooseUpdate(item)}/><IconButton label="Reference" icon="reference" disabled={outsidePartyDisabled || !!loadError} onClick={() => onNavigate(referenceRoute(item))}/>
              <IconButton label="Export adventure" icon="download" disabled={disabled || cooldown || !!loadError} onClick={() => exportRevision(item)}/>
              <IconButton label="Delete revision" variant="danger" icon="trash" disabled={outsidePartyDisabled || !!loadError} onClick={() => setConfirmation({ kind: "remove", revision: item })}/>
            </div></details></div>
</div></section>})()}
    </div>
    {updatePreview&&<ConfirmDialog title="Update adventure" confirmLabel={updatePreview.existing?"Select revision":"Import revision"} pending={pending} onCancel={()=>setUpdatePreview(null)} onConfirm={applyUpdate}>
      <p><strong>{updatePreview.candidate.title}</strong></p><p className="sc-meta">{updatePreview.source.revision} → {updatePreview.candidate.revision}</p>
      <table><thead><tr><th>Content</th><th>Added</th><th>Changed</th><th>Removed</th></tr></thead><tbody>{updatePreview.changes.map(({label,count})=><tr key={label}><th>{label}</th><td>{count.added}</td><td>{count.changed}</td><td>{count.removed}</td></tr>)}</tbody></table>
      {updatePreview.metadataChanged&&<p className="sc-meta">Adventure metadata, ordering or interactions changed.</p>}
      {!updatePreview.existing&&repository&&<label><input type="checkbox" checked={copyParty} disabled={pending} onChange={event=>setCopyParty(event.currentTarget.checked)}/> Copy saved party setup to the new revision</label>}
      <p>Previous revisions are kept. Existing live sessions stay on their original revision; this does not migrate live progress.</p>
    </ConfirmDialog>}
    {confirmation && <ConfirmDialog title="Delete revision?"
      confirmLabel="Delete revision"
      pending={pending} onCancel={() => setConfirmation(null)} onConfirm={confirm}>
      <div className="sc-delete-context">
        <div className="sc-confirm-target"><strong className="sc-confirm-title" title={confirmation.revision.title}>{confirmation.revision.title}</strong>
          <p className="sc-meta">{confirmation.revision.revision}</p></div>
        <p>This removes this revision and its reading history. It cannot be undone without a backup.</p>
      </div>
    </ConfirmDialog>}
  </div>;
}
