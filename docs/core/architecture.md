# PD-07 — Software architecture and infrastructure

Status: **Accepted by maintainer — LAN-first amendment, 2026-12-05** (supersedes STEP 12 option B shared-service choice of 2026-12-04).
Discussion: [Issue #1](https://github.com/danilo-aversa/session-companion/issues/1)
Preceding decisions: [Session management](session-management.md), [UI/UX](ui-ux.md).

## Accepted decision

Use a modular monolith in a single repository: strict TypeScript, React, Vite, SVG maps, centralized CSS design tokens, JSON Schema and safe Markdown. Separate domain engines, presentation and data adapters. Use a user-selected real filesystem directory as the canonical durable DM repository via the File System Access API on supported desktop browsers (HTTPS). IndexedDB is restricted to directory handles, disposable cache/connection metadata and verified legacy migration. GitHub Pages remains static distribution. See [custom data directory](local-storage.md). Live sessions are **browser-first with online automatic pairing and the DM PC as preferred sole game-state authority**, not a mandatory cloud game database. Internet is acceptable. Prefer browser-native WebRTC DataChannels with local durable authority, signaling separated from game payload, and one-button session startup from the website; normal use must not require separate host installation/launch. The exact transport and automated online pairing are subject to real qualification; see [LAN-first mandate](lan-first.md). Vitest, Playwright and GitHub Actions remain the verification/distribution tools.

- Geometry, rules, validation and state-transition logic must be testable independently of React, browser and backend where applicable. Share schemas and validators with the external authoring kit and CLI.
- One canonical implementation per responsibility; explicit module boundaries, shared contracts and dependency direction. Reuse existing D/F role contracts and local state, not speculative duplicate engines.
- Local preparation and solo use remain independent of cloud. Shared multi-device synchronization uses a trusted DM authority with per-peer scoped authorization and privacy-safe projections. No private asset/adventure publication to GitHub or external game database.
- No mandatory native executable, Electron, separate host startup, paid infrastructure or remote account. No native host fallback or offline multiplayer requirement in first release. If direct browser hosting is unreliable, evaluate online transport alternatives before requesting a product decision; do not make users launch additional software.
- Automatic online ephemeral rendezvous for pairing, not a game-state store; STUN/TURN when demonstrated necessary and approved. Evaluate reuse of Supabase for signaling or, separately, existing browser-only hosted authority if evidence supports it; remote persistent game state requires distinct maintainer approval. No third-party resource provisioning, paid plan or production activation without explicit approval.
- FUNCTIONAL-FIRST. Security, performance, accessible responsive UI, import validation, recovery and meaningful automated tests remain mandatory. Qualify actual Pages deployment, PC, iPad, Android and iPhone workflows before claiming corresponding support. Distinguish automated browser emulation from physical-device evidence.

## Implementation
[LAN-first mandate](lan-first.md) governs replacement of the shared transport and first release. Existing source and exact test history remain intact pending qualified replacement. No new hosted Supabase deployment gate.

## Maintainer override — 2026-12-06
[Session Companion Host](local-host.md) is now the binding deployment architecture: native Master-only helper, browser-triggered launch, LAN pairing, local durable state. The earlier no-installation and required online signaling choices are superseded; preserve existing domain/UI/storage and security boundaries. Public GitHub Pages remains entry/distribution. No Render provisioning.
