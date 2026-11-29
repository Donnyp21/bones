/**
 * Verdict engine (Requirement 4).
 *
 * Pure implementation of .kiro/steering/verdict-rules.md:
 *  1. Any applicable check FAILS with >=1 evidence pointer -> CONTRADICTED.
 *  2. Else, >=1 result, ALL pass, and the union of pointers is
 *     non-empty -> VERIFIED.
 *  3. Everything else -> UNVERIFIABLE.
 * Invariant I6 falls out of rule order: an evidenced failure outweighs
 * passes; a failure without evidence cannot contradict (rule 3).
 */
import type { Claim, CheckResult, VerdictRecord } from "./types.js";

/** Deduplicated union of evidence pointers across check results. */
function unionPointers(
  results: CheckResult[],
): Array<{ source: string; locator: string }> {
  const seen = new Set<string>();
  const out: Array<{ source: string; locator: string }> = [];
  for (const r of results) {
    for (const p of r.pointers) {
      const key = p.source + "" + p.locator;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(p);
      }
    }
  }
  return out;
}

/**
 * Compute exactly one verdict per claim.
 * `resultsByClaim` maps claim id -> its applicable check results
 * (a claim may be absent, meaning no check applied).
 */
export function computeVerdicts(
  claims: Claim[],
  resultsByClaim: ReadonlyMap<string, CheckResult[]>,
): VerdictRecord[] {
  return claims.map((claim) => {
    const results = resultsByClaim.get(claim.id) ?? [];
    const pointers = unionPointers(results);

    const evidencedFail = results.some(
      (r) => r.outcome === "fail" && r.pointers.length >= 1,
    );
    if (evidencedFail) {
      return { claimId: claim.id, verdict: "CONTRADICTED", results, pointers };
    }

    const allPass =
      results.length >= 1 && results.every((r) => r.outcome === "pass");
    if (allPass && pointers.length >= 1) {
      return { claimId: claim.id, verdict: "VERIFIED", results, pointers };
    }

    return { claimId: claim.id, verdict: "UNVERIFIABLE", results, pointers };
  });
}
