# ClaimCheck

An app built on `@bones/skeleton` that verifies sets of factual claims (from
documents, scout reports, submission records) against the evidence each claim
names, and prints the skeleton's signed verdict report.

Every claim resolves to exactly one verdict — **VERIFIED**, **CONTRADICTED**,
or **UNVERIFIABLE** — with the evidence pointers behind it. ClaimCheck adds no
verdict logic of its own: intake, evidence collection, checks, the verdict
engine, and the signed report all come from the skeleton. ClaimCheck owns the
input format that binds claims to evidence sources, source fetching, and a
CLI. Spec: `.kiro/specs/claimcheck/` in the repo root.

## Input format

One JSON document: a `claims` array in the skeleton's claim schema, where
each claim may carry an `evidence` array naming its sources:

```json
{
  "title": "Scout report fact-check",
  "claims": [
    {
      "id": "submission-status",
      "kind": "value",
      "subject": "HIGHWATER submission status on make.fun",
      "expected": "finished",
      "evidence": [
        { "type": "json", "source": "evidence/submission-record.json", "path": "status" }
      ]
    }
  ]
}
```

Evidence entries:

| Type | Fields | Meaning |
|---|---|---|
| `inline` | `value` | The evidence value is stated in the document itself. |
| `json` | `source`, `path` | Fetch the source, read the scalar at the JSON path. |
| `text` | `source` | Fetch the source; the whole text is the evidence (for `text` claims). |

Sources are URLs (`http://` / `https://`) or file paths resolved relative to
the claim-set document. A source that cannot be read makes its claim
UNVERIFIABLE — never a crash, never a pass.

## Run the demo

```bash
npm install        # from the repo root, once
npm run demo -w @bones/claimcheck
```

Runs the bundled example in `examples/scout-report/` — a fact-check of a
scout report about a real, API-verified make.fun submission (HIGHWATER,
make-minecraft-01) and a Contextgraph node snapshot. The report deliberately
contains all three verdicts: 4 VERIFIED, 1 CONTRADICTED (the scout overstated
the prize pool: $2,000 claimed, $1,000 in the record), 2 UNVERIFIABLE (a
payout receipt that isn't in the bundle, and a claim with no evidence named).

## CLI

```bash
npm run build -w @bones/claimcheck
node app-claimcheck/dist/cli.js <claims.json> [--out report.md] [--json run.json]
```

The Markdown report goes to stdout, a one-line verdict summary to stderr.
Exit codes: **0** = no claim contradicted, **1** = at least one CONTRADICTED,
**2** = usage error or malformed input. (The bundled demo exits 1 by design;
the `demo` script absorbs that.)

## Library use

```ts
import { parseClaimCheckInput, runClaimCheck, localFetcher } from "@bones/claimcheck";

const parsed = parseClaimCheckInput(rawJson);
const output = await runClaimCheck(parsed, { fetcher: localFetcher(baseDir) });
// output.verdicts, output.digest, output.report — the skeleton RunOutput
```

One composition note: ClaimCheck registers a single composite `value` check
that delegates numeric claims to the skeleton's numeric-value check and all
others to exact-value — with both built-ins registered, a string claim could
never be VERIFIED (pass + inconclusive). See `.kiro/specs/claimcheck/design.md`.

## Tests

```bash
npm test -w @bones/claimcheck
```

38 tests: input parsing/validation, evidence binding (a source named for one
claim never leaks into another), end-to-end verdicts over the bundled example
(both in-memory and from the real files on disk), digest reproducibility, and
the exit-code rules.
