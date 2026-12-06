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

export type GlyphName = "play" | "library" | "settings" | "download" | "trash" | "info" | "check" | "warning" | "spark" | "file" | "book" | "bookmark" | "search" | "reference" | "back" | "next" | "close" | "chevron" | "upload" | "map" | "layers" | "grid" | "zoom-in" | "zoom-out" | "fit" | "project" | "eye" | "eye-off" | "reset" | "pan" | "sun" | "moon" | "person" | "heart" | "shield" | "bolt" | "plus" | "minus" | "bag" | "notes" | "edit" | "rest" | "users" | "radio" | "list" | "screen" | "panel-left" | "panel-right" | "arrow";
// Selected Lucide v0.456.0 paths from the approved review 18 (ISC).
const glyphs: Record<GlyphName, ReactNode> = {
  users:<><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></>,
  radio:<><path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19 19.1"/></>,
  list:<path d="M3 12h.01M3 18h.01M3 6h.01M8 12h13M8 18h13M8 6h13"/>,
  screen:<><rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8M12 17v4"/></>,
  "panel-left":<><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/></>,
  "panel-right":<><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/></>,
  arrow:<path d="M5 12h14m-7-7 7 7-7 7"/>,
  play: <polygon points="6 3 20 12 6 21 6 3"/>,
  library: <><path d="m16 6 4 14"/><path d="M12 6v14"/><path d="M8 8v12"/><path d="M4 4v16"/></>,
  settings: <><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.38a2 2 0 0 0-.73-2.73l-.15-.1a2 2 0 0 1-1-1.72v-.51a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></>,
  download: <><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></>,
  trash: <><path d="M4 6h16M9 6V3h6v3M6 6l1 14h10l1-14M10 10v6m4-6v6"/></>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v.2"/></>,
  check: <><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></>,
  warning: <><path d="M12 3 22 20H2Z M12 9v5m0 3v.2"/></>,
  spark: <><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.582a.5.5 0 0 1 0 .963L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4M22 5h-4M4 17v2M5 18H3"/></>,
  file: <><path d="M6 3h8l4 4v14H6zM14 3v5h4M9 13h6m-6 4h6"/></>,
  book: <><path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/></>,
  bookmark: <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>,
  search: <><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></>,
  reference: <><path d="M4 4h16v16H4zM8 8h8M8 12h8M8 16h5"/></>,
  back: <path d="m15 18-6-6 6-6"/>,
  next: <path d="m9 18 6-6-6-6"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  chevron: <path d="m6 9 6 6 6-6"/>,
  upload: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/></>,
  map: <><path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-3.659 1.83a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l3.659-1.83a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15"/><path d="M9 3.236v15"/></>,
  layers: <path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>,
  grid: <><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 12h18"/><path d="M12 3v18"/></>,
  "zoom-in": <><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M7 10h6m-3-3v6"/></>,
  "zoom-out": <><circle cx="10" cy="10" r="6"/><path d="m15 15 6 6M7 10h6"/></>,
  fit: <><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></>,
  project: <><rect x="3" y="4" width="18" height="13" rx="1"/><path d="M8 21h8m-4-4v4"/></>,
  eye: <><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></>,
  "eye-off": <><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.744 10.744 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></>,
  reset: <path d="M3 10a9 9 0 1 1 2 9M3 4v6h6"/>,
  pan: <path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3"/>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/></>,
  moon: <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>,
  person: <><circle cx="12" cy="7" r="4"/><path d="M4 21v-3a8 8 0 0 1 16 0v3"/></>,
  heart: <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>,
  shield: <path d="m12 3 8 3v6c0 5-4 8-8 10-4-2-8-5-8-10V6z"/>,
  bolt: <path d="m13 2-9 12h7l-1 8 10-12h-8z"/>,
  plus: <path d="M12 5v14M5 12h14"/>,
  minus: <path d="M5 12h14"/>,
  bag: <><path d="M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M8 10h8"/><path d="M8 18h8"/><path d="M8 22v-6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v6"/><path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></>,
  notes: <path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h5"/>,
  edit: <path d="m4 20 5-1L21 7l-4-4L5 15zM14 6l4 4"/>,
  rest: <path d="M3 17h18M3 21V8m18 13V9M3 13h18M6 9h5v4H6z"/>,
};
export function Glyph({ name }: { name: GlyphName }) {
  return <svg className="sc-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75"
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

/** Review 18's neutral observatory illustration, used only when an archive has no explicit cover. */
export function AdventureArtwork(){return <svg viewBox="0 0 600 320" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><rect width="600" height="320" fill="#202641"/><circle cx="310" cy="137" r="101" fill="none" stroke="#a7a5ed" opacity=".45"/><circle cx="310" cy="137" r="92" fill="none" stroke="#a7a5ed" strokeDasharray="1 5" opacity=".6"/><path d="M0 262L85 215 145 252 220 178 270 230 330 202 430 249 510 198 600 246V320H0Z" fill="#343760" stroke="#a7a5ed" opacity=".7"/>{Array.from({length:16},(_,i)=><path key={i} d={"M"+(i*42-80)+" 0l-145 320"} stroke="#a7a5ed" opacity=".08"/>)}<g stroke="#a7a5ed" fill="none" strokeWidth="1.5"><ellipse cx="310" cy="155" rx="124" ry="45" transform="rotate(-35 310 155)"/><ellipse cx="310" cy="155" rx="124" ry="45" transform="rotate(35 310 155)"/><circle cx="310" cy="155" r="61" fill="#202641"/><path d="M310 94v122M249 155h122M263 108l94 94m0-94-94 94M263 274l47-55 47 55M230 274h160"/><circle cx="310" cy="155" r="15" fill="#343760"/></g><g stroke="#a7a5ed" opacity=".4" fill="none"><path d="M30 30h32M30 30v32M570 30h-32M570 30v32M30 290h32M30 290v-32M570 290h-32M570 290v-32"/><path d="M310 15v24M298 27h24M310 291v20M300 301h20"/></g></svg>;}
