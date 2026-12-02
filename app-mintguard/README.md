# MintGuard

An app built on `@bones/skeleton` that runs a fixed free-mint safety
checklist against a BNB Chain (BSC, chain 56) contract address using only
public, read-only data — a BSC JSON-RPC endpoint (`eth_getCode` /
`eth_call`) and the Sourcify v2 API — and issues the same style of signed
BONES verdict report as ClaimCheck: VERIFIED / CONTRADICTED /
UNVERIFIABLE per checklist line, every line carrying an evidence pointer
to the exact read it rests on.

MintGuard never signs, sends, or simulates a transaction. It holds no
keys, needs no API key or account, and touches no funds. It only reads.

## The checklist

| # | Line | What it asks |
|---|---|---|
| 1 | `contract-exists` | Is there bytecode at the address on BSC? |
| 2 | `source-verified` | Is the source verified on Sourcify (v2)? |
| 3 | `mint-function-present` | Does the ABI expose a mint-pattern function? |
| 4 | `mint-price-zero` | Does the exposed mint-price getter return 0? |
| 5 | `supply-not-exhausted` | Is `totalSupply` still below the supply cap? |
| 6 | `mint-open` | Is the mint open right now (or the contract unpaused)? |
| 7 | `owner-known` | Can `owner()` be read, and what can the owner do? |
| 8 | `ownership-renounced` | Is ownership renounced (owner = zero address)? |

A line that cannot be determined from public data — a getter the ABI
does not expose, a call that reverts, a source that cannot be reached —
resolves UNVERIFIABLE, never VERIFIED. Getters are selected by exact name
from documented candidate lists (see `.kiro/specs/mintguard/design.md`);
contract-specific surfaces (per-graph supply, tier price constants,
argument-taking price functions) are reported UNVERIFIABLE rather than
guessed.

## Usage

```bash
npm run demo -w @bones/mintguard   # live worked example (Contextgraph v2 Nodes)

node --import tsx/esm src/cli.ts <address> [--rpc <url>] [--out <report.md>] [--json <results.json>]
```

The report goes to stdout, a one-line verdict summary to stderr. Exit
codes: 0 = no CONTRADICTED line, 1 = at least one CONTRADICTED line,
2 = usage error or malformed address.

## Worked example

`examples/contextgraph-nodes/` records a real live run over the
Contextgraph v2 Nodes contract
(`0x189DB6602B8D41a0d14CcCc9e999DC3aF895c3f2`, Sourcify `exact_match`):
5 VERIFIED / 1 CONTRADICTED / 2 UNVERIFIABLE — including the two honest
UNVERIFIABLEs (no generic price getter; per-graph supply model) and a
CONTRADICTED ownership line (live owner). See the README in that
directory for the per-line explanation.
