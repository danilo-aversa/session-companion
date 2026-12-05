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

## 2026-12-05 — Maintainer concept approval
The Arcane Minimal / Minimal Polish v2 concept is approved by the maintainer: contemporary sans typography, existing cool indigo palette, reduced copy, intuitive icon-only actions, borderless normal-theme buttons, coherent fine-line arcane geometry with increased complexity. Retain accessible action names/focus/contrast and visible necessary field boundaries, warnings and confirmations. This is aesthetic direction approval; not a claim that the exact 63 CI reference PNGs or proposed 0.5% tolerance were reviewed or approved. No further speculative restyling; fix demonstrated defects and continue the playable-first roadmap.
