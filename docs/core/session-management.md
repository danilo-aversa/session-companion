# PD-03 — Devices, session management and persistence

Status: **Accepted by maintainer — LAN-first amendment**
Date: 2026-12-05 (supersedes STEP 06 option B cloud direction of 2026-12-04)
Discussion: [Issue #1](https://github.com/danilo-aversa/session-companion/issues/1)
Preceding decisions: [Adventure format](adventure-format.md), [Adventure state](adventure-state.md).

## Accepted decision

Use local-first preparation and portable archives, with durable authoritative live-session state on the DM PC. Normal access is through a browser without installation; Director starts the session in one action from the website. GitHub Pages distributes the application; The user-selected real filesystem directory is the canonical DM store; IndexedDB may cache handles/metadata, not authoritative game data. See [custom data directory](local-storage.md). Browser-native peer connections with automatic online rendezvous are the preferred shared transport, subject to real pairing/recovery qualification. Internet is acceptable; direct LAN and offline multiplayer are not mandatory. No cloud game database required. See [LAN-first mandate](lan-first.md).

- Separate Adventure (authored content and revision), Session (mutable game state and participants), and Character (reusable character data). Session-specific character state must not silently overwrite reusable archive records.
- Director: DM controls, maps, events and participants. Reader: private adventure reading, notes and utilities. Projection: only explicitly authorized public content. Player: authorized character sheet, notes and released handouts. These are capabilities/views, not hardware restrictions. A DM may use multiple devices and change views independently.
- Reader navigation must not implicitly change projection. Public display changes require explicit DM intent.
- QR/link/code pairing, DM-controlled approval, atomic character claim, revocation/reassignment; guest player UX without mandatory account where securely achievable. Device capabilities must be scoped, revocable and authorized by the trusted DM authority. A short room code alone is not privileged authorization.
- Local preparation, import/export, backups and solo use remain available offline after application assets are cached. Live sessions use revisioned authoritative shared state, reconnect and explicit conflict handling. A disconnected device may consult its last confirmed authorized content with a visible stale indicator. Offline writes must not silently overwrite newer shared state.
- Resume after browser closure, transfer via synchronized data or portable backup, archive/export at session end. Clearing browser storage must not lose committed data; reselect the existing directory to recover. Backups are explicit and versioned on disk. Internet may be required for live sessions, including first load and pairing. Normal users need no manual network configuration or separate host startup. Host shutdown interrupts live synchronization until durable recovery.
- Private DM content and player data must never be published to GitHub by default or distributed to unauthorized clients merely hidden by CSS. Keep secrets out of public frontend code.

## Detailed design pending

Identity/account model, exact pairing protocol, guest recovery, authorization matrix, data and asset retention, sync transport, revision conflicts, offline write policy, storage quotas, backup formats and provider selection/qualification. Same-device projection can use a local browser channel. The browser-host authority and online pairing/transport must be independently tested on real PC/tablet/phone devices. Signaling and network interruption limitations must be explicit.

This amendment authorizes the scoped LAN replacement in [LAN-first mandate](lan-first.md); it does not authorize hosted provisioning or release.
