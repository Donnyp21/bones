# BONES — Tech Steering

## Stack

- Node.js 24, TypeScript (ESM, `type: module`), npm workspaces monorepo.
- Skeleton core: `packages/skeleton/` (package name `@bones/skeleton`).
- Apps: `app-claimcheck/`, `app-mintguard/` — thin layers over the skeleton.
- Tests: Vitest + fast-check (property-based tests are a first-class citizen here).
- No runtime dependencies for the skeleton core beyond Node's standard library
  (`node:crypto` for report digests). Dev-only dependencies (typescript, vitest,
  fast-check, tsx) are fine.

## Layout rules

- The skeleton never imports from an app. Apps import from `@bones/skeleton` only.
- Every pipeline stage is a pure function or a small class with injected dependencies
  (fetchers, clocks) so tests can run fully offline and deterministically.
- All timestamps inside a report come from an injected clock, never `Date.now()` inline,
  so identical inputs produce byte-identical reports.

## Code rules

- TypeScript strict mode. No `any` without a comment saying why.
- Every exported function has a short doc comment stating its contract.
- Checks must be deterministic: same claim + same evidence ⇒ same result, always.
- Errors in collectors become `inconclusive` evidence, never thrown exceptions that
  crash a run; a failed fetch must not silently become a "pass".

## Testing rules

- The verdict engine ships with property-based tests for the invariants in
  `verdict-rules.md`. A change to the verdict engine that is not accompanied by a
  passing PBT run is not done.
- Unit tests per stage; integration test = one full pipeline run over fixture data.
