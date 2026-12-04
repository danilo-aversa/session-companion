# PD-03 — Devices, session management and persistence

Status: **Accepted by maintainer — STEP 06, option B**
Date: 2026-12-04
Discussion: [Issue #1](https://github.com/danilo-aversa/session-companion/issues/1)
Preceding decisions: [Adventure format](adventure-format.md), [Adventure state](adventure-state.md).

## Accepted decision

Use local-first preparation and portable archives, with a durable shared live-session state synchronized through an optional cloud service. Normal access is through a browser without installation. GitHub Pages distributes the application; IndexedDB is the proposed local store. Supabase is a candidate backend, not yet an approved infrastructure decision.

- Separate Adventure (authored content and revision), Session (mutable game state and participants), and Character (reusable character data). Session-specific character state must not silently overwrite reusable archive records.
- Director: DM controls, maps, events and participants. Reader: private adventure reading, notes and utilities. Projection: only explicitly authorized public content. Player: authorized character sheet, notes and released handouts. These are capabilities/views, not hardware restrictions. A DM may use multiple devices and change views independently.
- Reader navigation must not implicitly change projection. Public display changes require explicit DM intent.
- QR/link/code pairing, DM-controlled approval, atomic character claim, revocation/reassignment; guest player UX without mandatory account where securely achievable. Device capabilities must be scoped, revocable and authorized by the shared service. A short room code alone is not privileged authorization.
- Local preparation, import/export, backups and solo use remain available offline after application assets are cached. Live sessions use revisioned authoritative shared state, reconnect and explicit conflict handling. A disconnected device may consult its last confirmed authorized content with a visible stale indicator. Offline writes must not silently overwrite newer shared state.
- Resume after browser closure, transfer via synchronized data or portable backup, archive/export at session end. Browser storage can be evicted; it is not the sole durable backup. Independent cross-device synchronization without network is not guaranteed.
- Private DM content and player data must never be published to GitHub by default or distributed to unauthorized clients merely hidden by CSS. Keep secrets out of public frontend code.

## Detailed design pending

Identity/account model, exact pairing protocol, guest recovery, authorization matrix, data and asset retention, sync transport, revision conflicts, offline write policy, storage quotas, backup formats and provider selection/qualification. Same-device projection can use a local browser channel. The shared service must be independently tested on real PC/tablet/phone devices.

This decision approves the persistence model and device workflow, not deployment or backend configuration. No feature implementation is authorized yet.
