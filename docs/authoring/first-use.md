# First use — candidate quick start

This guide is for the functional candidate, not a released product. See [current checkpoint](../checkpoint/direction.md) for verified runs and exact candidate. The public main branch can still contain only project documentation; a successful docs Pages build does not prove that the app is deployed.

## Run locally

Requires Git supporting this repository's object format, Node 24.23.0 (see .nvmrc), npm, and a writable local folder. Obtain the exact approved/test candidate from the integration branch, not main until Direction publishes the application. Check the SHA against the checkpoint. Git clone/fetch must use a Git version supporting the repository's SHA-256 object format if required. From the checked-out source:
```sh
npm ci
npm run build
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```
Open http://127.0.0.1:4173/session-companion/. Keep the terminal running. This serves the actual production build, not a file:// HTML page. Use local mode without cloud configuration. If only a dist ZIP is supplied, use a trusted static HTTP server with the dist content served at /session-companion/; do not open index.html directly. No public network binding required. Backup browser-local data before clearing site storage or changing origin. Use the same origin to resume work.

## Create or import an adventure

Open Adventures, import a .scadventure package, open Reader, consult Reference and Map for mapped packages. Use Adventure Studio -> New draft -> Blank (v1), Mapped (v2), or Interactive (v3); edit source/structure/maps/interactions and save changes. Use Validate / review; repair reported errors, inspect actual Reader/Map preview, explicitly approve a valid target revision, download approved package and import approved revision into Library. When forking, original bytes remain unchanged until you explicitly set the manifest to the new target revision; save and validate before approval. Draft backups and native library backups are separate. A restore can replace the respective archive; keep exports first.

## Use the authoring kit with an external AI

Open Studio -> Authoring kit and obtain the version matching the candidate. Give the AI that ZIP plus your brief; ask it to follow the included AI workflow, narrative/spatial standards, real schemas/registry and supported interaction contracts. It should produce declared native source and run the actual shared validator when available, never claim validation without evidence. For source directories, from the exact repo:
```sh
node scripts/adventure.mjs pack ./my-source ./my-adventure-r1.scadventure
node scripts/adventure.mjs validate ./my-adventure-r1.scadventure
```
Pack refuses overwrite. Do not provide private source to public GitHub. Inspect the actual rendered map and Reader, then review and approve; validation alone does not prove narrative or architectural quality. Keep source, package and kit version together.

## Run a table session

Local prep and map projection need no account. Import character JSON (native or supported Foundry actor shape), review diagnostics and use the existing character sheet. Do not assume complete Foundry parity; retain original exports. Map reveal and projection are independent of Reader navigation. Physical dice and manual adjudication remain central.

For a shared session, use Live session only after a dedicated service has been configured and qualified. All devices must use the same service URL and public publishable key; never enter a privileged key. DM authenticates, selects exact local adventure revision and characters, uses Create and upload, creates pairing invitations and approves each device with the intended role. Guests request pairing with code/link/QR; assign each Player its own character. Reader and Projection have independent permissions and navigation. Revoke devices as needed; disconnect/reconnect to confirm current authorized state. Shared F tools require the migration-capable actual server and exact qualified UI; online handouts currently text only, not remote images. Keep local-only features separate from shared state. Export D live backup, exact adventure package and separate F tools backup; restore into a fresh session identity and reapprove participants. Never share credentials or active invitation codes in screenshots.

## Before first real game

Check the exact current candidate and documented limitations, then try importing/reading, independent projection, character resources, Studio save/approve/export, manual tools, reconnect and backup on the devices you will use. If no approved hosted service exists, use local-only mode; do not try to connect unrelated Supabase projects. Report actionable defects with exact version, device/browser, operation, expected and actual outcome, omitting private source and tokens.
