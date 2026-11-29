# BONES Skeleton — Requirements

## Introduction

The BONES skeleton is the shared core that ClaimCheck and MintGuard are built on. It
implements a five-stage pipeline — Intake, Evidence, Checks, Verdict, Report — that turns
claims plus evidence into signed, per-claim verdict reports. This spec covers the skeleton
only (`packages/skeleton/`); the two apps get their own specs.

## Requirements

### Requirement 1: Claim intake

**User story:** As an app built on BONES, I want to submit claims in a fixed schema, so
that downstream stages never deal with free-form input.

#### Acceptance criteria

1. WHEN a claim set is submitted THEN the system SHALL validate each claim has an `id`,
   a `kind`, a `subject`, and an `expected` value, and SHALL reject the whole set with a
   descriptive error if any claim is malformed.
2. WHEN duplicate claim ids appear in one set THEN the system SHALL reject the set.
3. IF a claim carries optional context (unit, tolerance, note) THEN the system SHALL
   preserve it through to the report.

### Requirement 2: Evidence collection

**User story:** As an app, I want collectors that normalize raw sources into evidence
items, so checks consume one uniform shape.

#### Acceptance criteria

1. WHEN a collector reads a source THEN it SHALL produce evidence items each carrying
   source, locator, typed value, and a collected-at timestamp from the injected clock.
2. WHEN a source cannot be read THEN the collector SHALL produce an inconclusive
   evidence item describing the failure, and SHALL NOT throw.
3. WHEN evidence is supplied inline at intake THEN the system SHALL register it with
   source `inline` and a locator naming the claim it was attached to.

### Requirement 3: Deterministic checks

**User story:** As an app, I want to register deterministic checks, so verdicts rest on
code, not judgement.

#### Acceptance criteria

1. WHEN checks are registered THEN each check SHALL declare which claim kinds it applies
   to and SHALL be a pure function of (claim, evidence items).
2. WHEN a check runs THEN it SHALL return pass, fail, or inconclusive, plus the evidence
   pointers it used.
3. WHEN the same claim and evidence are checked twice THEN the results SHALL be
   identical.

### Requirement 4: Verdict engine

**User story:** As a report reader, I want verdicts assigned by fixed rules, so I can
trust VERIFIED means something.

#### Acceptance criteria

1. WHEN verdicts are computed THEN the engine SHALL apply the rules in
   `.kiro/steering/verdict-rules.md` exactly (VERIFIED / CONTRADICTED / UNVERIFIABLE).
2. WHEN a claim has no evidence pointers THEN the engine SHALL NOT mark it VERIFIED.
3. WHEN inputs are identical THEN verdicts SHALL be identical (determinism).
4. WHEN a claim set is processed THEN every claim SHALL receive exactly one verdict.

### Requirement 5: Signed report

**User story:** As a skeptical reader, I want a report I can re-verify later, so I need
evidence pointers and a tamper-evident signature.

#### Acceptance criteria

1. WHEN a run completes THEN the system SHALL render a Markdown report with one section
   per claim: the claim, its verdict, the checks that ran, and the evidence pointers.
2. WHEN a report is rendered THEN it SHALL include a SHA-256 digest computed over the
   canonical JSON of (claims, verdicts, evidence pointers, timestamps).
3. WHEN the same inputs run twice with the same clock THEN the reports and digests
   SHALL be byte-identical.
4. WHEN a verdict is VERIFIED or CONTRADICTED THEN its report section SHALL list at
   least one evidence pointer.

### Requirement 6: MCP exposure

**User story:** As an agent (e.g. Kiro itself), I want to call the pipeline as a tool, so
verification can be embedded in other agents' work.

#### Acceptance criteria

1. WHEN the MCP server starts THEN it SHALL answer `initialize` and `tools/list` over
   stdio with a `run_verification` tool.
2. WHEN `run_verification` is called with claims + inline evidence THEN it SHALL return
   the verdicts and the report digest as structured content.
