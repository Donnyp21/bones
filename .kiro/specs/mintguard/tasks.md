# MintGuard — Tasks

Implements `requirements.md` per `design.md`. Check off as completed.

## 1. App scaffolding
- [x] 1.1 `app-mintguard/package.json`: rename to `@bones/mintguard`, scripts (build/test/typecheck/demo), dependency on `@bones/skeleton`, devDeps mirroring ClaimCheck (typescript, vitest, @types/node, tsx).
- [x] 1.2 `tsconfig.json` + `tsconfig.build.json` + `vitest.config.ts` mirroring ClaimCheck's.

## 2. Primitives (Req 1, 3)
- [x] 2.1 `src/keccak.ts`: pure-TS Keccak-256 + `functionSelector`; `test/keccak.test.ts` against published vectors.
- [x] 2.2 `src/input.ts`: `parseAddress` with EIP-55 checksum verification; `test/input.test.ts`.
- [x] 2.3 `src/chain.ts`: `ChainClient` (JSON-RPC `eth_getCode`/`eth_call`), `SourcifyClient` (v2, `?fields=abi`), `ChainError` outcome kinds, ABI helpers + return-data decoders.

## 3. Checklist (Req 2, 3)
- [x] 3.1 `src/checklist.ts`: the eight claims + one bound collector per claim; shared Sourcify snapshot and `owner()` result per run.
- [x] 3.2 `test/checklist.test.ts`: every line's VERIFIED / CONTRADICTED / UNVERIFIABLE paths against mocked clients.

## 4. Run + CLI (Req 4, 5)
- [x] 4.1 `src/run.ts`: composite `value` check, `runMintGuard`, `summarizeVerdicts`; `src/index.ts` exports.
- [x] 4.2 `src/cli.ts`: argv (`<address> [--rpc] [--out] [--json]`), report to stdout, summary to stderr, exit codes 0/1/2.
- [x] 4.3 `test/run.test.ts`: end-to-end verdicts over mocked clients, digest reproducibility, summary/exit codes.

## 5. Worked example (Req 5)
- [x] 5.1 Live run over Contextgraph v2 Nodes `0x189DB6602B8D41a0d14CcCc9e999DC3aF895c3f2`; record `report.md` + `results.json` in `examples/contextgraph-nodes/`.
- [x] 5.2 Example README explaining each line's verdict; `npm run demo -w @bones/mintguard` runs the live CLI on the example address.
- [x] 5.3 App README rewritten from placeholder to the real app description.

## 6. Verify + commit
- [x] 6.1 Full suite green (`npm test` at root: skeleton 47 + ClaimCheck 38 + MintGuard tests), typecheck clean across workspaces.
- [x] 6.2 Check off tasks; commit + push.
