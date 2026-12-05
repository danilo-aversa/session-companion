import { useEffect, useRef, useState } from "react";
import { LIMITS, PackageError, revisionKey, type Diagnostic, type NativeStore, type RevisionSummary } from "../domain/adventure/contracts";
import type { NativeRoute } from "../app/native-router";
import { Button, ChoiceField, ConfirmDialog, EmptyState, FileInput, IconButton, SearchField, Status, requestDownload } from "../ui";
import { errorText } from "../ui/presentation";
import { useMasterRepository } from "../app/master-storage";
import { configuredSignaling } from "../data/lan-signaling";
import { startBrowserSessionFromRevision } from "../data/browser-host";
import { navigateLive } from "../app/live-router";
import {readPartyRoster} from "./session-tools/party-roster";
import type {CharacterSummary} from "../domain/character/contracts";
import {LIVE_LIMITS} from "../domain/live/contracts";
import { downloadBlob, readerRoute, referenceRoute, shortText } from "./adventure-presentation";

type Notice = { tone: "info" | "success" | "error"; message: string; diagnostic?: Diagnostic };
type PartyChoice=CharacterSummary&{sessionId?:string;expectedVersion?:number;savedHP?:number};
type Confirmation = { kind: "remove"; revision: RevisionSummary } | { kind: "restore"; file: File };
const fileLimit = (file: File, max: number) => {
  if (file.size > max) throw new Error("File exceeds the " + Math.floor(max / (1024 * 1024)) + " MiB limit.");
};
function errorNotice(error: unknown, message: string): Notice {
  return error instanceof PackageError
    ? { tone: "error", message, diagnostic: error.diagnostic }
    : { tone: "error", message: errorText(error) };
}
function bytesLabel(bytes: number) {
  return bytes >= 1024 * 1024 ? (bytes / (1024 * 1024)).toFixed(1) + " MiB" : Math.max(1, Math.ceil(bytes / 1024)) + " KiB";
}

export function NativeLibrary({ store, onNavigate, onActivity }: { store: NativeStore; onNavigate: (route: NativeRoute) => void; onActivity: (busy: boolean, mutating: boolean) => void }) {
  const repository=useMasterRepository();
  const [partyOpen,setPartyOpen]=useState(false),[partyRows,setPartyRows]=useState<PartyChoice[]|null>(null),[partyError,setPartyError]=useState<string|null>(null),[party,setParty]=useState<PartyChoice[]>([]),[partyScope,setPartyScope]=useState(""),[partyScopes,setPartyScopes]=useState<string[]>([]),[launchUncertain,setLaunchUncertain]=useState(false);
  const [items, setItems] = useState<RevisionSummary[] | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reading, setReading] = useState(true);
  const [pending, setPending] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [query, setQuery] = useState("");
  const [cooldown, setCooldown] = useState(false);
  const life = useRef(0);
  const request = useRef(0);
  const active = useRef(false);
  const downloadTimer = useRef<number | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  let endpoint=false;try{endpoint=!!configuredSignaling();}catch{/* invalid build configuration */}
  const liveReady=!!repository;
  useEffect(()=>{
    if(!partyOpen||!repository)return;
    let alive=true;setPartyRows(null);setPartyError(null);
    void (async()=>{const {openCharacterStore}=await import("../data/character-store");const archive=await openCharacterStore(repository);try{const summaries=await archive.list();const scopes=new Set<string>();for(const row of summaries)for(const saved of await archive.listSessions({id:row.id,revision:row.revision}))scopes.add(saved.sessionId);const rows:PartyChoice[]=partyScope?(await readPartyRoster(archive,partyScope)).flatMap(({key,state})=>{const row=summaries.find(c=>c.id===key.id&&c.revision===key.revision&&c.digest===state.digest);return row?[{...row,sessionId:partyScope,expectedVersion:state.version,savedHP:state.hp.current}]:[];}):summaries;if(alive){setPartyScopes([...scopes].sort());setPartyRows(rows);setParty(old=>old.filter(c=>rows.some(row=>row.id===c.id&&row.revision===c.revision&&row.digest===c.digest&&row.sessionId===c.sessionId&&row.expectedVersion===c.expectedVersion)));}}finally{archive.close();}})().catch(()=>{if(alive)setPartyError("Character archive could not be read. Close and reopen the selection.");});
    return()=>{alive=false;};
  },[partyOpen,repository,partyScope]);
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
    setItems(null); setLoadError(null); setNotice(null); setPending(false); setCooldown(false); active.current = false;
    void refresh(generation);
    heading.current?.focus();
    return () => {
      life.current++;
      if (downloadTimer.current !== null) window.clearTimeout(downloadTimer.current);
      downloadTimer.current = null;
    };
    // Refresh follows the actual store lifecycle, not each render.
  }, [store]);

  useEffect(() => { onActivity(pending || reading || (items === null && !loadError), pending); }, [pending, reading, items, loadError, onActivity]);

  async function perform(message: string, action: (generation: number) => Promise<void>) {
    if (active.current || reading || items === null || loadError) return;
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
    if(!liveReady||launchUncertain||active.current||partyOpen&&!partyRows)return;
    void perform("Live session launch could not be confirmed.",async generation=>{
      try{
        const result=await startBrowserSessionFromRevision({adventure:{id:item.id,revision:item.revision,digest:item.digest},characters:party.map(c=>({id:c.id,revision:c.revision,digest:c.digest,...(c.sessionId?{sessionId:c.sessionId,expectedVersion:c.expectedVersion!}:{})}))});
        if(life.current===generation)navigateLive({page:"live-session",sessionId:result.id});
      }catch(e){if(life.current===generation)setLaunchUncertain(true);throw e;}
    });
  }
  function importPackage(file: File) {
    void perform("Adventure import rejected.", async generation => {
      fileLimit(file, LIMITS.archive);
      const result = await store.importPackage(file);
      if (life.current !== generation) return;
      setNotice({ tone: "success", message: result.status === "unchanged" ? "This exact revision is already in your library." : "Adventure package imported." });
      await refresh(generation);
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
  function exportBackup() {
    if (downloadTimer.current !== null) return;
    void perform("Native backup export failed.", async generation => {
      download(await store.exportBackup(), "session-companion-native.scbackup", generation);
    });
  }
  function confirm() {
    if (!confirmation) return;
    const choice = confirmation;
    void perform(choice.kind === "remove" ? "Revision deletion failed." : "Native backup restore rejected.", async generation => {
      try {
        if (choice.kind === "remove") {
          await store.remove(choice.revision, choice.revision.digest);
          if (life.current === generation) setNotice({ tone: "success", message: "Revision deleted." });
        } else {
          fileLimit(choice.file, LIMITS.backup);
          await store.restoreBackup(choice.file);
          if (life.current === generation) setNotice({ tone: "success", message: "Native library restored." });
        }
      } finally {
        if (life.current === generation) await refresh(generation);
      }
    });
  }
  const disabled = pending || reading || items === null;
  const filtered = (items ?? []).filter(item =>
    (item.title + "\n" + item.id + "\n" + item.revision).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return <div className="sc-a-shell" aria-busy={disabled}>
    <div className="sc-a-heading"><h1 ref={heading} tabIndex={-1}>Library</h1>
      <IconButton label="Export native backup" icon="download" disabled={disabled || cooldown || !!loadError} onClick={exportBackup}/>
    </div>
    {notice && <Status tone={notice.tone}>
      <p>{notice.message}</p>
      {notice.diagnostic && <div className="sc-a-diagnostic">
        <p><strong>{notice.diagnostic.code}</strong> · {notice.diagnostic.path}{notice.diagnostic.line !== undefined ? ":" + notice.diagnostic.line : ""}</p>
        <p>{notice.diagnostic.message}</p>
      </div>}
    </Status>}
    {loadError && <Status tone="error"><p>{loadError}</p><Button disabled={pending || reading} onClick={() => void refresh()}>Retry library load</Button></Status>}
    {items === null && !loadError && <Status>Opening native library…</Status>}
    {pending && <Status>Working with local storage…</Status>}
    <div className="sc-a-library-layout">
      <section className="sc-panel sc-a-library-import" aria-label="Import adventure package">
        <h2>Import adventure</h2>
        <FileInput label="Adventure package (.scadventure)" accept=".scadventure,application/zip" compact
          description={pending?"Import or storage operation in progress.":reading||items===null?"Opening library. Wait until the file picker is enabled.":"Native package · Up to 32 MiB"} disabled={disabled || !!loadError} onFile={importPackage}/>
        <hr className="sc-rule"/>
        <h2>Native backup</h2>
        <FileInput label="Native backup (.scbackup)" accept=".scbackup,application/zip" description="Up to 72 MiB · Replaces native revisions and reading history."
          disabled={disabled || !!loadError} onFile={file => setConfirmation({ kind: "restore", file })}/>
        <p className="sc-meta">Legacy JSON manifests are backed up separately.</p>
      </section>
      <section className="sc-panel sc-a-library-collection" aria-label="Native adventures">
        <div className="sc-panel-heading"><h2>Adventure revisions</h2>{items && <span className="sc-count">{items.length} {items.length === 1 ? "revision" : "revisions"}</span>}</div>
        {items&&items.length>0&&<div className="sc-library-live">
          <div className="sc-panel-heading"><h3>Live session</h3><span className="sc-meta">{!repository?"Writable data directory required":!endpoint?"Local start available · guest invitations not configured":"Local start available · pairing checked on invitation"}</span></div>
          <div className="sc-actions"><Button icon="person" disabled={!liveReady||disabled||launchUncertain} aria-expanded={partyOpen} onClick={()=>setPartyOpen(v=>!v)}>{partyOpen?"Close character selection":"Choose characters"} · {party.length}</Button><Button disabled={pending} onClick={()=>navigateLive({page:"live-entry"})}>{launchUncertain?"Inspect saved sessions before retrying":"Open live sessions"}</Button></div>
          <p className="sc-meta">{launchUncertain?"Launch result not confirmed. Inspect saved sessions before starting another.":party.length?"Only the "+party.length+" selected character revisions will be shared.":"No characters selected. Start with an empty party or choose exact revisions."}</p>
          {partyOpen&&<section aria-label="Live character selection"><ChoiceField label="Character source" value={partyScope} disabled={disabled||!partyRows} options={[{value:"",label:"Archive · initial character state"},...partyScopes.map(value=>({value,label:"Saved session · "+value}))]} onChange={value=>{setParty([]);setPartyRows(null);setPartyScope(value);}}/>{partyError?<Status tone="error">{partyError}</Status>:!partyRows?<Status>Checking character archive…</Status>:partyRows.length?<div className="sc-library-party">{partyRows.map(c=><Button key={JSON.stringify([c.id,c.revision])} aria-pressed={party.some(row=>row.id===c.id&&row.revision===c.revision&&row.digest===c.digest)} disabled={disabled||party.length>=LIVE_LIMITS.characters&&!party.some(row=>row.id===c.id&&row.revision===c.revision)} onClick={()=>setParty(old=>old.some(row=>row.id===c.id&&row.revision===c.revision)?old.filter(row=>row.id!==c.id||row.revision!==c.revision):[...old,c])}>{c.name} · {c.revision}{c.savedHP!==undefined?" · HP "+c.savedHP:""}</Button>)}</div>:<p className="sc-meta">No saved character revisions.</p>}</section>}
        </div>}
        {items && items.length > 4 && <SearchField value={query} onChange={setQuery} label="Filter library"/>}
        {items?.length === 0 && !loadError && <EmptyState title="No adventure packages"/>}
        {items && items.length > 0 && !filtered.length && <p className="sc-meta">No matching revisions.</p>}
        {filtered.length > 0 && <ul className="sc-a-package-list">
          {filtered.map(item => <li key={revisionKey(item)} className="sc-a-package-row">
            <div className="sc-a-package-copy">
              <h3>{item.title}</h3>
              <p className="sc-meta">{item.id} / {item.revision} · {bytesLabel(item.bytes)}</p>
              {item.summary && <p>{shortText(item.summary)}</p>}
            </div>
            <div className="sc-actions sc-a-package-actions">
              <Button variant="primary" icon="book" disabled={disabled || !!loadError} onClick={() => onNavigate(readerRoute(item))}>Open reader</Button>
              <Button icon="project" disabled={!liveReady||disabled||!!loadError||launchUncertain||partyOpen&&!partyRows} onClick={()=>startLive(item)}>Start live session</Button>
              <IconButton label="Reference" icon="reference" disabled={disabled || !!loadError} onClick={() => onNavigate(referenceRoute(item))}/>
              <IconButton label="Export adventure" icon="download" disabled={disabled || cooldown || !!loadError} onClick={() => exportRevision(item)}/>
              <IconButton label="Delete revision" variant="danger" icon="trash" disabled={disabled || !!loadError} onClick={() => setConfirmation({ kind: "remove", revision: item })}/>
            </div>
          </li>)}
        </ul>}
      </section>
    </div>
    {confirmation && <ConfirmDialog title={confirmation.kind === "remove" ? "Delete revision?" : "Replace native library?"}
      confirmLabel={confirmation.kind === "remove" ? "Delete revision" : "Restore native backup"}
      pending={pending} onCancel={() => setConfirmation(null)} onConfirm={confirm}>
      {confirmation.kind === "remove" ? <div className="sc-delete-context">
        <div className="sc-confirm-target"><strong className="sc-confirm-title" title={confirmation.revision.title}>{confirmation.revision.title}</strong>
          <p className="sc-meta">{confirmation.revision.id} / {confirmation.revision.revision}</p></div>
        <p>This removes this revision and its reading history. It cannot be undone without a backup.</p>
      </div> : <p>Restore <strong>{confirmation.file.name}</strong>? This replaces every native revision and its reader state after successful validation. Legacy manifests are unaffected.</p>}
    </ConfirmDialog>}
  </div>;
}
