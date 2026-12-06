# Iteration A — supplemental isolated UI tests
2026-12-05. Exact integrated candidate fbdc2e85d5611972d6018d7302444c89852bad1a20f3cf4e8643fb5a670e63af, UI runtime dff566ea604151356029adf621f3fcbd853a7b32ca33009621d49adadf02e186. Local pinned full React/browser environment unavailable (Node 22.16, TypeScript 5.8.3, no npm cache; no bypass). Independently copied these exact Git SHA256 blobs and recomputed Git object hashes (all equal):
- src/views/adventure-presentation.ts 741f5b6f7139a0fe3d5dc384fb7234cef4613907b5db41177b5b6b3e23ff95d9
- src/views/reader-state.ts f94b068aa0ace220cc0ce2160c449b7f35736e189b05275919a94258728457e7
- src/domain/adventure/contracts.ts 5070e5b4ec20df078e6b6192462e5330a18fe56057e42934e8492407f7b74b85
- src/app/native-router.ts 73bf874522f5862fabd27ba5fd037f9fd663c468123b794f672451bf971572bf

Actual tsc --target es2022 --module commonjs --moduleResolution node --strict --noUncheckedIndexedAccess --exactOptionalPropertyTypes --outDir compiled over these four unchanged source files: PASS. Actual Node test harness executed compiled code: 8/8 PASS, 0 FAIL, 0 SKIP.
1. Ordered stable positions across duplicate section IDs in different chapters.
2. Initial/persisted resume and explicit target priority.
3. Invalid explicit target remains missing; invalid saved position falls back.
4. Type participates in canonical entity identity.
5. Search target routes roundtrip through actual Development nativeHash/readNativeRoute; incomplete hits rejected.
6. Unicode preview and exact binary export Blob copy.
7. Actual queue orders A→B→A when first async operation is deferred.
8. Rejected write does not poison next operation; independent revisions progress.

These are supplemental pure presentation/ordering checks, not browser persistence or end-to-end qualification. The Vitest unit suite contains equivalent committed regression tests. Integrated #26/run 47505162551 is authoritative for runtime, actual IDB, screenshots and browser QA. Older #25/run 47505163061 diagnostic passed strict project typecheck, unit, authoring CLI and production build; lint and independent Node failed, diagnosis pending completed logs. Do not claim final green or visual approval. No main merge/deploy.
