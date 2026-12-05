import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { Route } from "../app/router";
import type { LibraryStore } from "../data/library";
import { BACKUP_BYTES, MANIFEST_BYTES, readJsonFile, type AdventureManifest } from "../domain/manifest";
import { Brand, Button, ConfirmDialog, DraftingField, EmptyState, FileInput, IconButton, Nav, Status, type Theme } from "../ui";
import { errorText, previewSummary } from "../ui/presentation";
import "../ui/styles.css";

export interface WorkspaceProps {
  store: LibraryStore | null;
  storageError: string | null;
  route: Route;
  onNavigate: (route: Route) => void;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  offlineReady?: boolean;
  preferenceWarning?: string | null;
  onOpenNative?: () => void;
}
type Notice = { tone: "info" | "success" | "error"; message: string };
type PendingConfirmation = { kind: "delete"; snapshot: AdventureManifest } | { kind: "restore"; file: File };
// Keep deliberate backup requests below browser burst-download protection.
const EXPORT_COOLDOWN_MS = 1100;
const navItems = [{ id: "library", label: "Library", icon: "library" }, { id: "settings", label: "Preferences", icon: "settings", iconOnly: true }] as const;
function AdventureSummary({ summary }: { summary: string }) {
  const [expanded, setExpanded] = useState(false);
  const contentId = useId();
  const preview = useMemo(() => previewSummary(summary), [summary]);
  return <div className="sc-summary-block">
    {preview.truncated && <div className="sc-summary-actions">
      <div><Button aria-expanded={expanded} aria-controls={contentId} onClick={() => setExpanded(value => !value)}>{expanded ? "Collapse summary" : "Show full summary"}</Button></div>
      {!expanded && <p className="sc-meta">Preview · 4,096 characters. Full summary preserved.</p>}
    </div>}
    <div id={contentId} className={preview.truncated ? "sc-summary-scroll" : undefined}
      role={preview.truncated ? "region" : undefined}
      aria-label={preview.truncated ? (expanded ? "Full summary" : "Summary preview") : undefined}
      tabIndex={preview.truncated ? 0 : undefined}>
      <p className="sc-summary">{summary ? (expanded ? summary : preview.text) : "No summary provided."}</p>
    </div>
  </div>;
}
function downloadBackup(text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "session-companion-backup.json";
  document.body.append(anchor);
  try { anchor.click(); } finally {
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function Workspace({ store, storageError, route, onNavigate, theme, onThemeChange, offlineReady, preferenceWarning, onOpenNative }: WorkspaceProps) {
  const [items, setItems] = useState<AdventureManifest[] | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [reading, setReading] = useState(false);
  const [exportCoolingDown, setExportCoolingDown] = useState(false);
  const exportCooldown = useRef<number | null>(null);
  useEffect(() => () => {
    if (exportCooldown.current !== null) window.clearTimeout(exportCooldown.current);
  }, []);
  const [confirmation, setConfirmation] = useState<PendingConfirmation | null>(null);
  const active = useRef(false);
  const currentStore = useRef(store);
  const requestId = useRef(0);
  const currentRoute = useRef(route);
  const heading = useRef<HTMLHeadingElement>(null);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const previousPage = useRef(route.page);
  currentRoute.current = route;
  currentStore.current = store;

  async function refresh(target: LibraryStore): Promise<AdventureManifest[] | undefined> {
    const id = ++requestId.current;
    setReading(true);
    try {
      const result = await target.list();
      if (currentStore.current === target && id === requestId.current) {
        setItems(result); setListError(null);
        return result;
      }
    } catch (error) {
      if (currentStore.current === target && id === requestId.current) setListError(errorText(error));
    } finally {
      if (currentStore.current === target && id === requestId.current) setReading(false);
    }
  }

  useEffect(() => {
    setItems(null); setListError(null); setReading(false);
    if (store) void refresh(store);
    return () => { requestId.current++; };
  }, [store]);

  useEffect(() => {
    if (previousPage.current !== route.page) heading.current?.focus();
    previousPage.current = route.page;
  }, [route.page]);

  async function perform(action: (target: LibraryStore) => Promise<void>) {
    if (!store || active.current) return;
    active.current = true; setPending(true); setNotice(null);
    try { await action(store); }
    catch (error) { setNotice({ tone: "error", message: errorText(error) }); }
    finally { active.current = false; setPending(false); setConfirmation(null); }
  }
  function importFile(file: File) {
    void perform(async target => {
      const result = await target.importManifest(await readJsonFile(file, MANIFEST_BYTES));
      setNotice({ tone: "success", message: "Adventure imported." });
      await refresh(target);
      onNavigate({ page: "detail", id: result.id });
    });
  }
  function exportFile() {
    if (exportCooldown.current !== null) return;
    void perform(async target => {
      downloadBackup(await target.exportBackup());
      setExportCoolingDown(true);
      exportCooldown.current = window.setTimeout(() => {
        exportCooldown.current = null;
        setExportCoolingDown(false);
      }, EXPORT_COOLDOWN_MS);
      setNotice({ tone: "info", message: "Backup download requested. Check your downloads." });
    });
  }
  function confirm() {
    if (!confirmation) return;
    const choice = confirmation;
    void perform(async target => {
      if (choice.kind === "delete") {
        const snapshot = choice.snapshot;
        let deleted = false;
        try {
          // The store compares the confirmed snapshot in the same write transaction.
          await target.remove(snapshot.id, snapshot);
          deleted = true;
          setNotice({ tone: "success", message: "Adventure deleted." });
        } finally {
          // Conflict or failure must not leave the visible list falsely current.
          const latest = await refresh(target);
          if (currentRoute.current.page === "detail" && currentRoute.current.id === snapshot.id &&
              (deleted || (latest !== undefined && !latest.some(item => item.id === snapshot.id)))) {
            onNavigate({ page: "library" });
          }
        }
        return;
      }
      await target.restoreBackup(await readJsonFile(choice.file, BACKUP_BYTES));
      setNotice({ tone: "success", message: "Local library restored from backup." });
      await refresh(target);
    });
  }
  const available = !!store && !storageError;
  const disabled = !available || pending || reading;
  const busy = pending || reading || (!storageError && (!store || (items === null && !listError)));
  const selected = route.page === "detail" ? items?.find(item => item.id === route.id) : undefined;
  const selectedId = selected?.id;
  useEffect(() => {
    if (selectedId) detailHeading.current?.focus();
  }, [selectedId]);
  const settings = route.page === "settings";
  const showError = storageError ?? listError;

  return <div className="sc-theme" data-theme={theme}>
    <DraftingField/>
    <header className="sc-header"><div className="sc-header-inner">
      <Brand title="Session Companion"/>
      <Nav items={navItems} current={settings ? "settings" : "library"} disabled={pending}
        onNavigate={id => { setNotice(null); onNavigate({ page: id === "settings" ? "settings" : "library" }); }} />
    </div></header>
    <main className="sc-main" aria-busy={busy}>
      <div className="sc-page-heading">
        <h1 ref={heading} tabIndex={-1}>{settings ? "Preferences" : "Library"}</h1>
        {!settings && (onOpenNative ? <div className="sc-actions sc-a-legacy-actions"><Button variant="primary" icon="book" disabled={pending} onClick={onOpenNative}>Adventures</Button><IconButton label="Export backup" icon="download" onClick={exportFile} disabled={disabled || exportCoolingDown}/></div> : <IconButton label="Export backup" icon="download" onClick={exportFile} disabled={disabled || exportCoolingDown}/>)}
      </div>
      {preferenceWarning && <Status>{preferenceWarning}</Status>}
      {notice && notice.tone !== "error" && <Status tone={notice.tone}>{notice.message}</Status>}
      {(notice?.tone === "error" || showError) && <Status tone="error">
        {notice?.tone === "error" && <p>{notice.message}</p>}
        {showError && <p>{showError}</p>}
      </Status>}
      {!showError && (!store || items === null) && <Status>Opening local library…</Status>}
      {pending && <Status>Working with local storage…</Status>}
      {storageError && <section className="sc-recovery" aria-label="Storage recovery">
        <p>Local storage could not be opened. Check browser permissions, then reload. This action does not reset or delete your library.</p>
        <div><Button onClick={() => window.location.reload()}>Retry storage connection</Button></div>
      </section>}
      {listError && available && <section className="sc-recovery" aria-label="Library recovery">
        <p>{items ? "The visible list may be out of date. Reload the library before deleting an adventure." : "The library could not be read. Retry without deleting or resetting any data."}</p>
        <div><Button disabled={pending || reading} onClick={() => { if (store) void refresh(store); }}>Retry library load</Button></div>
      </section>}
      {settings ? <div className="sc-settings">
        <section className="sc-panel" aria-label="Appearance">
          <h2>Appearance</h2>
          <div className="sc-actions sc-theme-options">
            <Button className="sc-theme-choice sc-theme-choice--light" aria-pressed={theme === "light"} variant={theme === "light" ? "primary" : "secondary"} onClick={() => onThemeChange("light")}>Paper · Light</Button>
            <Button className="sc-theme-choice sc-theme-choice--dark" aria-pressed={theme === "dark"} variant={theme === "dark" ? "primary" : "secondary"} onClick={() => onThemeChange("dark")}>Slate · Dark</Button>
          </div>
        </section>
        <section className="sc-panel" aria-label="Backup and restore">
          <h2>Backup and restore</h2>
          <div><Button variant="primary" icon="download" onClick={exportFile} disabled={disabled || exportCoolingDown}>Export backup</Button></div>
          <hr className="sc-rule"/>
          <FileInput label="Restore backup (JSON)" description="Up to 16 MiB · Replaces the entire library. Export a backup first." disabled={disabled} onFile={file => setConfirmation({ kind: "restore", file })} />
        </section>
      </div> : <div className={`sc-workspace${items?.length === 0 && route.page === "library" && !listError ? " sc-workspace--empty" : ""}`}>
        <div className="sc-stack sc-sidebar">
          <section className="sc-import" aria-label="Import adventure">
            <h2>Import adventure</h2>
            <FileInput compact label="Adventure manifest (JSON)" description="JSON v1 · Up to 1 MiB · Unique ID" disabled={disabled} onFile={importFile} />
          </section>
          <section className="sc-library" aria-label="Adventures">
            <div className="sc-panel-heading"><h2>Adventures</h2>{items !== null && <span className="sc-count" aria-label={`${items.length} ${items.length === 1 ? "item" : "items"}`}>{items.length}</span>}</div>
            {items?.length === 0 && !listError && <p className="sc-meta">Your library is empty.</p>}
            {items && items.length > 0 && <ul className="sc-list">
              {items.map(item => <li key={item.id}><Button className="sc-list-item" disabled={pending}
                aria-current={selected?.id === item.id ? "true" : undefined}
                onClick={() => onNavigate({ page: "detail", id: item.id })}>
                <span className="sc-list-title" title={item.title}>{item.title}</span><span className="sc-meta">{item.id}</span>
              </Button></li>)}
            </ul>}
          </section>
        </div>
        {selected ? <article className="sc-panel sc-detail" aria-label="Adventure detail">
            <div className="sc-detail-heading">
              <h2 ref={detailHeading} tabIndex={-1}>{selected.title}</h2>
              <p className="sc-meta">ID: {selected.id}</p>
              <IconButton label="Delete adventure" variant="danger" icon="trash" disabled={disabled || !!listError}
                onClick={() => setConfirmation({ kind: "delete", snapshot: selected })}/>
            </div>
            <hr className="sc-rule"/><h3>Summary</h3>
            <AdventureSummary key={selected.id} summary={selected.summary} />
          </article> : items !== null && !listError && (route.page === "detail" || items.length > 0) && <EmptyState title={route.page === "detail" ? "Adventure not found" : "Select an adventure"}>
            {route.page === "detail" && <p>This adventure is no longer in the local library.</p>}
          </EmptyState>}
      </div>}
      <footer className="sc-footer"><span>Browser data may be cleared · Keep a backup.</span>{offlineReady !== undefined && <span>{offlineReady ? "Offline assets ready" : "Offline readiness not confirmed"}</span>}</footer>
    </main>
    {confirmation && <ConfirmDialog title={confirmation.kind === "delete" ? "Delete adventure?" : "Replace local library?"}
      confirmLabel={confirmation.kind === "delete" ? "Delete adventure" : "Restore backup"}
      pending={pending} onCancel={() => setConfirmation(null)} onConfirm={confirm}>
      {confirmation.kind === "delete" ? <div className="sc-delete-context">
        <div className="sc-confirm-target">
          <strong className="sc-confirm-title" title={confirmation.snapshot.title}>{confirmation.snapshot.title}</strong>
          <p className="sc-meta">ID: {confirmation.snapshot.id}</p>
        </div>
        <p>This cannot be undone without a backup.</p>
      </div>
        : <p>Restore <strong>{confirmation.file.name}</strong>? This replaces every existing adventure after successful validation.</p>}
    </ConfirmDialog>}
  </div>;
}
