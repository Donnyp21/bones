# ClaimCheck — Design

Implements `requirements.md`. Verdict rules, evidence standards, and the
pipeline itself come from the skeleton and `.kiro/steering/` — ClaimCheck
introduces no new verdict logic.

## Architecture

```
claims.json ──► parse ──► bind ──► skeleton runPipeline ──► report + digest
                validate   evidence   intake → evidence →
                specs      → collectors  checks → verdict → report
```

ClaimCheck is a thin adapter: it owns the document format, the binding of
evidence specs to skeleton collectors, source fetching, and the CLI. Every
verdict is produced by `@bones/skeleton` unchanged.

## Modules (`app-claimcheck/src/`)

| File | Responsibility |
|---|---|
| `input.ts` | `ClaimCheckInput` / `EvidenceSpec` types, `parseClaimCheckInput(raw)` (structural validation, throws `ClaimCheckInputError` listing all problems), `toPipelineArgs(parsed)` → `{ input: RunInput, collectors: CollectorEntry[] }` with `evidence` stripped from claims. |
| `run.ts` | `runClaimCheck(parsed, deps)` — calls the skeleton `runPipeline` with the bound collectors; `localFetcher(baseDir)` — http(s) via fetch, anything else read as a file relative to `baseDir`; `summarizeVerdicts(verdicts)` → counts + exit code per Req 3.3. |
| `cli.ts` | CLI entry: argv parsing (`<claims.json> [--out f] [--json f]`), reads + parses the document, runs it with `localFetcher` rooted at the document's directory, prints the report to stdout, the summary to stderr, exits 0/1/2. |
| `index.ts` | Public exports for library use. |

## Input format

```json
{
  "title": "Scout report fact-check — 2026-11-29",
  "claims": [
    {
      "id": "submission-status",
      "kind": "value",
      "subject": "HIGHWATER submission status on make.fun",
      "expected": "finished",
      "evidence": [
        { "type": "json", "source": "evidence/submission-record.json", "path": "status" }
      ]
    },
    {
      "id": "report-mentions-verified",
      "kind": "text",
      "subject": "Scout notes describe the submission as API-verified",
      "expected": "API-verified",
      "evidence": [{ "type": "text", "source": "evidence/scout-notes.txt" }]
    },
    {
      "id": "checked-by-hand",
      "kind": "value",
      "subject": "Reviewer sign-off recorded inline",
      "expected": true,
      "evidence": [{ "type": "inline", "value": true }]
    }
  ]
}
```

## Check composition

The skeleton registers two built-in checks for kind `value`: exact-value
and numeric-value. numeric-value is inconclusive for non-numeric expected
values, and the verdict engine requires every result to pass for VERIFIED —
so with both registered, a string claim could never verify (pass +
inconclusive → UNVERIFIABLE). ClaimCheck therefore registers one composite
`value` check (`src/run.ts`) that delegates by the expected value's type:
numbers → numeric-value (honors tolerance), everything else → exact-value,
returning the delegated result untouched. Composition, not new verdict
logic; the skeleton is unmodified. Callers may inject a different registry
via `ClaimCheckDeps.registry`.

## Evidence binding

Each evidence entry becomes exactly one skeleton input, bound to its claim
(the same `onlyFor` idiom the skeleton's own pipeline test uses):

- `inline` → one entry in `RunInput.inlineEvidence` under the claim id.
- `json` → `jsonPathCollector("cc:<claimId>:<n>", source, path)` wrapped so
  it collects only for that claim.
- `text` → `textCollector("cc:<claimId>:<n>", source)` wrapped the same way.

Binding matters: collectors otherwise apply to every claim of a matching
kind, which would let one claim's source masquerade as another's evidence.

## Exit codes

- `0` — run completed, no CONTRADICTED claim.
- `1` — run completed, at least one CONTRADICTED claim.
- `2` — usage error or malformed input (nothing was verified).

## Worked example (`examples/scout-report/`)

A scout-report fact-check built from real artifacts of our own pipeline (a
verified make.fun submission record, a Contextgraph node snapshot), plus
deliberate flaws so all three verdicts appear:

| Claim | Evidence | Expected verdict |
|---|---|---|
| `submission-id` | `evidence/submission-record.json` → `id` | VERIFIED |
| `submission-status` | same → `status` | VERIFIED |
| `prize-pool` | same → `prize_usd` (record says 1000, claim says 2000) | CONTRADICTED |
| `ctx-node-claim` | `evidence/supply-snapshot.json` → `claimable` | VERIFIED |
| `notes-mention-verified` | `evidence/scout-notes.txt` (contains-text) | VERIFIED |
| `payout-receipt` | `evidence/payout-receipt.json` — deliberately absent | UNVERIFIABLE |
| `unbacked-claim` | no evidence named | UNVERIFIABLE |

## Testing

- `test/input.test.ts` — parse acceptance/rejection per Req 1; binding:
  evidence stripped from claims, inline mapping built, a bound collector
  returns items only for its own claim.
- `test/run.test.ts` — end-to-end over the bundled example with a fixed
  clock: exact verdict per claim, digest shape + reproducibility, report
  contains verdicts and pointers, summary counts and exit codes.
