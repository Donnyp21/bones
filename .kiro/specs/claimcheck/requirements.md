# ClaimCheck — Requirements

## Introduction

ClaimCheck is the first application built on the BONES skeleton
(`packages/skeleton/`). It takes a set of factual claims — the kind found in
scout reports, submission records, and status summaries — where each claim
names the evidence it should be checked against, and produces the skeleton's
signed per-claim verdict report. It adds no new verdict logic: intake,
evidence, checks, verdict, and report all come from the skeleton. ClaimCheck's
own job is the input format that binds claims to their evidence sources, a
local/remote source fetcher, and a CLI.

## Requirements

### Requirement 1: Claim-set input format

**User story:** As a report author, I want to write one JSON document that
pairs each claim with the evidence sources that prove or refute it, so a
whole report can be checked in one run.

#### Acceptance criteria

1. WHEN a ClaimCheck document is parsed THEN the system SHALL accept a
   `claims` array whose entries carry the skeleton claim fields (`id`,
   `kind`, `subject`, `expected`, optional `tolerance`/`note`) plus an
   optional `evidence` array.
2. WHEN an evidence entry is parsed THEN the system SHALL accept exactly
   three types: `inline` (a literal `value`), `json` (a `source` plus a
   `path` into the JSON document at that source), and `text` (a `source`
   whose whole content is the evidence).
3. WHEN a document is malformed (not an object, missing `claims`, an
   evidence entry of unknown type, a `json` entry without a `path`, an
   `inline` entry without a `value`) THEN the system SHALL reject it with a
   descriptive error listing every problem, and SHALL NOT run the pipeline.
4. WHEN a parsed document is converted for the skeleton THEN the system
   SHALL strip the `evidence` arrays from the claims (the skeleton claim
   schema has no such field) and SHALL turn each evidence entry into either
   an inline-evidence mapping or a skeleton collector bound to that one
   claim, so a source named for one claim never leaks into another claim's
   evidence.

### Requirement 2: Source fetching

**User story:** As a ClaimCheck user, I want evidence sources to be plain
file paths or URLs, so the same claim set works for bundled demo data and
for live documents.

#### Acceptance criteria

1. WHEN a source starts with `http://` or `https://` THEN the fetcher SHALL
   retrieve it with the platform fetch and return its text.
2. WHEN a source is not a URL THEN the fetcher SHALL read it as a file,
   resolved relative to the directory of the claim-set document.
3. WHEN a source cannot be read THEN the failure SHALL surface as an
   inconclusive evidence item via the skeleton collectors (never a crash),
   so the affected claim resolves to UNVERIFIABLE.

### Requirement 3: End-to-end run

**User story:** As a skeptical reader, I want one command that turns a
claim set into the signed verdict report, so I can re-check a report's
claims myself.

#### Acceptance criteria

1. WHEN `runClaimCheck` is called with a parsed document THEN it SHALL run
   the skeleton pipeline with the document's bound collectors and return
   the skeleton `RunOutput` unchanged (verdicts, digest, Markdown report).
2. WHEN the same document runs twice with the same clock THEN the digests
   SHALL be identical.
3. WHEN a run's verdicts are summarized THEN the summary SHALL count each
   verdict kind, and the run SHALL be treated as failed (exit code 1) if
   and only if at least one claim is CONTRADICTED; malformed input is a
   distinct failure (exit code 2).

### Requirement 4: CLI and worked example

**User story:** As a judge or new user, I want a runnable demo over bundled
data, so I can see all three verdicts without supplying my own files.

#### Acceptance criteria

1. WHEN the CLI is invoked with a claim-set path THEN it SHALL print the
   Markdown report to stdout and a one-line verdict summary to stderr, and
   SHALL exit with the Requirement 3.3 exit code.
2. WHEN the CLI is given `--out <file>` THEN it SHALL also write the report
   to that file; WHEN given `--json <file>` THEN it SHALL also write the
   run's claims, verdicts, and digest as JSON.
3. THE bundled example SHALL contain at least one claim resolving to each
   of VERIFIED, CONTRADICTED, and UNVERIFIABLE, using only evidence files
   bundled beside it, so it runs fully offline.
