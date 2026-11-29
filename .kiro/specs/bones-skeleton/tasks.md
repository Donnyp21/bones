# BONES Skeleton — Tasks

Implements `requirements.md` per `design.md`. Check off as completed.

## 1. Workspace scaffolding
- [ ] 1.1 Root `package.json` (npm workspaces: `packages/*`, `app-claimcheck`, `app-mintguard`), `tsconfig.json` (strict, ESM), `.gitignore` (node_modules, dist — never `.kiro`).
- [ ] 1.2 `packages/skeleton/package.json` (`@bones/skeleton`), placeholder folders + READMEs for `app-claimcheck/` and `app-mintguard/`.
- [ ] 1.3 Root `README.md`: what BONES is, layout, how to run tests.

## 2. Core types + intake (Req 1)
- [ ] 2.1 `src/types.ts` with the design's data model.
- [ ] 2.2 `src/intake.ts`: `validateClaimSet` (required fields, unique ids, typed `expected`).
- [ ] 2.3 Unit tests for intake (valid set, missing field, duplicate id).

## 3. Evidence (Req 2)
- [ ] 3.1 `src/evidence.ts`: `EvidenceStore`, collector interface, injected `Fetcher`.
- [ ] 3.2 Built-in collectors: inline, JSON-path, whole-text; failures become inconclusive items.
- [ ] 3.3 Unit tests (JSON-path hit, JSON-path miss, fetch failure → inconclusive).

## 4. Checks (Req 3)
- [ ] 4.1 `src/checks.ts`: `Check` interface + registry.
- [ ] 4.2 Built-in checks: exact value, numeric-with-tolerance, contains-text.
- [ ] 4.3 Unit tests per check, including determinism (run twice, deep-equal).

## 5. Verdict engine (Req 4)
- [ ] 5.1 `src/verdict.ts`: `computeVerdicts` implementing verdict-rules.md.
- [ ] 5.2 Unit tests for rules 1–3 + the conflict rule I6.

## 6. Report (Req 5)
- [ ] 6.1 `src/report.ts`: canonical stringify, `digestRun`, `renderReport`.
- [ ] 6.2 Unit tests: digest stability, pointer presence for VERIFIED/CONTRADICTED sections.

## 7. Pipeline + PBT (Req 4, 5)
- [ ] 7.1 `src/pipeline.ts`: `runPipeline` with injected clock + fetcher; `src/index.ts` exports.
- [ ] 7.2 `test/verdict.properties.test.ts`: fast-check properties for invariants I1–I5.
- [ ] 7.3 `test/pipeline.test.ts`: end-to-end fixture (VERIFIED + CONTRADICTED + UNVERIFIABLE), digest reproducible.

## 8. MCP server (Req 6)
- [ ] 8.1 `src/mcp-server.ts`: stdio JSON-RPC server, `run_verification` tool; runnable via `npm run mcp`.
- [ ] 8.2 `test/mcp.test.ts`: initialize + tools/list + tools/call round-trip.

## 9. Verify + commit
- [ ] 9.1 `npm install`, `npm test` green, `npx tsc --noEmit` clean.
- [ ] 9.2 Check off completed tasks here; commit + push.
