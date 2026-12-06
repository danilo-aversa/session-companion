# PD-05 — UI/UX and visual identity

Status: **Accepted by maintainer — STEP 11, option C**
Date: 2026-12-04
Discussion: [Issue #1](https://github.com/danilo-aversa/session-companion/issues/1)

## Accepted decision

Use an Adaptive Workspace: a consistent, neutral operational shell with controlled thematic rendering of adventure content. Avoid imposing a single fantasy aesthetic on all games or allowing imported content to redefine the application UI.

- Application Theme: operational interface, navigation and tools.
- Adventure Theme: Reader, narrative documents, handouts and presentation.
- Map Theme: materials, symbols, palette and cartographic representation.
- Themes use software-owned, versioned variants and bounded declarative tokens. No arbitrary imported CSS, JS or layout overrides. Theme changes cannot alter geometry, content, data, interactions or permissions.

## Design system and interaction

Build a mandatory shared React UI library during Foundation: centralized design tokens, reusable controls, actual production component gallery, consistent responsive layouts and transitions, accessibility and keyboard navigation. Establish automatic checks against duplicated or bypassed primitives and visual regression tests. Specialized map and content renderers may implement appropriate domain-specific graphics without duplicating generic controls.

Distinct views prioritize Studio productivity, Director speed, Reader concentration and readability on tablet, Player touch-first ergonomics, and Projection legibility without private controls or spoilers. Independent public presentation and blackout controls; reader navigation does not implicitly modify projection.

Use comfortable touch targets, contrast, restrained motion with reduced-motion support, stable navigation and information density without excessive nested containers, wasted space or redundant commands. Visual baselines require review, not automatic acceptance.

## Detailed design pending

Exact palettes, number and names of themes, typography, UI geometry, navigation, component catalog, theme-token schema, responsive layouts, visual acceptance and performance budgets. The example fantasy/industrial/horror/science-fiction palettes are illustrative, not approved final themes. No implementation authorized by this decision alone.

## 2026-12-05 — Arcane application identity (maintainer direction)
The neutral Foundation appearance is superseded by the requested arcane visual direction: blue, azure, violet and fuchsia; restrained geometric/alchemical seals and background motifs; magical glow, shimmer and finite feedback. Keep existing typography and readability, a clear operational hierarchy, high contrast during transitions (not just settled colors), and responsive usability. Avoid pervasive motion and intrusive decoration; honor reduced motion. Theme separation and all existing semantic/security contracts remain unchanged. The Arcane Paper/Slate implementation is the current candidate, not an approved visual baseline until maintainer review. No forced aesthetic on adventure or map content.

## 2026-12-05 — Arcane minimal / contemporary (maintainer correction)
Reject the first Arcane visual baseline: it is not sufficiently polished, its serif typography reads dated, and its multicolored decorative segments are visually arbitrary. The application identity shall use a modern, legible sans-serif hierarchy for headings and body, restrained neutral blue-black/cool-white surfaces, sparse indigo/blue/violet accents with optional fuchsia only where meaningful, thin monochrome geometric seal/orbital marks and exceptionally subtle atmospheric light. No rainbow bars, gradient dividers, decorative strips on cards, heavy glow, faux antique typography or gratuitous flourishes. Keep motion finite and limited to interaction feedback, with reduced-motion support. Establish distinction through typography, alignment, spacing, coherent component geometry and hierarchy before decorative effects. Continue offline-compatible typography; any later licensed bundled font requires reproducibility and performance review. Existing functional/semantic contracts and previous functional evidence remain; new appearance must pass actual tests and human visual review. This correction supersedes the first Arcane aesthetic, not the three-layer theme architecture.

## 2026-12-05 — Minimal Polish (maintainer direction)
Preserve the accepted Arcane Minimal palette and contemporary sans-serif base. Remove redundant eyebrows, explanatory introductions and instruction-like clutter; retain actionable state, identification, limits, irreversible-action confirmations and risk warnings. Use real named native icon-only controls when their meaning is intuitive; use text where meaning or risk requires it. Icon-only controls must have accessible names, keyboard focus, readable focus tooltip, discoverability, and >=44px targets. Use complex but very fine, coherent monochrome geometric drafting as an unobtrusive background, never unrelated colored bars. Compact header, library/detail and preferences; reduce nested surfaces and visual weight. Keep the existing functional and reduced-motion contracts. Maintainer approval must be based on actual rendered evidence, not prose alone.

## 2026-12-05 — Borderless controls / finer drafting
Maintainer requests no visible button borders in normal themes, less visual weight, and a more intricate background geometry while preserving the approved palette. Use borderless controls with text/glyph affordances, retained selected state and keyboard focus; fields, dialogs and forced-colors mode retain necessary boundaries. Enrich coherent drafting with fine .6px non-scaling strokes, orbit rings, construction lines and intersection geometry within the existing opacity envelope. No domain or storage change. New rendered review remains required.

## Maintainer concept approval, 2026-12-05
Minimal Polish v2 concept approved; proceed with functionality. This does not claim human review of exact CI PNGs or pixel tolerance. Preserve the accepted design, correct demonstrated defects, no speculative restyling.

## 2026-12-05 — Mandatory map workspace reconstruction (maintainer rejection)
The current card/two-column map layout is rejected. The supplied private Rev16 HTML is the binding interaction/layout reference, not a public fixture or executable import. Preserve the system-neutral software-owned renderer and the three-theme boundary. The map is a primary full-viewport canvas, never a small card inside a generic scrolling page. Normal mode retains the single persistent global app navigation in its fixed position, over the canvas; compact floating map toolbar and optional immersive/fullscreen mode with explicit exit. In immersive mode the canvas fills the actual viewport. No generic main padding/max-width, permanent headings/footer/help paragraphs or permanent stacked inspector sections. All map action buttons icon-only with accessible names, tooltips, 44px touch targets, pressed/focus/disabled states; necessary selectors and data labels may use text; actionable errors and irreversible confirmations retained. Right inspector floats above map, collapses/reopens, draggable left-edge resize and keyboard separator, default 385px and reference 240–640px clamped to available viewport; persist width/open/tab, independently scroll content. Opening/closing/resizing cannot change canvas size or reset/pan/zoom camera. On small devices use bounded overlay/drawer, retain access to map and controls. Contextual tabs group Explore/Regions, Layers, available progression/interactions, Session/Projection; compact rows, selection/details on demand, optional compact legend/scale, no unsupported placeholders. Frosted glass overlay and restrained satin depth outside map paint, contrast and accessibility retained. Projection remains independent full-screen and free of private DM controls/data. Actual desktop/tablet/phone captures and real interactions required before acceptance; no weakened geometry, disclosure, latency or performance gates. No copying private HTML content to public repo or executing imported HTML. Owner mandates #63 7443339298, #62 7443339719, #64 7443340130; existing parallel tasks remain active.

## 2026-12-05 — Maintainer final material and top bar decision
Etched Glass #11 from the 30-alternative HTML catalog is mandatory for all action buttons, replacing Satin Metal. Exact reference: 110-degree gradient glass2/glass/glass2, 1px etched edge, 2px radius, inset 0 0 6px highlight + 0 1px 0 shadow; retain meaningful primary/danger/selected/disabled/focus states. Preserve glass surfaces but reduce control/corner tokens to 2px and panels/dialogs/card corners to at most 4px. Keep true circular indicators and Chrome tab geometry only as intentional exceptions. Preserve contrast, accessibility and performance; avoid expensive per-button backdrop sampling on moving map and dense repeated controls. Remove visible Session Companion brand/logo from global navigation and redundant live header; retain necessary role/context labels. Global topbar uses actual Workbench Chrome tabs, exact source Workbench main 4f3ecaea69588f09ce2f32ab0c939aea62c1101e apps/desktop/src/renderer/ui/Navigation.tsx and styles/foundation.css (.wb-browser-tab*), concave bottom flares, active continuous surface, inactive separators, permanent five destinations Library/Characters/Studio/Live session/Preferences, no close/add/reorder. One row, fixed composition, 44px header including map overlay offset. No new topbar on guests/projection. No old Satin Metal overrides or arbitrary radius expansions. Direction source implementation e59cf0ae32282e73d3e5931b504936a1ffaa5cf83bd78c1091c9d52ddd617f60; visual acceptance pending actual user review. #63/7444965153. CI policy remains on-demand only.

## Maintainer override — Play-first (2026-12-05)
[Play-first mandate](play-first.md) supersedes previous manual per-device approval, individual role-specific QR generation, manual host start, and descriptive UX text requirements. Fixed centered icon+text tabs with true cutout, simplified game-first interface, one reusable QR and device-side role selection, automatic eligible admission and retained session. Privileged Reader proof and real authorization remain; no unapproved hosted provisioning. No automatic testing. Apply this directive over contradictory historical text.

Maintainer override: exactly FOUR fixed global tabs (Library, Characters, Live Session, Preferences). Adventure Studio removed; no Studio navigation or manual editor. Preserve current icon-centered cutout chrome.


## 2026-12-06 — Visual reference required
[Visual design reference](visual-design-reference.md) supersedes ad hoc visual styling. Actual navigable high-fidelity prototype, screen-by-screen review and approval before global visual migration. Functional work continues; no automatic tests or new certification cycle. CHAT02 mandate #63/7455391555.

## 2026-12-06 — Binding UI/UX Design Doctrine
[UI/UX Design Doctrine](ui-ux-design-doctrine.md) defines strict composition, interaction, copy, material, motion, responsive and implementation rules. Both Vesper/Meridian review 01 rejected by maintainer; no new visual baseline accepted. Overrides conflicting generic styling guidance while preserving existing functional/security boundaries. New CHAT02 mandate #63/7455645247.
