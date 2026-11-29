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
`-- app-mintguard/         MintGuard app (BNB Chain safety checklist)
```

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
