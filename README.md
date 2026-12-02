# BONES

**B**uild **O**n **N**ormalized **E**vidence **S**keleton — a reusable core for verifiable agent tools.

Every claim an app emits is checked against evidence by deterministic code.
The outcome is always one of exactly three verdicts: **VERIFIED**, **CONTRADICTED**, or **UNVERIFIABLE**.

## Layout

```
bones/
|-- packages/
|   `-- skeleton/          @bones/skeleton -- shared pipeline core
|       |-- src/
|       |   |-- types.ts       Core data model
|       |   |-- intake.ts      Claim validation
|       |   |-- evidence.ts    Collectors + EvidenceStore
|       |   |-- checks.ts      Check interface + built-ins
|       |   |-- verdict.ts     Verdict engine (rules from steering)
|       |   |-- report.ts      Markdown render + SHA-256 digest
|       |   |-- pipeline.ts    runPipeline orchestrator
|       |   |-- mcp-server.ts  Stdio JSON-RPC MCP server
|       |   `-- index.ts       Public exports
|       `-- test/
|           |-- intake.test.ts
|           |-- evidence.test.ts
|           |-- checks.test.ts
|           |-- verdict.test.ts
|           |-- report.test.ts
|           |-- verdict.properties.test.ts   fast-check PBTs (I1-I5)
|           |-- pipeline.test.ts
|           `-- mcp.test.ts
|-- app-claimcheck/        ClaimCheck app (factual claim verification)
|   |-- src/
|   |   |-- input.ts       Claim-set format: parse, validate, bind evidence
|   |   |-- run.ts         localFetcher + runClaimCheck over the skeleton
|   |   `-- cli.ts         CLI (report to stdout, exit codes 0/1/2)
|   |-- examples/scout-report/   Worked example: all three verdicts, offline
|   `-- test/              Input binding + end-to-end verdict tests
`-- app-mintguard/         MintGuard app (BNB Chain safety checklist)
    |-- src/
    |   |-- keccak.ts      Pure-TS Keccak-256 + function selectors
    |   |-- input.ts       Address validation (EIP-55 checksum)
    |   |-- chain.ts       BSC JSON-RPC + Sourcify v2 clients, ABI helpers
    |   |-- checklist.ts   The 8-line free-mint checklist + collectors
    |   |-- run.ts         runMintGuard over the skeleton
    |   `-- cli.ts         CLI (report to stdout, exit codes 0/1/2)
    |-- examples/contextgraph-nodes/   Worked example: live run, all three verdicts
    `-- test/              Keccak/input vectors, checklist paths, end-to-end verdicts
```

## ClaimCheck demo

```bash
npm run demo -w @bones/claimcheck
```

Fact-checks a scout report against its named evidence and prints the signed
report (4 VERIFIED, 1 CONTRADICTED, 2 UNVERIFIABLE for the bundled example).

## MintGuard demo

```bash
npm run demo -w @bones/mintguard
```

Runs the free-mint safety checklist live over a real BSC contract
(Contextgraph v2 Nodes) using only public reads — BSC JSON-RPC
(`eth_getCode`/`eth_call`) and the Sourcify v2 API — and prints the signed
report (5 VERIFIED, 1 CONTRADICTED, 2 UNVERIFIABLE at recording time).
MintGuard never signs or sends anything; it only reads.

## How to run tests

```bash
npm install
npm test
```

## Type-check only

```bash
npx tsc --noEmit -p packages/skeleton/tsconfig.json
```

## MCP server

```bash
npm run mcp -w @bones/skeleton
```

Starts a newline-delimited JSON-RPC 2.0 server on stdio exposing the `run_verification` tool.
