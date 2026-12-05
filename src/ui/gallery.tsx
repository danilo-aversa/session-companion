import { useState } from "react";
import { Brand, Button, ConfirmDialog, DraftingField, EmptyState, FileInput, IconButton, Nav, Status, type Theme } from "./index";
import "./styles.css";

export function ComponentGallery() {
  const [theme, setTheme] = useState<Theme>("light");
  const [section, setSection] = useState("components");
  const [message, setMessage] = useState("No action yet.");
  const [dialog, setDialog] = useState(false);
  if (!import.meta.env.DEV) return null;
  return <div className="sc-theme" data-theme={theme}>
    <DraftingField/>
    <header className="sc-header"><div className="sc-header-inner">
      <Brand title="Component gallery" subtitle="Development only"/>
      <Nav items={[{ id: "components", label: "Components" }, { id: "states", label: "States" }]} current={section} onNavigate={setSection}/>
    </div></header>
    <main className="sc-main">
      <div className="sc-page-heading"><h1>{section === "components" ? "Production primitives" : "Feedback states"}</h1>
        <Button onClick={() => setTheme(theme === "light" ? "dark" : "light")}>Switch to {theme === "light" ? "Slate" : "Paper"}</Button>
      </div>
      <Status>{message}</Status>
      {section === "components" ? <div className="sc-gallery-grid">
        <section className="sc-panel"><h2>Actions</h2>
          <Button variant="primary" icon="spark" onClick={() => setMessage("Primary action executed.")}>Primary</Button>
          <Button onClick={() => setMessage("Secondary action executed.")}>Secondary</Button>
          <Button variant="danger" icon="warning" onClick={() => setDialog(true)}>Open confirmation</Button>
          <Button disabled>Unavailable action</Button>
          <IconButton label="Export sample" icon="download" onClick={() => setMessage("Sample icon action executed.")}/>
        </section>
        <section className="sc-panel"><h2>File input</h2>
          <FileInput label="Select a synthetic JSON file" description="Demonstration only; no library writes." onFile={file => setMessage(`Selected ${file.name} (${file.size} bytes). No data imported.`)} />
          <FileInput label="Disabled file input" disabled onFile={() => undefined}/>
        </section>
      </div> : <div className="sc-gallery-grid">
        <Status tone="info">Opening local library…</Status>
        <Status tone="success">Synthetic action completed.</Status>
        <Status tone="error">Synthetic validation error.</Status>
        <EmptyState title="Empty library"><p>Import a valid manifest to get started.</p></EmptyState>
      </div>}
    </main>
    {dialog && <ConfirmDialog title="Confirm sample action?" confirmLabel="Confirm" onCancel={() => setDialog(false)}
      onConfirm={() => { setDialog(false); setMessage("Sample confirmation executed."); }}>
      <p>This demonstration changes only gallery state.</p>
    </ConfirmDialog>}
  </div>;
}
