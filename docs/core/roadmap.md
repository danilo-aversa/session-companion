# PD-09 — Playable-first roadmap

Status: **Accepted by maintainer — STEP 14, option B**
Date: 2026-12-04
Discussion: [Issue #1](https://github.com/danilo-aversa/session-companion/issues/1)

| Increment | Scope and exit capability |
|---|---|
| Foundation | Runnable public Pages application, shared UI and local storage, validation/build/test/deployment foundation. |
| A — Adventure & Reader | Native package import/export, semantic Markdown, Library, entities/references/search. First readable adventure. |
| B — Map Engine | Shared 2.5D renderer, primitive library, geometry checks, floors, independent reveal and local projection. First mapped adventure. |
| C — Character Engine | Native character JSON, Foundry adapter, basic D&D 2024 rules, desktop/mobile sheets. No Character Builder. |
| D — Live Session | Browser-first authority, automatic online QR/link pairing, one-action startup, authorized cross-device pairing, character claims, shared state, independent tablet Reader and projection, reconnect and recovery. First playable multidispositivo MVP after qualification. |
| E — Adventure Studio | Native editing, full authoring kit, scoped revisions, diagnostics and production preview. |
| F — Interactions & Utilities | Bounded declarative behaviors, contextual manual tools and handouts. |
| G — Release Qualification | User-selected durable data directory, migration, end-to-end table use, security, access, recovery, performance, compatibility, hardening and polish. |

Add minimal schemas, examples and authoring directions alongside each engine; do not postpone authoring until E. Establish state/privacy contracts early. Every increment is runnable and independently tested; no all-at-once integration. Detailed future scope is gated by a separate mandate. First playable session: DM on PC, separate projector, iPad private Reader, three phones with assigned sheets, manual physical dice, map reveal independent of reading, session save/resume. D/G require actual browser-only online joining, synchronization and device qualification, not offline multiplayer or only emulator tests. See [LAN-first mandate](lan-first.md). Private Forgia reference remains private; synthetic/publicly licensed fixtures only. No builder or speculative complete rules/content catalog.
