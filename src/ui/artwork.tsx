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

export type GlyphName = "play" | "library" | "settings" | "download" | "trash" | "info" | "check" | "warning" | "spark" | "file" | "book" | "bookmark" | "search" | "reference" | "back" | "next" | "close" | "chevron" | "upload" | "map" | "layers" | "grid" | "zoom-in" | "zoom-out" | "fit" | "project" | "eye" | "eye-off" | "reset" | "pan" | "sun" | "moon" | "person" | "heart" | "shield" | "bolt" | "plus" | "minus" | "bag" | "notes" | "edit" | "rest";
const glyphs: Record<GlyphName, ReactNode> = {
  play: <path d="M7 4 20 12 7 20Z" fill="currentColor" strokeLinejoin="round"/>,
  library: <><path d="M4 5h4v14H4zM10 5h4v14h-4zM16 6l3-1 4 13-3 1z"/><path d="M4 15h4m2 0h4"/></>,
  settings: <><path d="M4 7h16M4 12h16M4 17h16"/><circle cx="8" cy="7" r="2" fill="var(--sc-icon-fill, currentColor)"/><circle cx="16" cy="12" r="2" fill="var(--sc-icon-fill, currentColor)"/><circle cx="10" cy="17" r="2" fill="var(--sc-icon-fill, currentColor)"/></>,
  download: <><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></>,
  trash: <><path d="M4 6h16M9 6V3h6v3M6 6l1 14h10l1-14M10 10v6m4-6v6"/></>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.2"/></>,
  check: <><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></>,
  warning: <><path d="M12 3 22 20H2Z M12 9v5m0 3v.2"/></>,
  spark: <><path d="M12 2 14.5 9.5 22 12 14.5 14.5 12 22 9.5 14.5 2 12 9.5 9.5Z"/></>,
  file: <><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 13h6m-6 4h6"/></>,
  book: <><path d="M12 5c-3-2-6-2-10-1v15c4-1 7-1 10 1 3-2 6-2 10-1V4c-4-1-7-1-10 1zM12 5v15"/></>,
  bookmark: <path d="M6 3h12v18l-6-4-6 4z"/>,
  search: <><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></>,
  reference: <><path d="M4 4h16v16H4zM8 8h8M8 12h8M8 16h5"/></>,
  back: <path d="m14 5-7 7 7 7"/>,
  next: <path d="m10 5 7 7-7 7"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  chevron: <path d="m6 9 6 6 6-6"/>,
  upload: <path d="M12 16V4m-5 5 5-5 5 5M4 17v4h16v-4"/>,
  map: <path d="M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16m6-14v16"/>,
  layers: <path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>,
  grid: <path d="M3 3h18v18H3zM9 3v18m6-18v18M3 9h18M3 15h18"/>,
  "zoom-in": <><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M7 10h6m-3-3v6"/></>,
  "zoom-out": <><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M7 10h6"/></>,
  fit: <path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6M9 9h6v6H9z"/>,
  project: <><rect x="3" y="4" width="18" height="13" rx="1"/><path d="M8 21h8m-4-4v4"/></>,
  eye: <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></>,
  "eye-off": <><path d="m3 3 18 18M10 5h2c6 0 10 7 10 7a21 21 0 0 1-4 4M6 7a23 23 0 0 0-4 5s4 7 10 7h2"/><path d="M9 9a4 4 0 0 0 6 6"/></>,
  reset: <path d="M3 10a9 9 0 1 1 2 9M3 4v6h6"/>,
  pan: <path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3"/>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/></>,
  moon: <path d="M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11z"/>,
  person: <><circle cx="12" cy="7" r="4"/><path d="M4 21v-3a8 8 0 0 1 16 0v3"/></>,
  heart: <path d="M12 20 4 12C-1 6 6 1 12 7c6-6 13-1 8 5z"/>,
  shield: <path d="m12 3 8 3v6c0 5-4 8-8 10-4-2-8-5-8-10V6z"/>,
  bolt: <path d="m13 2-9 12h7l-1 8 10-12h-8z"/>,
  plus: <path d="M12 5v14M5 12h14"/>,
  minus: <path d="M5 12h14"/>,
  bag: <><path d="M4 8h16l1 13H3zM8 8V5a4 4 0 0 1 8 0v3M3 13h18"/></>,
  notes: <path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h5"/>,
  edit: <path d="m4 20 5-1L21 7l-4-4L5 15zM14 6l4 4"/>,
  rest: <path d="M3 17h18M3 21V8m18 13V9M3 13h18M6 9h5v4H6z"/>,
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
    fill="none" stroke="currentColor" strokeWidth=".6" aria-hidden="true" focusable="false">
    <g transform="translate(1320 290)">
      <circle r="246"/><circle r="316"/><circle r="389"/><circle r="472"/>
      <path d="M0-389 389 0 0 389-389 0Z M0-246 246 0 0 246-246 0Z"/>
      <path d="M-472 0H472 M0-472V472 M-334-334 334 334 M334-334-334 334"/>
      <path d="M-275-275H275V275H-275Z M-174-174H174V174H-174Z" opacity=".58"/>
      <path d="M-472-96H472 M-472 96H472 M-96-472V472 M96-472V472" opacity=".36"/>
      <g opacity=".66">
        <circle r="82"/><circle r="128"/><circle r="194"/><circle r="270"/><circle r="340"/><circle r="428"/>
        <circle className="sc-arcane-runes" r="457" strokeDasharray="1 8"/><circle r="304" strokeDasharray="2 12"/>
        <path d="M0-316 274-158 274 158 0 316-274 158-274-158Z M0-316 274 158-274 158Z M0 316-274-158 274-158Z"/>
        <path d="M-389 0Q0-472 389 0Q0 472-389 0Z M0-389Q472 0 0 389Q-472 0 0-389Z"/>
        <path d="M-316-158H316 M-316 158H316 M-158-316V316 M158-316V316" opacity=".55"/>
        <circle cx="0" cy="-246" r="52"/><circle cx="246" cy="0" r="52"/><circle cx="0" cy="246" r="52"/><circle cx="-246" cy="0" r="52"/>
        <circle cx="0" cy="-246" r="39"/><circle cx="246" cy="0" r="39"/><circle cx="0" cy="246" r="39"/><circle cx="-246" cy="0" r="39"/>
        <path d="M-128 0H128 M0-128V128 M-91-91 91 91 M91-91-91 91 M0-82 82 0 0 82-82 0Z"/>
        <path d="M-340-24h32m-16-16v32 M308-24h32m-16-16v32 M-16-340h32m-16-16v32 M-16 340h32m-16-16v32"/>
      </g>
    </g>
    <g transform="translate(170 840)" opacity=".74">
      <circle r="164"/><circle r="224"/><circle r="292"/>
      <path d="M0-292 292 0 0 292-292 0Z M0-164 164 0 0 164-164 0Z M-292 0H292 M0-292V292 M-206-206 206 206 M206-206-206 206"/>
      <g opacity=".62">
        <circle r="76"/><circle r="118"/><circle r="194"/><circle r="258"/><circle className="sc-arcane-runes sc-arcane-runes-reverse" r="278" strokeDasharray="1 8"/>
        <path d="M0-224 194-112 194 112 0 224-194 112-194-112Z M0-224 194 112-194 112Z M0 224-194-112 194-112Z"/>
        <path d="M-224 0Q0-292 224 0Q0 292-224 0Z M0-224Q292 0 0 224Q-292 0 0-224Z"/>
        <path d="M-118-118H118V118H-118Z M0-118 118 0 0 118-118 0Z"/>
        <circle cx="-164" cy="0" r="32"/><circle cx="164" cy="0" r="32"/><circle cx="0" cy="-164" r="32"/><circle cx="0" cy="164" r="32"/>
      </g>
    </g>
    <g className="sc-arcane-glints" fill="currentColor" stroke="none">{([[160,140],[400,260],[1100,100],[1460,670],[690,830],[260,610],[950,470]] as const).map(([x,y],i)=><path key={i} style={{animationDelay:`${i*1.7}s`}} d={`M${x} ${y-7}l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z`}/>)}</g>
    <path d="M0 530H1600 M480 0V1000 M0 1000 1000 0 M580 1000 1580 0" opacity=".35"/>
    <g opacity=".35">
      <path d="M170 840 1320 290 M170 840 1320 550 M170 840 480 530 1320 290 M0 1000 480 530 1000 0"/>
      <circle cx="480" cy="530" r="38"/><circle cx="480" cy="530" r="58"/><circle cx="480" cy="530" r="82"/>
      <path d="M420 530h120 M480 470v120 M439 489 521 571 M521 489 439 571"/>
      <path d="M0 520H1600 M490 0V1000" strokeDasharray="1 12"/>
    </g>
  </svg>;
}
