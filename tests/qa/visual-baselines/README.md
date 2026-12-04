# Reviewed visual references
The authoritative matrix is 63 images: Chromium/Firefox/WebKit × desktop 1440×900, tablet 820×1180, phone 390×844 × seven states (light empty/detail/confirm/error/settings and dark settings/detail). Do not use prior incomplete or wrong-state PNGs. Capture and compare are distinct.

## Capture
On the exact composed non-main candidate, pinned Node/dependencies and Playwright engines:
```sh
QA_CANDIDATE_SHA="$(git rev-parse HEAD)" QA_VISUAL_MODE=capture npx playwright test -c tests/qa/production.config.mjs --grep 'F08/F09' --output test-results/qa-visual
```
The test asserts explicit route/theme/selected title/summary/delete, list ID and clamping, modal warning/actions, offline readiness, document layout and actual scroll stability (bounded position, not forced top), complete PNG dimensions, exact portable backup fidelity. Retain the 63 original PNGs, nine JSON capture manifests, exact build and runner logs in one CI artifact. Verify reported archive SHA256 before extraction.
```sh
node tests/qa/stage-visual.mjs <extracted-artifact> <new-staging-dir> <exact-candidate-sha> <run-id> <artifact-id> <verified-archive-sha256>
```
Staging preserves original bytes and writes capture-inventory.json with per-image SHA256/dimensions/scroll position, exact candidate/run/artifact/digest and browser/runtime environment; it never creates approval. Missing/duplicate/stale/wrong-dimension/corrupt images and mixed browser environments fail. Actual decoded PNGs must also be visually inspected.

## Review and promotion
Review all actual states with UI/UX and QA; preserve signed-off human maintainer review in GitHub issue/PR with exact candidate, archive and inventory identity. UI-role/AI visual assessment does not itself constitute human signoff. No approval placeholders. Only after explicit actual review and approval of the 0.5% proposed differing-pixel tolerance, copy the approved bytes under <browser>/<viewport>-<state>.png and commit review.json based on the verified inventory plus approval:
```json
{
  "approval": {
    "reviewedBy": "<actual human reviewer>",
    "reviewedAt": "<ISO date/time>",
    "evidenceUrl": "<actual GitHub issue/PR approval comment>",
    "humanReview": true,
    "maxDiffPixelRatio": 0.005
  }
}
```
This is an illustrative fragment, not evidence. Keep version/candidateSha/runId/artifactId/archiveSha256/environments/references exactly from validated inventory. Preserve binary PNGs in Git whenever possible. A temporary verified artifact-backed directory can be used via QA_VISUAL_REFERENCE_ROOT; this does not change committed review.json or erase archive expiry/durability limitations. Never regenerate reference images to satisfy a failure.

## Compare
```sh
QA_CANDIDATE_SHA="$(git rev-parse HEAD)" QA_VISUAL_MODE=compare npx playwright test -c tests/qa/production.config.mjs --grep 'F08/F09' --output test-results/qa-visual-compare
```
Reference preflight checks the complete matrix, SHA256 and dimensions, explicit review and exact browser/runtime metadata. Each actual settled screenshot must match dimensions and recorded scroll position and stay within the approved 0.5% differing-pixel ratio. Snapshot updates are disabled. Keep comparison candidate SHA, exact build hash inventory, logs and images/diffs. Independent comparison does not imply physical-device verification or actual Pages deployment. Future visual changes require fresh human review when references are deliberately changed.
