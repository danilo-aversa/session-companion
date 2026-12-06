# Session Companion Host

Native Windows x64 loopback/LAN Host; Go standard library, no external runtime. Existing TypeScript game engine remains the only game authority. No separate D&D reducer or cloud data.

## Exact package — build and delivery only

Use a clean detached checkout of the exact reviewed integration SHA (Go 1.23.2+, Node exactly from .nvmrc, npm and Git required). The current implementation also requires Direction's Vite exact build pin and current one-use folder handoff. Run:

```powershell
powershell -NoProfile -File native-host/build-windows.ps1 -Candidate <reviewed-exact-commit>
```

Optional `-OutputDir H:\SC-Host\<candidate>` must be a fresh directory. Optional `-StagedPreview <folder>` accepts the **actual** verified output of scripts/prepare-preview.mjs for this same exact commit, including candidate.json and dist. A Pages HTML/index or an older artifact alone is insufficient; never rewrite its commit metadata to claim a different build. The packer checks every staged file against the exact manifest before embedding, records a complete internal inventory, and startup verifies all embedded files. No output published on build/verification failure. The resulting ZIP includes Windows Setup.exe, portable Host.exe, corresponding exact source.zip, LICENSE, firewall helper, README, BUILD.json and SHA256SUMS.txt. The outer ZIP checksum is published beside it. Windows executable is unsigned; actual OS installation and SmartScreen behavior must be checked, not bypassed.

The reference-only manual build workflow is [docs/ci/manual-host-build.yml](../docs/ci/manual-host-build.yml). Direction can install/dispatch it after explicit approval; no automatic test workflow, public deployment or resource provisioning is part of it.

## Install and play

Choose or create an empty dedicated installation folder on any writable drive in Setup. Updates retain the registered directory and display it before proceeding; uninstall first to change location. AppData is prohibited for the executable and native runtime state. Portable Host keeps its instance-token beside its executable; use a writable private folder, not AppData. Game data remains separately user-selected. The Windows Start menu shortcut and HKCU protocol/uninstall registrations are standard OS integration only, not a second application installation. Existing 0e2b8cdd AppData installations must be removed with their ORIGINAL Uninstall.exe before installing this version; no automatic deletion or game data migration. Actual picker, update, uninstall and portable behavior still require Windows verification.


Setup registers the fixed per-user URI sessioncompanion://start, with no arbitrary arguments; URI launch starts/reuses the exact candidate server without opening a second tab. The Windows Start shortcut/direct executable opens the owner UI explicitly. Install/update and uninstall preserve game data. Use --stop to close the authenticated instance; a different running candidate refuses reuse rather than silently opening old assets. Optional private-firewall.ps1 is an explicit elevated action for TCP 4185 on Private/LocalSubnet only; -Remove removes the rule. No public-profile or router rule.

Owner app: http://127.0.0.1:4184/session-companion/ ; readiness GET /host/v1/ready; private IPv4 LAN listener TCP 4185 exposes encrypted table rendezvous only. Host reconciles actual private interfaces while running, updates QR route on next authority check, stops accepting removed interfaces. If a guest loses the old endpoint after an IP change, rescan the current QR; exact saved member proof is still required. Guests execute trusted HTTPS application and allow local-network access. QR pins the host public key; native encrypted claim also binds exact frontend candidate; public guest and installed owner must use the same reviewed build. No private game payload or owner application served on LAN HTTP. Initial offline guest without previously cached trusted HTTPS app remains unsupported; no unsafe cert or HTTP fallback.

Existing game data: use explicit handoff on old public origin, after stopping its live host; select/regrant SAME directory on loopback. Current UI one-use proof matches exact directory/candidate/Play intent; pending transfer must be consumed/recovered before authority starts. No initialization of substitute storage for transferred campaigns. Old root scope fenced, immutable canonical archive identity verified, and character/authority single-namespace recovery refuses incompatible pairs.

## Current acceptance status (2026-12-06)

Native source (main5f0c8983, platformWindows2fbd1beb, asset-integrity5bbb7fed, lan-listeners1767741e, pack8de641c5) hash-verified and built locally with Go 1.23.2 for Linux and Windows amd64 GUI, using synthetic assets ONLY. 17 actual HTTP/pack assertions PASS; three on-demand Go cases PASS (altered embedded JS, saturated listener shutdown, real private listener removal/reopen); actual different-candidate process refusal PASS. Full Windows packaging script execution, actual install/URI, real WebRTC devices and integrated frontend are NOT_RUN. No diagnostic synthetic/historical executable distributed for this mandate. Build of exact integrated successor still required: direct Git/npm DNS unavailable; actual latest Pages run 47632345419 (UI f87aa53a) failed TS2339, minimal source fix delivered. No release claim.
