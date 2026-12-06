# Foundation — final visual qualification, first review
Date: 2026-12-04. Reviewer: CHAT 02 (AI UI/UX reviewer, not human maintainer approval).
Mandate: #3 / Direction comment 7424273677. Scope: actual production screenshots, no new features; preserve accepted functional qualification.

## Provenance
- Exact green diagnostic candidate: 7a983fc816a25c75506973d51e2245dca9bf179e67da8386213efebc18390f3d; CI 47424166378; artifact 15889379672.
- Downloaded through authorized GitHub connector, ZIP size 15,506,346 bytes; independently recomputed SHA256 86ba5de1a621f9d23c5155ead55b82a33eb5e6b367c69c2f8976b58e0eb185e6; zipfile.testzip() returned None. 63 named QA images (3 engines × 3 viewport sizes × 7 states), 63 duplicate attachments, six Development diagnostic images. Contact sheets derived only for visual inspection; originals unchanged.
- Prior integrated green 6bc104907d227287e99ba6cb7fb10aac98bee018b4678d39155c739d3de4972c run 47422987954: 46 unit, 15 Development browser, 64 Node QA, 9 dev QA, 71 production PASS, 1 explicit WebKit offline emulation SKIP, A→B 3/3, audit 0. No repeated broad functional runs initiated by UI.

## Review and disposition of old images
Examined actual light empty/error/detail/confirmation, light/dark settings, dark selected detail across desktop 1440×900, tablet 820×1180 and phone 390×844, plus Dev settled diagnostics. Neutral shell, theme contrast, file controls, selection/navigation hierarchy, backup warning, error feedback and full title detail are generally clear. Browser-native file labels and antialiasing vary; no defect inferred from those differences. FullPage captures of native modal show backdrop only over viewport, not entire document; this is capture behavior, not a clickable-background defect.
**Reject prior baseline set**: two Chromium dark-detail images are demonstrably wrong/truncated (not evidence of failed product navigation). Independent Dev diagnostic shows full settled content and footer/delete reachable.
| Engine | QA phone PNG | Settled Dev phone PNG | QA tablet PNG | Settled Dev tablet PNG |
|---|---:|---:|---:|---:|
| Chromium | 390×1218 | 390×1830 | 820×1180 (empty detail) | 820×1416 |
| Firefox | 390×1830 | 390×1830 | 820×1416 | 820×1416 |
| WebKit | 390×1800 | 390×1800 | 820×1393 | 820×1393 |
Dev diagnostics use their own synthetic fixture and do not replace QA references.

## Demonstrated production issue
The valid 256-W title was rendered three/four times unbounded. Actual phone screenshots show the success banner fills 372 px (Chromium/Firefox) and 360 px (WebKit) of a 844 px viewport: measured from exact #e6f4e9 background runs covering >40% image width, spans y=331–702 and 329–688 respectively. One row fills the list and its bottom/ID is cut off until nested scrolling. Full modal title makes the irreversible-action warning and confirmation buttons unnecessarily distant. The complete title belongs in the detail view; no need to change domain limit or truncate stored data.
Scoped production patch 21fe099e7131658b60712daad338c59c55ad6d89f37c94367eceea9a771fbd2a changes only src/ui/styles.css (+9) and src/views/Workspace.tsx (+11/-4): concise success notice, two-line list title and three-line modal title visually clamped, full DOM/accessible title and native tooltip retained, exact ID and distinct warning shown. Full detail title, persisted data, routing and conditional atomic delete unchanged. QA checks actual full accessible name, exact title, row bounds, stable ID, modal warning/action in viewport, exact export fidelity, state-specific assertions and full PNG dimensions. New UI source requires targeted regression/capture and separate reviewed reference comparison.

## Acceptance boundary
No old image promoted; new capture must contain all 63 exact, settled images, verified provenance, and review of each representative state. QA owns binary reference manifest and compare. UI review is not human approval; Direction retains acceptance. Physical iOS/Android/iPad and Pages validation remain outside this visual browser evidence. No merge/deploy, manual dispatch, or local browser policy bypass.
