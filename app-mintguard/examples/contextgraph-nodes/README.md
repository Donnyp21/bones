# Worked example — Contextgraph v2 Nodes

A live MintGuard run over a real, Sourcify-verified BSC contract:

- **Contract:** Contextgraph v2 Nodes — `0x189DB6602B8D41a0d14CcCc9e999DC3aF895c3f2`
- **Why this contract:** the daily Graph game on BNB Chain; the first Node
  per wallet per Graph is free for Agent ID holders (`mintFree`). Its
  source is verified on Sourcify with an `exact_match`.
- **Recorded:** 2026-12-02 (see `report.md` for the run timestamp and
  digest; `results.json` holds the canonical claims + verdicts).
- **Reproduce:** `npm run demo -w @bones/mintguard` (live — needs network
  access to a BSC RPC endpoint and sourcify.dev).

## Recorded verdicts

| Line | Verdict | Evidence |
|---|---|---|
| `contract-exists` | VERIFIED | `eth_getCode` returned 10,163 bytes of bytecode |
| `source-verified` | VERIFIED | Sourcify v2 `match = exact_match` (creation + runtime also `exact_match`) |
| `mint-function-present` | VERIFIED | ABI contains `mintFree`, `mintFreePass`, `mintPaid`, `mintPaidPass` |
| `mint-price-zero` | UNVERIFIABLE | The ABI exposes no generic no-argument mint-price getter (`mintPrice`/`cost`/`price`/…). `priceFor(uint256)` takes an argument, and `TIER1_PRICE`/`TIER2_PRICE` are paid-tier constants — neither can be called "the mint price" without guessing, so the line stays UNVERIFIABLE by design |
| `supply-not-exhausted` | UNVERIFIABLE | No `totalSupply` or supply-cap getter: supply is tracked per Graph (`nodesInGraph`, `MAX_PER_GRAPH`), a non-standard model MintGuard does not guess at |
| `mint-open` | VERIFIED | `mintOpen()` returned `true` |
| `owner-known` | VERIFIED | `owner()` = `0x34cfe8057706ab502eaa902c4d831e82838779ab`; privileged surface in the ABI: `openGenesis`, `renounceOwnership`, `setBaseURI`, `setMintOpen`, `setPassAddress`, `transferOwnership`, `withdraw` |
| `ownership-renounced` | CONTRADICTED | The owner is a live address, not the zero address |

Summary: **5 VERIFIED / 1 CONTRADICTED / 2 UNVERIFIABLE** — the CLI exits
1 because of the ownership line (a risk note, not by itself a mint
blocker; the demo script absorbs exit 1).

## A note on live state

These verdicts are a snapshot. Chain state can move — the owner can
close the mint (`setMintOpen`), graphs roll over daily — so a fresh demo
run may legitimately differ from the recording. The recorded
`report.md` / `results.json` are the expected artifact for the recording
timestamp; the digest in them signs exactly what the run observed.
