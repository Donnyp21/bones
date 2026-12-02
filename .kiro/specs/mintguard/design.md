# MintGuard — Design

Implements `requirements.md`. Verdict rules, evidence standards, and the
pipeline itself come from the skeleton and `.kiro/steering/` — MintGuard
introduces no new verdict logic.

## Architecture

```
address ──► validate ──► checklist claims ──► skeleton runPipeline ──► report + digest
            (EIP-55)      + bound collectors    intake → evidence →
                          (RPC + Sourcify)      checks → verdict → report
```

MintGuard is a thin adapter, like ClaimCheck: it owns address validation,
two read-only data clients (BSC JSON-RPC, Sourcify v2), the checklist
definition expressed as skeleton claims plus one bound evidence collector
per claim, and the CLI. Every verdict is produced by `@bones/skeleton`
unchanged. The collectors close over the two clients and ignore the
skeleton's text `Fetcher` (which models GET-a-document sources; JSON-RPC
is a POST protocol and does not fit it) — the same injection seam
ClaimCheck uses, with app-specific collectors.

## Modules (`app-mintguard/src/`)

| File | Responsibility |
|---|---|
| `keccak.ts` | Pure-TypeScript Keccak-256 (BigInt keccak-f[1600], rate 136, suffix `0x01`) + `functionSelector(signature)`. No dependencies — Node's crypto offers SHA3-256, which is a different padding and NOT Keccak. Verified against published vectors (empty string, `totalSupply()`, `owner()`, `transfer(address,uint256)`). |
| `chain.ts` | `ChainClient` (`getCode`, `call`) over JSON-RPC POST; `SourcifyClient` (`getContract`) over Sourcify v2; `ChainError` distinguishing transport / HTTP / RPC-revert outcomes; ABI helpers (`findGetter` by exact name + arity + mutability, `isMintFunction`, `privilegedFunctions`); return-data decoders (`decodeUint256`, `decodeBool`, `decodeAddress`). All clients accept an injected `fetch` for tests. |
| `input.ts` | `parseAddress(raw)` → normalized lowercase address (throws `MintGuardInputError`); EIP-55 checksum verification for mixed-case input via `keccak.ts`. |
| `checklist.ts` | `CHECKLIST` — the eight claims (id, subject template, expected); `mintGuardCollectors(address, clients)` — one collector per claim, bound with the same `onlyFor` idiom as ClaimCheck, sharing one lazily-fetched Sourcify snapshot (match + ABI) and one lazily-called `owner()` result per run. |
| `run.ts` | `runMintGuard(address, deps)` over the skeleton pipeline; the composite `value` check (see Check composition); `summarizeVerdicts` with ClaimCheck's exit-code rule. |
| `cli.ts` | CLI entry: argv parsing (`<address> [--rpc <url>] [--out f] [--json f]`), report to stdout, summary to stderr, exits 0/1/2. |
| `index.ts` | Public exports for library use. |

## The checklist

Every line is a skeleton claim of kind `value`. The collector for a line
emits exactly one evidence item: `source` = the endpoint (`https://bsc-dataseed.binance.org`
or the Sourcify contract URL), `locator` = the exact read performed and
its raw result, `value` = the scalar the check compares. A read that
cannot decide the line emits an inconclusive item instead
(`value: null` + reason), which the skeleton resolves to UNVERIFIABLE.

| # | Claim id | Expected | Evidence (one read) | CONTRADICTED when |
|---|---|---|---|---|
| 1 | `contract-exists` | `true` | `eth_getCode` → non-empty bytecode (locator records bytecode length) | RPC returns `0x` (no code at address) |
| 2 | `source-verified` | `true` | Sourcify v2 `match` non-null (locator records `match` / `creationMatch` / `runtimeMatch`) | Sourcify answers 404 (not verified there) |
| 3 | `mint-function-present` | `true` | ABI holds ≥1 state-changing function matching the mint pattern (locator lists the names) | ABI present, no mint function |
| 4 | `mint-price-zero` | `0` | First exposed no-arg uint getter from the price candidate list, called via `eth_call` (locator records getter name + raw wei) | Getter returns a non-zero price |
| 5 | `supply-not-exhausted` | `true` | `totalSupply()` < cap getter, both called (locator records both raw values) | `totalSupply` ≥ cap (sold out) |
| 6 | `mint-open` | `true` | First exposed no-arg bool getter from the open candidate list, called; `paused()` is read inverted | Getter says closed / contract paused |
| 7 | `owner-known` | `true` | `owner()` call succeeds (locator records the address + privileged functions found in the ABI) | — (a successful call is the fact; absence/revert is UNVERIFIABLE) |
| 8 | `ownership-renounced` | `true` | Same `owner()` result = zero address | Owner is a live (non-zero) address — a risk note, not by itself a mint blocker |

### Getter candidate lists (exact names, no-arg, `view`/`pure` only)

- **Price** (first match wins): `mintPrice`, `mintCost`, `cost`, `price`,
  `PRICE`, `getPrice`, `publicMintPrice`, `salePrice`, `unitPrice`.
  Functions taking arguments (e.g. `priceFor(uint256)`) are never called —
  a per-argument price cannot be reduced to "the mint price" without
  guessing. Tier/constant getters with contract-specific names (e.g.
  `TIER1_PRICE`) are likewise not generic mint-price getters. No exposed
  candidate → UNVERIFIABLE, per requirements.
- **Supply**: current = `totalSupply`; cap = first of `maxSupply`,
  `MAX_SUPPLY`, `maxTokens`, `MAX_TOKENS`, `maxMintSupply`. Contracts
  with non-standard supply models (per-graph caps, `totalNodes`, …)
  resolve UNVERIFIABLE rather than guessed.
- **Open**: first of `publicMintOpen`, `mintOpen`, `isMintOpen`,
  `mintEnabled`, `mintingEnabled`, `saleActive`, `publicSaleActive`;
  else `paused` (inverted). No candidate → UNVERIFIABLE.
- **Mint pattern**: function name (lowercased) is `mint`, `claim`,
  `freemint`, `publicmint`, or starts with `mint`; state-changing
  (not `view`/`pure`).
- **Privileged functions** (noted as evidence on line 7): ABI functions
  named `pause`, `unpause`, `setPrice`, `setMintPrice`, `setBaseURI`,
  `setMintOpen`, `withdraw`, `withdrawAll`, `transferOwnership`,
  `renounceOwnership`, `setPassAddress`, `openGenesis` — the surface an
  owner could use to change the mint's terms after the fact. (The list is
  matched by exact name against the ABI; it is evidence, not a verdict.)

### Why line 8 can be CONTRADICTED on a mintable contract

The skeleton is literal: a claim states a fact and evidence decides it.
"Ownership is renounced" is false for most live contracts, so the line
resolves CONTRADICTED and the run exits 1. That is deliberate and matches
ClaimCheck's demo semantics (its worked example also exits 1): the report
is a checklist readout, not a single go/no-go bit. The hard free-mint
gates are lines 1–6; lines 7–8 are the privilege surface a human weighs.

## Check composition

Identical to ClaimCheck: the skeleton's two built-in `value` checks
(exact-value, numeric-value) can never jointly VERIFIED a string/boolean
claim (pass + inconclusive → UNVERIFIABLE), so MintGuard registers ONE
composite `value` check delegating numbers → numeric-value, everything
else → exact-value, returning the delegated result untouched. Composition
at the app layer; the skeleton is unmodified.

## Sourcify v2 notes

- `GET /server/v2/contract/56/<address>` returns `match`,
  `creationMatch`, `runtimeMatch` at top level. Passing `match` in the
  `fields` selector is rejected (400) — it is not a selectable field.
  `?fields=abi` returns the match fields PLUS `abi`, so one request
  serves lines 2–8.
- API v1 is removed and BscScan is unreachable from this environment;
  v2 is the only source-verification route (see AGENTS.md conventions).

## Exit codes

- `0` — run completed, no CONTRADICTED line.
- `1` — run completed, at least one CONTRADICTED line.
- `2` — usage error or malformed input (nothing was verified).

## Worked example (`examples/contextgraph-nodes/`)

Live run over Contextgraph v2 Nodes
`0x189DB6602B8D41a0d14CcCc9e999DC3aF895c3f2` (Sourcify `exact_match`;
first Node per wallet per Graph is free for Agent ID holders), recorded
2026-12-02. Expected verdicts at recording time:

| Line | Verdict | Why |
|---|---|---|
| `contract-exists` | VERIFIED | Non-empty bytecode at the address |
| `source-verified` | VERIFIED | Sourcify `match = exact_match` |
| `mint-function-present` | VERIFIED | `mintFree`, `mintFreePass`, `mintPaid`, `mintPaidPass` in the ABI |
| `mint-price-zero` | UNVERIFIABLE | No generic no-arg price getter; `priceFor(uint256)` takes an argument and `TIER1_PRICE`/`TIER2_PRICE` are paid-tier constants, not a mint-price getter |
| `supply-not-exhausted` | UNVERIFIABLE | No `totalSupply`/cap getters — supply is per-Graph (`nodesInGraph`, `MAX_PER_GRAPH`), a non-standard model |
| `mint-open` | VERIFIED | `mintOpen()` returns `true` |
| `owner-known` | VERIFIED | `owner()` = `0x34cfe8057706ab502eaa902c4d831e82838779ab`; privileged surface: `openGenesis`, `setBaseURI`, `setMintOpen`, `setPassAddress`, `withdraw`, `transferOwnership`, `renounceOwnership` |
| `ownership-renounced` | CONTRADICTED | Owner is a live address, not the zero address |

`report.md` + `results.json` in the example directory are the recorded
real output. Live state can move (an owner can close the mint), so a
fresh `npm run demo -w @bones/mintguard` may differ — the README in the
example says so. The demo exits 1 by design (line 8); the script absorbs
it like ClaimCheck's demo does.

## Testing

- `test/keccak.test.ts` — published Keccak-256 vectors + selector vectors.
- `test/input.test.ts` — address acceptance (lower/upper/valid EIP-55)
  and rejection (bad checksum, bad length, non-hex, missing `0x`,
  non-string) per Req 1.
- `test/checklist.test.ts` — check logic against mocked `ChainClient` /
  `SourcifyClient`: every line's VERIFIED / CONTRADICTED / UNVERIFIABLE
  paths, incl. 404-vs-transport-failure on Sourcify, getter absence,
  reverting calls, sold-out supply, paused inversion, and the
  Contextgraph-shaped ABI (arg-taking `priceFor`, tier constants,
  per-graph supply) resolving price/supply UNVERIFIABLE.
- `test/run.test.ts` — end-to-end over mocked clients with a fixed clock:
  exact verdict per line for a Contextgraph-shaped fixture, digest shape
  + reproducibility, summary counts and exit codes.
