# BONES — Product Steering

## What BONES is

BONES is a skeleton (reusable core) for building **verifiable agent tools**: tools where an
agent's claims are never taken on faith. Every claim an app built on BONES emits is checked
against evidence by deterministic code, and the outcome is one of exactly three verdicts:
**VERIFIED**, **CONTRADICTED**, or **UNVERIFIABLE**.

BONES is a Kiroween 2026 entry in the **Skeleton Crew** category: one lean skeleton, proven
by two distinct applications built on it.

## The five stages every BONES app inherits

1. **Intake** — claims + evidence sources enter in a fixed schema. Nothing free-form.
2. **Evidence** — collectors fetch and normalize raw material into evidence items, each
   with a stable pointer (source + locator) that a human can re-check by hand.
3. **Checks** — deterministic, code-level checks. Each check returns pass / fail /
   inconclusive plus the exact evidence pointers it used. No LLM judgement inside a check.
4. **Verdict** — an engine that turns check results into per-claim verdicts under the rules
   in `verdict-rules.md`. The engine is pure and deterministic.
5. **Report** — a signed, human-readable report: one section per claim, the verdict, and
   the evidence pointers behind every line. The signature is a SHA-256 digest over the
   canonical report content, so a report can be re-verified later byte-for-byte.

## The two proving apps

- **ClaimCheck** (`app-claimcheck/`) — verifies sets of factual claims (from documents,
  scout reports, submission records) against supplied evidence.
- **MintGuard** (`app-mintguard/`) — runs a fixed safety checklist against a BNB Chain
  smart contract address using public RPC reads, and issues the same style of report.

The apps share the skeleton in `packages/skeleton/` and add only their own collectors,
checks, and presentation. If an app needs a new pipeline stage, that is a design smell —
extend checks or collectors instead.

## Non-goals

- No paid APIs, no API keys, no accounts. Public RPC and local data only.
- No LLM calls inside checks or the verdict engine. Determinism is the product.
- No blockchain writes, ever. MintGuard only reads.
