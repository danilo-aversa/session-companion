# Core — accepted direction

All 14 original product decisions were approved by the maintainer on 2026-12-04; PD-03 and PD-07 were amended on 2026-12-05 to browser-first online pairing with local game-state preference. These documents are authoritative; Issue #1 preserves discussion history, not an alternative specification. Detailed implementation choices must be recorded before affected code changes; do not equate approval with implementation.

| STEP | Document |
|---|---|
| 01 | [Product identity](product-identity.md) |
| 02 | [Adventure format](adventure-format.md) |
| 03 | [Map engine](map-engine.md) |
| 04 | [Map library](map-library.md) |
| 05 | [Adventure state](adventure-state.md) |
| 06 | [Session management](session-management.md) |
| 07 | [Adventure Studio](adventure-studio.md) |
| 08 | [Character engine — JSON-first, no builder](character-engine.md) |
| 09 | [Adventure Reader](adventure-reader.md) |
| 10 | [Utilities](utilities.md) |
| 11 | [UI/UX](ui-ux.md) |
| 12 | [Architecture](architecture.md) |
| 13 | [Workflow](workflow.md) |
| 14 | [Roadmap](roadmap.md) |

Current implementation mandate: [Foundation](foundation.md). [Direction checkpoint](../checkpoint/direction.md). Active parallel mandate: [Iteration A — Adventure & Reader](iteration-a.md). Foundation release qualification continues separately. Active parallel mandate: [Iteration B — Map Engine](iteration-b.md). A and Foundation qualification remain independent. Active parallel mandate: [Iteration C — Character Engine](iteration-c.md). Active parallel mandate: [Iteration D — Live Session](iteration-d.md). Active parallel mandate: [Iteration E — Adventure Studio & AI Authoring Kit](iteration-e.md). Keep later detailed specifications linked here, without duplicating decisions.

- [Iteration F — Interactions & Utilities](iteration-f.md) — active parallel functional increment.

- [Iteration G — Functional closure and first usable release](iteration-g.md) — active final increment.

- [Browser-first — online pairing, local session authority](lan-first.md) — **active overriding mandate** for D/F/G shared transport and release; no offline multiplayer or mandatory hosted game-state requirement.

- [Custom data directory — durable filesystem storage](local-storage.md) — **active overriding mandate** for DM persistence; replaces primary IndexedDB storage.

- [Session Companion Host — local-first deployment](local-host.md) — **active overriding mandate, 2026-12-06**. Master installs Host once, starts from browser, local pairing without Render; supersedes conflicting online-only/no-native-host requirements.

- [UI/UX Design Doctrine](ui-ux-design-doctrine.md) — binding AI design/implementation rules; anti-template composition, icon-first interaction, minimal copy, art direction, motion, responsive and shared reference.


- [Supabase-first transport](supabase-transport.md) — binding current browser-only multiplayer direction; native Host frozen.

- [Map Construction Engine — Studio E](map-construction.md) — E-first authoring-only increment; separate recipe and canonical runtime map, no live schema change.
