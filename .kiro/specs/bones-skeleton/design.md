# BONES Skeleton — Design

Implements `requirements.md`. All rules referenced from `.kiro/steering/`.

## Architecture

```
claims ──► intake ──► evidence ──► checks ──► verdict ──► report
           validate    collect      run         apply       render +
           + register  + normalize  registered  rules       sha256 digest
```

One orchestrator, `runPipeline`, wires the stages. Each stage is independently testable.

## Modules (`packages/skeleton/src/`)

| File | Responsibility |
|---|---|
| `types.ts` | Core types: `Claim`, `EvidenceItem`, `CheckResult`, `Verdict`, `VerdictRecord`, `RunInput`, `RunOutput`. |
| `intake.ts` | `validateClaimSet(claims)` — schema validation per Req 1; throws `IntakeError` with all problems listed. |
| `evidence.ts` | `EvidenceStore` (register/collect), collector interface, built-in collectors: `inlineCollector`, `jsonPathCollector` (extract a value from a JSON document by path), `textCollector` (whole-text source). Fetching is injected (`Fetcher` type) so tests run offline. |
| `checks.ts` | `Check` interface + registry; built-in checks: `exactValueCheck` (typed equality), `numericValueCheck` (equality within claim tolerance), `containsTextCheck` (case-sensitive substring for text claims). |
| `verdict.ts` | `computeVerdicts(claims, resultsByClaim)` — pure implementation of verdict-rules.md rules 1–3 and invariant I6. |
| `report.ts` | `renderReport(run)` — Markdown rendering + `digestRun(run)` — SHA-256 over canonical JSON (stable key order via a canonical stringify). |
| `pipeline.ts` | `runPipeline(input, deps)` — orchestrates the five stages; `deps` injects clock + fetcher. |
| `mcp-server.ts` | Minimal MCP stdio server (JSON-RPC 2.0, newline-delimited): `initialize`, `tools/list`, `tools/call` for `run_verification`. No external SDK — Node stdlib only. |
| `index.ts` | Public exports. |

## Data model

```ts
interface Claim {
  id: string;                 // unique within a set
  kind: string;               // e.g. "value", "text", app-defined kinds
  subject: string;            // what the claim is about
  expected: string | number | boolean;
  tolerance?: number;         // for numeric claims
  note?: string;
}

interface EvidenceItem {
  source: string;             // URL, file path, "inline", chain ref
  locator: string;            // JSON path, line range, "claim:<id>", ...
  value: string | number | boolean | null;  // null = inconclusive item
  inconclusive?: string;      // reason when value is null
  collectedAt: string;        // ISO timestamp from injected clock
}

interface CheckResult {
  checkId: string;
  claimId: string;
  outcome: "pass" | "fail" | "inconclusive";
  pointers: { source: string; locator: string }[];
  detail: string;             // human-readable: what was compared
}

type Verdict = "VERIFIED" | "CONTRADICTED" | "UNVERIFIABLE";

interface VerdictRecord {
  claimId: string;
  verdict: Verdict;
  results: CheckResult[];     // all applicable check results
  pointers: { source: string; locator: string }[];  // union of result pointers
}
```

## Verdict algorithm (verdict.ts)

For each claim, gather its applicable check results:

1. If any result is `fail` **with ≥1 pointer** → CONTRADICTED.
2. Else if ≥1 result exists, **all** results are `pass`, and the union of pointers is
   non-empty → VERIFIED.
3. Else → UNVERIFIABLE. (Covers: no results, any inconclusive, a fail without pointers,
   passes with zero pointers.)

This satisfies invariants I1–I6 by construction; the PBT suite proves them over
generated inputs rather than trusting the construction.

## Report + digest

Canonical JSON: object keys sorted recursively, arrays in run order, no whitespace.
Digest = SHA-256 hex of the canonical form of `{ claims, verdicts, generatedAt }`.
The Markdown report ends with a `## Signature` section containing the digest and the
verdict counts. Same inputs + same clock ⇒ byte-identical report (Req 5.3).

## MCP server

Newline-delimited JSON-RPC over stdio. Methods: `initialize` (returns protocolVersion
`2024-11-05`, serverInfo `bones-skeleton`), `notifications/initialized` (ignored),
`tools/list` (one tool: `run_verification`), `tools/call` (runs `runPipeline` with the
built-in checks over the supplied claims + inline evidence; returns verdicts + digest as
JSON text content). Unknown methods get a JSON-RPC error, never a crash.

## Testing

- Unit tests per module under `packages/skeleton/test/`.
- `verdict.properties.test.ts` — fast-check properties for invariants I1–I5: generated
  claims/results, asserting no-evidence ⇒ never VERIFIED, determinism, pointer presence,
  totality.
- `pipeline.test.ts` — end-to-end fixture run: one VERIFIED, one CONTRADICTED, one
  UNVERIFIABLE claim; digest stable across two runs with a fixed clock.
- `mcp.test.ts` — spawns the server logic in-process via a fake transport: initialize +
  tools/list + one tools/call round-trip.
