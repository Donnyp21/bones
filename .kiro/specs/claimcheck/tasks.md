# ClaimCheck — Tasks

Implements `requirements.md` per `design.md`. Check off as completed.

## 1. App scaffolding
- [x] 1.1 `app-claimcheck/package.json`: name, scripts (build/test/typecheck/demo), dependency on `@bones/skeleton`, devDeps mirroring the skeleton (typescript, vitest, @types/node).
- [x] 1.2 `tsconfig.json` + `tsconfig.build.json` + `vitest.config.ts` mirroring the skeleton's.

## 2. Input format (Req 1)
- [x] 2.1 `src/input.ts`: `EvidenceSpec` / `ClaimCheckInput` types + `parseClaimCheckInput` with full problem listing.
- [x] 2.2 `toPipelineArgs`: strip `evidence`, build inline map, bind json/text collectors per claim.
- [x] 2.3 Unit tests in `test/input.test.ts`.

## 3. Run + fetch (Req 2, 3)
- [x] 3.1 `src/run.ts`: `localFetcher(baseDir)` (URL → fetch, else file relative to baseDir).
- [x] 3.2 `runClaimCheck` over the skeleton pipeline; `summarizeVerdicts` with exit-code rule.
- [x] 3.3 `src/index.ts` exports.

## 4. CLI + example (Req 4)
- [x] 4.1 `src/cli.ts`: argv, report to stdout, summary to stderr, `--out` / `--json`, exit codes 0/1/2.
- [x] 4.2 `examples/scout-report/`: claims.json + bundled evidence producing VERIFIED / CONTRADICTED / UNVERIFIABLE.
- [x] 4.3 `test/run.test.ts`: end-to-end verdicts, digest reproducibility, summary/exit codes.

## 5. Verify + commit
- [x] 5.1 Full suite green (`npm test` at root: skeleton 47 + ClaimCheck tests), typecheck clean.
- [x] 5.2 Demo run captured; README (app + root layout) updated.
- [x] 5.3 Check off tasks; commit + push.
