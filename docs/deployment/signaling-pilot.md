# Signaling — deployable G.1 pilot (Development proposal, 2026-12-05)

**Not activated. No provider account, resource, cost, public endpoint or Pages publish was created.** Direction and maintainer must approve the provider and exact endpoint before publication. This is a rendezvous-only service; the selected DM directory remains the sole authoritative game store.

## Recommendation: one Render Free Web Service, no database, initial pilot only

Use the already implemented zero-dependency `scripts/lan-signal-server.mjs`, single Node process. Render offers managed HTTPS and a public service URL. The Free plan suspends idle instances after 15 min and takes roughly one minute to wake; 750 free instance-hours per workspace/month; bandwidth/build quotas also apply. Do not attach payment method or enable paid resources without explicit consent. No availability guarantee; restarts discard invitations but do not invalidate already established direct WebRTC links or DM disk state. The browser now makes a bounded health warmup (75-second retry window, individual requests ≤10s) only on explicit invitation creation; local preparation and host launch do not need the endpoint. No keepalive automation.

Alternatives:
- Approved existing HTTPS reverse proxy and single Node process: same protocol, no rewrite; default loopback. Requires operator-managed TLS, edge rate limits and uptime.
- Cloudflare Workers + SQLite Durable Objects Free: viable if a provider-native implementation is desired; needs new room/atomic claim/TTL cleanup, quota and storage design. It is not a drop-in deployment for this Node server. Do not provision/rewrite until selected.
- Existing Supabase D/F: full historical hosted game-state backend is diagnostic only. Ephemeral signaling reuse would require a new bounded room/claim/expiry/abuse design, not promotion of the existing persistent session database. No new Supabase resource.
- Oracle Always Free VM: self-administered HTTPS, instance capacity and idle reclamation risk; more maintenance than the initial pilot.

Official references checked 2026-12-05:
- https://render.com/docs/free
- https://render.com/docs/web-services
- https://developers.cloudflare.com/durable-objects/platform/pricing/
- https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm

## Exact manual setup after approval

1. Direction chooses an exact reviewed repository commit containing this server. Create one Web Service using the public repo; runtime Node, Free plan, one instance, manual deploy only (auto-deploy disabled). Root repo, build command `true` (server has no npm dependencies), start command `node scripts/lan-signal-server.mjs`. Pin Node to the reviewed repo .nvmrc version. Health check path `/health`. No disk, database, credentials, background worker, cron, private content or additional resource.
2. Service env: `SC_SIGNAL_BIND=0.0.0.0`, `SC_SIGNAL_ALLOWED_ORIGIN=https://danilo-aversa.github.io` (exact origin, no repository path/trailing slash; if the real approved Pages origin changes, use that). Leave platform `PORT` in place; optional `SC_SIGNAL_PORT` overrides. Local proxy deployments leave bind at 127.0.0.1. Public bind refuses non-HTTPS allowed origins. Edge forwards only protocol routes, exact Origin/Authorization, no caching or logging headers/body/credentials. Provider may log nonsecret room path, never full invite token. Verify provider logs and edge protections before broader use.
3. Direction obtains the actual provider HTTPS origin (not a guessed hostname), verifies GET /health and exact CORS Origin behavior. Set `VITE_SC_SIGNALING_URL` to that origin only in the explicitly selected Pages build. Current Pages preview workflow does not inject it, and its metadata says not-configured; Direction must wire the approved build input and truthful metadata. No secret in VITE variables. Do not alter publication automatically.
4. Optional `VITE_SC_STUN_URL=stun:<approved-host>:<port>` only after approval of the concrete endpoint/privacy/terms. Empty means host candidates only. STUN can obtain server-reflexive candidates but does not relay traffic. TURN is not implemented/authorized; relay candidates are rejected. Symmetric NAT, restrictive firewalls, browser local-network restrictions or UDP blocking can still prevent joining. Public rendezvous alone does not solve NAT. Test actual different devices/networks and record selected ICE path; if direct fails, propose separate TURN approval and cost/security review. Do not advertise Internet-wide reliable pairing yet.
5. DM starts exact adventure and saved party locally with one button. On Create invitation, health/offer/room creation must complete before QR. Reader/Projection/Player joins via token fragment; DM explicitly approves. No provider input/account required for either role. Local host remains writable even if Internet is absent; invitation separately needs network. Reissue after expiry/restart; old invitation not restored. UI may subscribe to `watchInvitation(id, listener)` for waiting/paired/failed; paired means an actual pending member, not approval.

## Protocol, capacity and privacy

- Two opaque random 128-bit token parts (room ID + encryption key) form the 64-hex invitation fragment. Host uses independent 256-bit bearer; guest authorization is derived from secret; service retains hashes. AES-GCM encrypts offer and answer with room/type binding. RTC answer HMAC binds exact SDP/fingerprints, role, invite and expiry; one response claim. Only ciphertext + room/auth hashes + expiry in server RAM. No game payload or durable game DB. TLS is still mandatory.
- Max 64 concurrent rooms globally, 10-minute maximum expiry, 128 KiB HTTP body, 120,000-char ciphertext, 12 creates/min and 1500 requests/min per observed socket address, 2048 bounded rate buckets, 128 connections and request/header timeouts. Capacity rechecked after asynchronous reads; answer cannot attach to expired/deleted room. No trust in spoofable forwarded IP. Behind a shared proxy, IP quotas may aggregate clients; pilot sized for one personal table, not a multi-tenant production guarantee. 750ms host polling reduces five simultaneous invitations to ~400 requests/min before preflight. Existing game traffic stays direct on the encrypted DataChannel; no periodic cloud game-state polling.
- Expired rooms swept on requests and every 30s; consumed room deleted; restart discards pending rooms. Client retries transient poll failures until invite expiry; unrecoverable errors surface through status. Revoked/denied/ended peers are authorization-denied immediately and transport retired after a bounded lease grace so terminal status can arrive. No new approvals without explicit owner action.
- Explicit test-only Node probe on exact server blob `50b8b1ce7cb7fd825cb1508d1d8e8e773fcdc5306e14789db72cc7c23b086974`: 20 assertions PASS on local Node 22.16 HTTP with hosted bind and synthetic HTTPS Origin. CORS, host/guest separation, one answer, altered replay, deletion, TTL, size bound. Not a real HTTPS/Render/WebRTC/browser proof. No automatic test workflow; no manual CI dispatch.

## Remaining real acceptance

Actual public HTTPS provider configuration/health, real QR on distinct devices, selected ICE path on LAN and separate Internet networks, endpoint restart and re-pair, image handout UI/authorization, local owner offline UI, physical selected directory recovery. Approve only the pilot provider/endpoint and optional STUN; no automatic paid upgrade, TURN, cloud game state or release.
