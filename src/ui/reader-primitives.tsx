import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { Button, Field, IconButton } from "./primitives";
import { Glyph } from "./artwork";

/** Shared native text entry; callers own the value, validation and action semantics. */
export function TextInput({className="", ...props}: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`sc-a-input ${className}`.trim()}/>;
}

/** Presentation-only primitives; parsing, identity and persistence remain domain-owned. */
export function SearchField({ value, onChange, label = "Search adventure", disabled = false }: {
  value: string; onChange: (value: string) => void; label?: string; disabled?: boolean;
}) {
  return <Field label={label} compact><span className="sc-a-search"><Glyph name="search"/>
    <input type="search" className="sc-a-input" value={value} onChange={event => onChange(event.currentTarget.value)}
      placeholder={label} disabled={disabled}/>
  </span></Field>;
}

export function ChoiceField({ label, value, options, onChange, disabled = false }: {
  label: string; value: string; options: readonly { value: string; label: string }[];
  onChange: (value: string) => void; disabled?: boolean;
}) {
  return <Field label={label}><select className="sc-a-select" value={value} disabled={disabled}
    onChange={event => onChange(event.currentTarget.value)}>
    {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select></Field>;
}

/** Native link, only to a URL constructed by the application router. Never pass imported URLs. */
export function RouteLink({ href, children, current, onOpen }: { href: string; children: ReactNode; current?: "page" | "location"; onOpen?: () => void }) {
  // Reject arbitrary or external destinations at this boundary, even if a caller is incorrect.
  return href.startsWith("#/") && !Array.from(href).some(character => character.charCodeAt(0) <= 32)
    ? <a className="sc-a-link" href={href} aria-current={current} onClick={event => { if (onOpen && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); onOpen(); } }}>{children}</a>
    : <span>{children}</span>;
}

/** Explicit internal navigation action within prose; no imported href is interpreted. */
export function ReferenceLink({ children, onOpen, label }: { children: ReactNode; onOpen: () => void; label?: string }) {
  return <button type="button" className="sc-a-inline-ref" onClick={onOpen} aria-label={label}>{children}</button>;
}

export function Disclosure({ label, children, open, onToggle, disabled=false }: {
  label: string; children: ReactNode; open: boolean; onToggle: () => void; disabled?:boolean;
}) {
  const id = useId();
  return <section className="sc-a-disclosure">
    <Button className="sc-a-disclosure-button" aria-expanded={open} aria-controls={id} disabled={disabled} onClick={onToggle}>
      {label}<Glyph name="chevron"/>
    </Button>
    <div id={id} hidden={!open}>{children}</div>
  </section>;
}

export function ReadingToolbar({ bookmarked, onBookmark, onPrevious, onNext, onReference, onSearch, bookmarkPending = false }: {
  bookmarked: boolean; onBookmark: () => void; onPrevious?: (() => void) | undefined; onNext?: (() => void) | undefined;
  onReference: () => void; onSearch: () => void; bookmarkPending?: boolean;
}) {
  return <div className="sc-a-toolbar" role="group" aria-label="Reader actions">
    <IconButton label="Search adventure" icon="search" onClick={onSearch}/>
    <IconButton label="Open reference panel" icon="reference" onClick={onReference}/>
    <IconButton label={bookmarked ? "Remove bookmark" : "Add bookmark"} icon="bookmark" aria-pressed={bookmarked} disabled={bookmarkPending} onClick={onBookmark}/>
    <span className="sc-a-toolbar-divider" aria-hidden="true"/>
    <IconButton label="Previous section" icon="back" disabled={!onPrevious} onClick={onPrevious}/>
    <IconButton label="Next section" icon="next" disabled={!onNext} onClick={onNext}/>
  </div>;
}

export function ReadingSection({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return <section className="sc-a-reading-section" id={id}><h2 tabIndex={-1}>{title}</h2><div className="sc-a-prose">{children}</div></section>;
}

export type SemanticKind = "read-aloud" | "dm-note" | "check" | "encounter" | "secret" | "handout";
const semanticLabels: Record<SemanticKind, string> = {
  "read-aloud": "Read aloud", "dm-note": "DM note", check: "Check", encounter: "Encounter", secret: "Secret", handout: "Handout"
};
export function SemanticBlock({ kind, privateContent, title, children }: {
  kind: SemanticKind; privateContent: boolean; title?: string; children: ReactNode;
}) {
  const id = useId();
  return <section className={`sc-a-semantic sc-a-semantic--${kind}`} aria-labelledby={id}>
    <div className="sc-a-semantic-heading"><span id={id}>{semanticLabels[kind]}{title ? " · " + title : ""}</span>
      {privateContent && <span className="sc-a-private">DM only</span>}</div>
    <div className="sc-a-prose">{children}</div>
  </section>;
}

export function ScrollTable({ label, children }: { label: string; children: ReactNode }) {
  return <div className="sc-a-table-scroll" role="region" aria-label={label} tabIndex={0}>{children}</div>;
}

export function ReferencePanel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const id = useId();
  return <aside className="sc-a-reference-panel" aria-labelledby={id}>
    <div className="sc-a-panel-heading"><h2 id={id}>{title}</h2><IconButton label="Close reference panel" icon="close" onClick={onClose}/></div>
    {children}
  </aside>;
}

/** A file already validated and serialized by the store. No imported filename is used as a URL. */
export function requestDownload(bytes: Blob, filename: string) {
  const url = URL.createObjectURL(bytes);
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename.replace(/[^A-Za-z0-9._-]/g, "_");
  document.body.append(anchor);
  try { anchor.click(); } finally { anchor.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
