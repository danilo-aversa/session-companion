import type { ReactNode } from "react";

/** Software-owned decoration; never participates in an accessible name or interaction. */
export function Sigil({ className = "" }: { className?: string }) {
  return <svg className={`sc-sigil ${className}`} viewBox="0 0 64 64" fill="none" stroke="currentColor"
    strokeWidth="1.25" aria-hidden="true" focusable="false">
    <circle cx="32" cy="32" r="26" opacity=".65" />
    <circle cx="32" cy="32" r="20" strokeDasharray="1 3" opacity=".75" />
    <path d="M32 3v10M32 51v10M3 32h10M51 32h10M32 10 54 32 32 54 10 32Z" />
    <path d="M32 17 42 32 32 47 22 32Z M17 32h30M32 17v30" opacity=".7"/>
    <path d="m13 13 5 5m28 28 5 5m0-38-5 5M18 46l-5 5" opacity=".55"/>
    <circle cx="32" cy="32" r="3.25" className="sc-sigil-core" fill="currentColor" stroke="none"/>
    <circle cx="32" cy="6" r="1.5" fill="currentColor" stroke="none"/>
    <circle cx="58" cy="32" r="1.5" fill="currentColor" stroke="none"/>
    <circle cx="32" cy="58" r="1.5" fill="currentColor" stroke="none"/>
    <circle cx="6" cy="32" r="1.5" fill="currentColor" stroke="none"/>
  </svg>;
}

export type GlyphName = "library" | "settings" | "download" | "trash" | "info" | "check" | "warning" | "spark" | "file";
const glyphs: Record<GlyphName, ReactNode> = {
  library: <><path d="M4 5h4v14H4zM10 5h4v14h-4zM16 6l3-1 4 13-3 1z"/><path d="M4 15h4m2 0h4"/></>,
  settings: <><path d="M4 7h16M4 12h16M4 17h16"/><circle cx="8" cy="7" r="2" fill="var(--sc-icon-fill, currentColor)"/><circle cx="16" cy="12" r="2" fill="var(--sc-icon-fill, currentColor)"/><circle cx="10" cy="17" r="2" fill="var(--sc-icon-fill, currentColor)"/></>,
  download: <><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></>,
  trash: <><path d="M4 6h16M9 6V3h6v3M6 6l1 14h10l1-14M10 10v6m4-6v6"/></>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.2"/></>,
  check: <><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></>,
  warning: <><path d="M12 3 22 20H2Z M12 9v5m0 3v.2"/></>,
  spark: <><path d="M12 2 14.5 9.5 22 12 14.5 14.5 12 22 9.5 14.5 2 12 9.5 9.5Z"/></>,
  file: <><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 13h6m-6 4h6"/></>,
};
export function Glyph({ name }: { name: GlyphName }) {
  return <svg className="sc-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{glyphs[name]}</svg>;
}

export function Brand({ title, subtitle }: { title: string; subtitle: string }) {
  return <div className="sc-brand"><span className="sc-brand-mark"><Sigil/></span><div className="sc-brand-copy">{title}<small>{subtitle}</small></div></div>;
}
