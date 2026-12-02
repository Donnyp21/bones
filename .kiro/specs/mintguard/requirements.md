# MintGuard — Requirements

## Introduction

MintGuard is the second application built on the BONES skeleton
(`packages/skeleton/`). It takes one BNB Chain (BSC, chain 56) contract
address — the kind an agent is about to mint from — and runs a fixed,
deterministic free-mint safety checklist against it using only public,
read-only data sources: a BSC JSON-RPC endpoint (`eth_getCode` /
`eth_call`) and the Sourcify v2 API. It produces the skeleton's signed
per-check verdict report (VERIFIED / CONTRADICTED / UNVERIFIABLE per
checklist line). It adds no new verdict logic: intake, evidence, checks,
verdict, and report all come from the skeleton. MintGuard's own job is
address validation, the chain/Sourcify clients, the checklist definition
with its evidence collectors, and a CLI.

MintGuard never signs, sends, or simulates a transaction. It holds no
keys and touches no funds; every chain interaction is a read.

## Requirements

### Requirement 1: Address input

**User story:** As an agent operator, I want to hand MintGuard a contract
address in any common casing, so a typo or a bad checksum is caught before
any check runs.

#### Acceptance criteria

1. WHEN an address is parsed THEN the system SHALL accept `0x` followed by
   40 hexadecimal characters, in all-lowercase, all-uppercase, or
   EIP-55-checksummed mixed case.
2. WHEN a mixed-case address carries an invalid EIP-55 checksum THEN the
   system SHALL reject it with a descriptive error and SHALL NOT run any
   check.
3. WHEN the input is not a string, is empty, lacks the `0x` prefix, or has
   the wrong length or non-hex characters THEN the system SHALL reject it
   with a descriptive error listing the problem.

### Requirement 2: Checklist definition

**User story:** As a minter, I want the same fixed checklist Roman's
free-mint gates use — contract real, source verified, mint function
present, price truly zero, supply not exhausted, mint open, ownership
surface known — so the verdict means the same thing on every run.

#### Acceptance criteria

1. THE checklist SHALL contain exactly these lines, in this order:
   `contract-exists`, `source-verified`, `mint-function-present`,
   `mint-price-zero`, `supply-not-exhausted`, `mint-open`, `owner-known`,
   `ownership-renounced`.
2. WHEN a line's fact can be determined from public data THEN the line
   SHALL resolve VERIFIED (the safe answer holds) or CONTRADICTED (it
   does not), with an evidence pointer to the exact RPC call or Sourcify
   field the answer rests on.
3. WHEN a line's fact cannot be determined from public data (a getter the
   ABI does not expose, a call that reverts, a source that cannot be
   reached) THEN the line SHALL resolve UNVERIFIABLE. A line SHALL NEVER
   resolve VERIFIED on absence of evidence.

### Requirement 3: Chain and Sourcify reads

**User story:** As a skeptical reader, I want every checklist answer
traceable to a public read I can repeat myself.

#### Acceptance criteria

1. WHEN MintGuard checks contract existence THEN it SHALL use
   `eth_getCode` on chain 56; a non-empty result is existence, an empty
   (`0x`) result is definitive non-existence, and a transport/RPC failure
   is inconclusive (UNVERIFIABLE), never a guess.
2. WHEN MintGuard checks source verification THEN it SHALL query the
   Sourcify v2 API (`GET https://sourcify.dev/server/v2/contract/56/<address>?fields=abi`);
   a non-null `match` is verified (the match level is recorded), an HTTP
   404 is definitive non-verification, and any other failure is
   inconclusive.
3. WHEN MintGuard needs the contract ABI THEN it SHALL take it from the
   same Sourcify v2 response; no ABI (unverified source) makes every
   ABI-dependent line UNVERIFIABLE.
4. WHEN MintGuard calls a contract getter THEN it SHALL only call
   no-argument `view`/`pure` functions the ABI exposes, selected by exact
   name from the documented candidate lists in `design.md`; a getter that
   reverts is inconclusive.
5. MintGuard SHALL NEVER sign, send, or simulate a transaction, and SHALL
   NOT require any API key, wallet, or account.

### Requirement 4: End-to-end run

**User story:** As an agent operator, I want one call that turns an
address into the signed verdict report, so the checklist can gate a mint
decision.

#### Acceptance criteria

1. WHEN `runMintGuard` is called with a valid address THEN it SHALL run
   the skeleton pipeline with the checklist claims and their bound
   collectors and return the skeleton `RunOutput` unchanged (verdicts,
   digest, Markdown report).
2. WHEN the same address runs twice against the same chain state with the
   same clock THEN the digests SHALL be identical.
3. WHEN a run's verdicts are summarized THEN the summary SHALL count each
   verdict kind, and the run SHALL be treated as failed (exit code 1) if
   and only if at least one line is CONTRADICTED; malformed input is a
   distinct failure (exit code 2) — the same rule as ClaimCheck.

### Requirement 5: CLI and worked example

**User story:** As a judge or new user, I want a runnable demo over a
real contract, so I can see all three verdicts against live data.

#### Acceptance criteria

1. WHEN the CLI is invoked with an address THEN it SHALL print the
   Markdown report to stdout and a one-line verdict summary to stderr,
   and SHALL exit with the Requirement 4.3 exit code.
2. WHEN the CLI is given `--out <file>` THEN it SHALL also write the
   report to that file; WHEN given `--json <file>` THEN it SHALL also
   write the run's claims, verdicts, and digest as JSON; WHEN given
   `--rpc <url>` THEN it SHALL use that BSC RPC endpoint instead of the
   default.
3. THE bundled example SHALL run the checklist over a real, Sourcify-
   verified BSC contract (Contextgraph v2 Nodes,
   `0x189DB6602B8D41a0d14CcCc9e999DC3aF895c3f2`) and SHALL record the
   real verdict output as its expected artifact, with a README explaining
   each line's verdict and noting that live chain state can move.
