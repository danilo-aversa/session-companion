# Session Companion Host

Native Windows x64 loopback/LAN Host; Go standard library, no external runtime. This is the native implementation for the existing browser game engine, not a replacement rules engine.

Build on a clean exact integrated checkout (Go 1.23.2+, Node/npm and Git required):
```powershell
powershell -NoProfile -File native-host/build-windows.ps1 -Candidate <reviewed-exact-commit>
```
The script builds/stages the Vite app, verifies candidate metadata, embeds assets and creates Setup.exe and portable Host.exe in host-dist. Setup registers the fixed per-user URI sessioncompanion://start, with no arbitrary arguments; URI launch starts/reuses the server without opening a second tab; the Windows Start shortcut/direct executable opens the owner UI explicitly. Install/update and uninstall preserve game data. Use --stop to close the authenticated instance. Optional private-firewall.ps1 is an explicit elevated action for TCP 4185 on Private/LocalSubnet only; -Remove removes the rule. No public-profile or router rule.

Owner app: http://127.0.0.1:4184/session-companion/ ; readiness GET /host/v1/ready; private IPv4 LAN listener TCP 4185 exposes encrypted table rendezvous only. Guests must execute the trusted HTTPS application and allow local-network access. QR pins the host public key; the existing browser authority and WebRTC service control admission, state and roles. No private game payload or owner application served on LAN HTTP. Initial offline guest without cached HTTPS application is unsupported. Do not ignore invalid certificates or disable browser security.

For existing game data, use the explicit handoff on the old public origin, after stopping its live host; select/regrant the SAME directory on loopback. Never initialize replacement storage over existing data. The old root scope is fenced after handoff.

**Acceptance status:** actual native server running on Linux, Windows GUI executable cross-built, no actual Windows installation or real two-browser run yet. The diagnostic package produced during development embeds the prior published a128cb36 candidate, not the new bridge. Rebuild exact integrated candidate before enabling distribution. See development checkpoint.
