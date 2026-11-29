# BONES — Verdict Rules

The verdict engine issues exactly one verdict per claim. These rules are normative; the
property-based tests in `packages/skeleton/test/` encode them.

## Definitions

- A check **applies** to a claim when the check declares it can evaluate that claim's
  kind and subject.
- A check result is **pass**, **fail**, or **inconclusive**, and carries zero or more
  evidence pointers (see `evidence-standards.md`).

## The rules

1. **VERIFIED** — at least one check applies, **every** applicable check passes, and at
   least one passing check carries at least one evidence pointer.
2. **CONTRADICTED** — at least one applicable check **fails**, and that failing check
   carries at least one evidence pointer showing the actual value.
3. **UNVERIFIABLE** — everything else: no applicable checks, no evidence, all applicable
   checks inconclusive, or a failing check with no evidence pointer (a bare assertion of
   failure contradicts nothing).

## Invariants (property-tested)

- **I1. No evidence ⇒ never VERIFIED.** A claim with zero evidence pointers across all
  its check results can never be VERIFIED.
- **I2. Determinism.** Identical claims + evidence + checks ⇒ identical verdicts and an
  identical report digest.
- **I3. VERIFIED ⇒ ≥1 evidence pointer.** Every VERIFIED claim's verdict record lists at
  least one evidence pointer.
- **I4. CONTRADICTED ⇒ positive counter-evidence.** Every CONTRADICTED claim has at
  least one failing check with at least one evidence pointer.
- **I5. Verdicts are total.** Every claim receives exactly one verdict; the engine never
  drops or duplicates a claim.
- **I6. Pass/fail conflicts resolve to CONTRADICTED only with evidence.** If one check
  passes and another fails (with evidence), the verdict is CONTRADICTED — a single
  evidenced failure outweighs passes, because the claim as stated is false. If the
  failing check has no evidence, the verdict is UNVERIFIABLE (conflict without proof).

## Report rule

Every verdict line in a report must cite the evidence pointers behind it. A verdict with
no pointers must be UNVERIFIABLE by construction (rules 1–3 guarantee this).
