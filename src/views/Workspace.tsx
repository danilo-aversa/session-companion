import { useEffect, useRef, useState } from "react";
import type { Route } from "../app/router";
import type { LibraryStore } from "../data/library";
import { BACKUP_BYTES, MANIFEST_BYTES, type AdventureManifest } from "../domain/manifest";
import { Button, ConfirmDialog, EmptyState, FileInput, Nav, Status, type Theme } from "../ui";
import "../ui/styles.css";

export interface WorkspaceProps {
  store: LibraryStore | null;
  storageError: string | null;
  route: Route;
  onNavigate: (route: Route) => void;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
}
type Notice = { tone: "info" | "success" | "error"; message: string };
type PendingConfirmation = { kind: "delete"; id: string; title: string } | { kind: "restore"; file: File };
const navItems = [{ id: "library", label: "Library" }, { id: "settings", label: "Preferences" }] as const;
const errorText = (error: unknown) => error instanceof Error ? error.message : "Unexpected local storage error";
async function readFile(file: File, max: number): Promise<string> {
  if (file.size > max) throw new Error(`File exceeds size limit (${max / 1048576} MiB)`);
  return file.text();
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

export function Workspace({ store, storageError, route, onNavigate, theme, onThemeChange }: WorkspaceProps) {
  const [items, setItems] = useState<AdventureManifest[] | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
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

  async function refresh(target: LibraryStore) {
    const id = ++requestId.current;
    try {
      const result = await target.list();
      if (currentStore.current === target && id === requestId.current) { setItems(result); setListError(null); }
    } catch (error) {
      if (currentStore.current === target && id === requestId.current) setListError(errorText(error));
    }
  }

  useEffect(() => {
    setItems(null); setListError(null);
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
      const result = await target.importManifest(await readFile(file, MANIFEST_BYTES));
      setNotice({ tone: "success", message: `Imported: ${result.title}` });
      await refresh(target);
      onNavigate({ page: "detail", id: result.id });
    });
  }
  function exportFile() {
    void perform(async target => {
      downloadBackup(await target.exportBackup());
      setNotice({ tone: "success", message: "Backup download requested. Keep the downloaded file in a safe location." });
    });
  }
  function confirm() {
    if (!confirmation) return;
    const choice = confirmation;
    void perform(async target => {
      if (choice.kind === "delete") {
        await target.remove(choice.id);
        setNotice({ tone: "success", message: `Deleted: ${choice.title}` });
        if (currentRoute.current.page === "detail" && currentRoute.current.id === choice.id) onNavigate({ page: "library" });
      } else {
        await target.restoreBackup(await readFile(choice.file, BACKUP_BYTES));
        setNotice({ tone: "success", message: "Local library restored from backup." });
      }
      await refresh(target);
    });
  }
  const available = !!store && !storageError;
  const disabled = !available || pending;
  const selected = route.page === "detail" ? items?.find(item => item.id === route.id) : undefined;
  const selectedId = selected?.id;
  useEffect(() => {
    if (selectedId) detailHeading.current?.focus();
  }, [selectedId]);
  const settings = route.page === "settings";
  const showError = storageError ?? listError;

  return <div className="sc-theme" data-theme={theme}>
    <header className="sc-header"><div className="sc-header-inner">
      <div className="sc-brand">Session Companion<span>Local workspace</span></div>
      <Nav items={navItems} current={settings ? "settings" : "library"} disabled={pending}
        onNavigate={id => { setNotice(null); onNavigate({ page: id === "settings" ? "settings" : "library" }); }} />
    </div></header>
    <main className="sc-main" aria-busy={pending || (!storageError && (!store || (items === null && !listError)))}>
      <div className="sc-page-heading"><div>
        <p className="sc-eyebrow">{settings ? "Workspace / Settings" : "Workspace / Adventures"}</p>
        <h1 ref={heading} tabIndex={-1}>{settings ? "Preferences" : "Library"}</h1>
        <p className="sc-intro">{settings ? "Manage the appearance and portable backups of this browser workspace." : "Import and inspect local adventures. Keep a portable backup of your preparation."}</p>
      </div>{!settings && <Button onClick={exportFile} disabled={disabled}>Export backup</Button>}</div>
      {notice && <Status tone={notice.tone}>{notice.message}</Status>}
      {showError && <Status tone="error">{showError}</Status>}
      {!showError && (!store || items === null) && <Status>Opening local library…</Status>}
      {pending && <Status>Working with local storage…</Status>}
      {listError && available && <div><Button disabled={pending} onClick={() => { if (store) void refresh(store); }}>Retry library load</Button></div>}
      {settings ? <div className="sc-settings">
        <section className="sc-panel" aria-label="Appearance">
          <h2>Appearance</h2><p className="sc-meta">Changes the application interface only.</p>
          <div className="sc-actions">
            <Button aria-pressed={theme === "light"} variant={theme === "light" ? "primary" : "secondary"} onClick={() => onThemeChange("light")}>Paper · Light</Button>
            <Button aria-pressed={theme === "dark"} variant={theme === "dark" ? "primary" : "secondary"} onClick={() => onThemeChange("dark")}>Slate · Dark</Button>
          </div>
        </section>
        <section className="sc-panel" aria-label="Backup and restore">
          <h2>Backup and restore</h2>
          <p>Export a portable JSON backup of all local adventures. Restoring replaces the entire library, not just matching adventures.</p>
          <div><Button variant="primary" onClick={exportFile} disabled={disabled}>Export backup</Button></div>
          <FileInput label="Restore backup (JSON)" disabled={disabled} onFile={file => setConfirmation({ kind: "restore", file })} />
          <p className="sc-meta">Maximum backup size: 16 MiB. Export your current library before restoring.</p>
        </section>
        <Status>Browser storage may be cleared or evicted. Keep backups outside the browser. No cloud synchronization is available in Foundation.</Status>
      </div> : <div className="sc-workspace">
        <div className="sc-stack">
          <section className="sc-panel" aria-label="Import adventure">
            <h2>Import adventure</h2>
            <FileInput label="Adventure manifest (JSON)" disabled={disabled} onFile={importFile} />
            <p className="sc-meta">Foundation v1 manifest · Up to 1 MiB · Duplicate IDs are rejected.</p>
          </section>
          <section className="sc-panel" aria-label="Adventures">
            <div className="sc-panel-heading"><h2>Adventures</h2>{items !== null && <span className="sc-count">{items.length} {items.length === 1 ? "item" : "items"}</span>}</div>
            {items?.length === 0 && !listError && <p className="sc-meta">Your library is empty.</p>}
            {items && items.length > 0 && <ul className="sc-list">
              {items.map(item => <li key={item.id}><Button className="sc-list-item" disabled={pending}
                aria-current={selected?.id === item.id ? "true" : undefined}
                onClick={() => onNavigate({ page: "detail", id: item.id })}>
                <span>{item.title}</span><span className="sc-meta">{item.id}</span>
              </Button></li>)}
            </ul>}
          </section>
        </div>
        <div className="sc-stack">
          {selected ? <article className="sc-panel" aria-label="Adventure detail">
            <p className="sc-eyebrow">Adventure / Manifest v{selected.schemaVersion}</p>
            <h2 ref={detailHeading} tabIndex={-1}>{selected.title}</h2><p className="sc-meta">ID: {selected.id}</p>
            <hr className="sc-rule" /><h3>Summary</h3>
            <p className="sc-summary">{selected.summary || "No summary provided."}</p>
            <hr className="sc-rule" />
            <div className="sc-actions"><Button disabled={disabled} variant="danger"
              onClick={() => setConfirmation({ kind: "delete", id: selected.id, title: selected.title })}>Delete adventure</Button></div>
          </article> : items !== null && !listError && <EmptyState title={route.page === "detail" ? "Adventure not found" : items.length ? "Select an adventure" : "Start your library"}>
            <p>{route.page === "detail" ? "This adventure is no longer in the local library." : items.length ? "Select an item to inspect its title and summary." : "Choose a versioned JSON manifest in the import panel. It will be validated and saved locally."}</p>
          </EmptyState>}
          <Status>Local browser storage is not a permanent archive. Export a backup before clearing site data.</Status>
        </div>
      </div>}
      <footer className="sc-footer">Foundation · Local adventure manifests and portable backups. Full Reader, maps, character sheets and live sessions are not available yet.</footer>
    </main>
    {confirmation && <ConfirmDialog title={confirmation.kind === "delete" ? "Delete adventure?" : "Replace local library?"}
      confirmLabel={confirmation.kind === "delete" ? "Delete adventure" : "Restore backup"}
      pending={pending} onCancel={() => setConfirmation(null)} onConfirm={confirm}>
      {confirmation.kind === "delete" ? <p>Delete <strong>{confirmation.title}</strong> from this browser? This cannot be undone without a backup.</p>
        : <p>Restore <strong>{confirmation.file.name}</strong>? This replaces every existing adventure after successful validation.</p>}
    </ConfirmDialog>}
  </div>;
}
