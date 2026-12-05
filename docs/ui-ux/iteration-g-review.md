# Iteration G — Maintainer review

2026-12-05. Exact captured production candidate: `13a5eca2e0d717e6b29629c2be56d40710a6f48e95569db3b21238a0c1cf8857`. UI corrections are newer and require composed qualification; no human visual approval or release claim.

## Delivered review assets
- Session-Companion-G-galleria.zip, SHA-256 `71f4d4bb4a3038ed2934104a8318bc5ef00c16703af44239911793efaf58af0e`. Offline index, area/browser/viewport/theme filters, keyboard navigation, original PNG files and provenance manifest. 438 production screenshots: Foundation 63, A 198, B 63, C 90, D 15, F 9. Separate actual SSR references: E 10, F 18; not browser screenshots. E browser captures unavailable. ZIP integrity verified.
- Session-Companion-G-anteprima.zip, SHA-256 `5e3adcde18820ed83100bfc9a204093be1cc0f9277cc65585630309a7e6dacef`. Exact dist cross-checked from Foundation and C, public-only loopback server, 42-file integrity inventory, exact kit 1.1.0 (128 entries verified), original synthetic sluice-switch adventure. Extract, node preview.mjs --verify, node preview.mjs, open http://127.0.0.1:4173/session-companion/. No npm install. Integrity and 36 HTTP public resources verified; private paths 404 and POST 405. Local Chromium blocked ERR_BLOCKED_BY_ADMINISTRATOR; actual interactive local run not claimed. No hosted endpoint.

## Original CI sources
- Foundation matrix/build: [47532613569 / 15938318776](https://github.com/danilo-aversa/session-companion/actions/runs/47532613569/artifacts/15938318776).
- A: [15938306924](https://github.com/danilo-aversa/session-companion/actions/runs/47532613569/artifacts/15938306924); B: [15938094480](https://github.com/danilo-aversa/session-companion/actions/runs/47532613569/artifacts/15938094480); C: [15937209213](https://github.com/danilo-aversa/session-companion/actions/runs/47532613569/artifacts/15937209213).
- D: [15938317371](https://github.com/danilo-aversa/session-companion/actions/runs/47532613571/artifacts/15938317371).
- E/F: [15938391445](https://github.com/danilo-aversa/session-companion/actions/runs/47532613653/artifacts/15938391445), [15938207250](https://github.com/danilo-aversa/session-companion/actions/runs/47532613653/artifacts/15938207250), [kit 15938391449](https://github.com/danilo-aversa/session-companion/actions/runs/47532613653/artifacts/15938391449).

## Corrective UI work
`af4f4607`, `7d0736a7`: local camera state isolates viewport from parent updates; explicit projection publication result and preserved draft; initial validated blackout and BFCache resubscription; owner tools retained across tabs with stale poll/operation fencing; definite predispatch versus ambiguous receipt handling; restore UID recheck; accessible source textarea label. Coordinate with Dev D receipt refresh/initial blackout changes and QA actual selectors. QA openTools helper must accept already-mounted/open shared tools without forced reinitialization. No change of visual baseline or new application feature.

## Remaining gates
Exact 13a5eca2 Foundation 169 unit/107 production/24 A PASS, C PASS; B Chromium 493.3/29.6/104.4, Firefox 467/29/114, WebKit 692/128/179 ms (render/action/projection). WebKit action exceeds unchanged 100 ms. E Node 49/49, E production 0/15 selector timeout (QA corrected role locator, UI explicit label). Shared F transport 3/3, production 0/3 (C/F projection after send, W HP); local F gate reached, initial popup expectation failed. D C standalone response assertion unresolved, F/W passed. New UI composition, physical devices, human review pending. HOLD.
