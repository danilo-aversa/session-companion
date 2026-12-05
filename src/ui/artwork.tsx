import type { ReactNode } from "react";

/** Software-owned decoration; never participates in an accessible name or interaction. */
export function Sigil({ className = "" }: { className?: string }) {
  return <svg className={`sc-sigil ${className}`} viewBox="0 0 64 64" fill="none" stroke="currentColor"
    strokeWidth="1.25" aria-hidden="true" focusable="false">
    <circle cx="32" cy="32" r="26" opacity=".8" />
    <circle cx="32" cy="32" r="19" opacity=".32" />
    <path d="M32 13 51 32 32 51 13 32Z" strokeLinejoin="round" />
    <path d="M32 23v18M23 32h18" opacity=".55" />
    <circle cx="32" cy="32" r="2" fill="currentColor" stroke="none" />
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

export function Brand({ title, subtitle }: { title: string; subtitle?: string }) {
  return <div className="sc-brand"><span className="sc-brand-mark"><Sigil/></span><div className="sc-brand-copy">{title}{subtitle && <small>{subtitle}</small>}</div></div>;
}

/** Static drafting geometry; separate from reading surfaces and input hit targets. */
export function DraftingField() {
  return <svg className="sc-drafting-field" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMin slice"
    fill="none" stroke="currentColor" strokeWidth=".85" aria-hidden="true" focusable="false">
    <g transform="translate(1320 290)">
      <circle r="246"/><circle r="316"/><circle r="389"/><circle r="472"/>
      <path d="M0-389 389 0 0 389-389 0Z M0-246 246 0 0 246-246 0Z"/>
      <path d="M-472 0H472 M0-472V472 M-334-334 334 334 M334-334-334 334"/>
      <path d="M-275-275H275V275H-275Z M-174-174H174V174H-174Z" opacity=".58"/>
      <path d="M-472-96H472 M-472 96H472 M-96-472V472 M96-472V472" opacity=".36"/>
    </g>
    <g transform="translate(170 840)" opacity=".74">
      <circle r="164"/><circle r="224"/><circle r="292"/>
      <path d="M0-292 292 0 0 292-292 0Z M0-164 164 0 0 164-164 0Z M-292 0H292 M0-292V292 M-206-206 206 206 M206-206-206 206"/>
    </g>
    <path d="M0 530H1600 M480 0V1000 M0 1000 1000 0 M580 1000 1580 0" opacity=".35"/>
  </svg>;
}
