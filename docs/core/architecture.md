# PD-07 — Software architecture and infrastructure

Status: **Accepted by maintainer — LAN-first amendment, 2026-12-05** (supersedes STEP 12 option B shared-service choice of 2026-12-04).
Discussion: [Issue #1](https://github.com/danilo-aversa/session-companion/issues/1)
Preceding decisions: [Session management](session-management.md), [UI/UX](ui-ux.md).

## Accepted decision

Use a modular monolith in a single repository: strict TypeScript, React, Vite, SVG maps, centralized CSS design tokens, JSON Schema and safe Markdown. Separate domain engines, presentation and data adapters. Use IndexedDB for local persistence and GitHub Pages for static distribution. Live sessions are **LAN-first with the DM PC as sole authority**, not a cloud database. Prefer browser-native WebRTC DataChannels with local durable authority, signaling separated from game payload, and one-button session startup from the website; normal use must not require separate host installation/launch. The exact transport and offline pairing are subject to real qualification; see [LAN-first mandate](lan-first.md). Vitest, Playwright and GitHub Actions remain the verification/distribution tools.

- Geometry, rules, validation and state-transition logic must be testable independently of React, browser and backend where applicable. Share schemas and validators with the external authoring kit and CLI.
- One canonical implementation per responsibility; explicit module boundaries, shared contracts and dependency direction. Reuse existing D/F role contracts and local state, not speculative duplicate engines.
- Local preparation and solo use remain independent of cloud. Shared multi-device synchronization uses a trusted DM authority with per-peer scoped authorization and privacy-safe projections. No private asset/adventure publication to GitHub or external game database.
- No mandatory native executable, Electron, separate host startup, paid infrastructure or remote account. A minimal optional local host is an evidence-driven fallback only, not the primary product. If fresh offline clients cannot load Pages or browsers cannot reliably pair directly, document the limitation and qualify the smallest alternative. A webpage cannot silently install/start a conventional OS server.
- Optional ephemeral rendezvous for automatic pairing only, not a game-state store; no third-party provisioning, relay or cloud activation without explicit approval. Supabase shared-state direction superseded; remote play deferred.
- FUNCTIONAL-FIRST. Security, performance, accessible responsive UI, import validation, recovery and meaningful automated tests remain mandatory. Qualify actual Pages deployment, PC, iPad, Android and iPhone workflows before claiming corresponding support. Distinguish automated browser emulation from physical-device evidence.

## Implementation
[LAN-first mandate](lan-first.md) governs replacement of the shared transport and first release. Existing source and exact test history remain intact pending qualified replacement. No new hosted Supabase deployment gate.
