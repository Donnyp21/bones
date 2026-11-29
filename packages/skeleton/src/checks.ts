/**
 * Check interface, registry, and built-in checks (Requirement 3).
 *
 * Every check is a pure function: same claim + same evidence always
 * produces the same CheckResult (invariant I2 / Req 3.3).
 */
import type { Claim, CheckResult, EvidenceItem } from "./types.js";

/**
 * A check declares which claim kinds it applies to and evaluates one claim
 * against its collected evidence items.
 */
export interface Check {
  /** Unique identifier used in CheckResult.checkId. */
  id: string;
  /**
   * Claim kinds this check handles.  Empty array means applies to every kind.
   */
  kinds: string[];
  /**
   * Pure evaluation function — no side-effects, no I/O, referentially
   * transparent: identical inputs => identical output.
   */
  run(claim: Claim, evidence: EvidenceItem[]): CheckResult;
}

/** Holds a set of checks and dispatches them against claims. */
export class CheckRegistry {
  private readonly checks: Check[] = [];

  /** Add a check to the registry. */
  register(check: Check): void {
    this.checks.push(check);
  }

  /**
   * Run every applicable check for one claim against its evidence.
   * Returns all results; the verdict engine decides the aggregate outcome.
   */
  runAll(claim: Claim, evidence: EvidenceItem[]): CheckResult[] {
    const results: CheckResult[] = [];
    for (const check of this.checks) {
      if (check.kinds.length === 0 || check.kinds.includes(claim.kind)) {
        results.push(check.run(claim, evidence));
      }
    }
    return results;
  }
}

// ---------------------------------------------------------------------------
// Built-in: exact-value
// ---------------------------------------------------------------------------

/**
 * Passes when at least one non-null evidence item's value strictly equals
 * (===) the claim's expected value.  Applies to kind "value".
 */
export const exactValueCheck: Check = {
  id: "exact-value",
  kinds: ["value"],

  run(claim: Claim, evidence: EvidenceItem[]): CheckResult {
    // A numeric claim with a tolerance is the numeric-value check's job:
    // strict equality would contradict a value that is within tolerance.
    if (typeof claim.expected === "number" && (claim.tolerance ?? 0) > 0) {
      return {
        checkId: "exact-value",
        claimId: claim.id,
        outcome: "inconclusive",
        pointers: [],
        detail: "numeric claim with tolerance — deferred to numeric-value",
      };
    }
    const usable = evidence.filter((e) => e.value !== null);

    if (usable.length === 0) {
      return {
        checkId: "exact-value",
        claimId: claim.id,
        outcome: "inconclusive",
        pointers: [],
        detail: "no usable evidence items",
      };
    }

    for (const item of usable) {
      if (item.value === claim.expected) {
        return {
          checkId: "exact-value",
          claimId: claim.id,
          outcome: "pass",
          pointers: [{ source: item.source, locator: item.locator }],
          detail:
            "expected " + JSON.stringify(claim.expected) +
            ", found " + JSON.stringify(item.value) +
            " at " + item.source + " / " + item.locator,
        };
      }
    }

    const counter = usable[0]!;
    return {
      checkId: "exact-value",
      claimId: claim.id,
      outcome: "fail",
      pointers: [{ source: counter.source, locator: counter.locator }],
      detail:
        "expected " + JSON.stringify(claim.expected) +
        ", found " + JSON.stringify(counter.value) +
        " at " + counter.source + " / " + counter.locator,
    };
  },
};

// ---------------------------------------------------------------------------
// Built-in: numeric-value
// ---------------------------------------------------------------------------

/**
 * Passes when at least one numeric evidence item lies within the claim's
 * tolerance (default 0) of the numeric expected value. Applies to kind
 * "value" when the expected value is a number; inconclusive otherwise.
 */
export const numericValueCheck: Check = {
  id: "numeric-value",
  kinds: ["value"],

  run(claim: Claim, evidence: EvidenceItem[]): CheckResult {
    const base = { checkId: "numeric-value", claimId: claim.id };
    if (typeof claim.expected !== "number") {
      return { ...base, outcome: "inconclusive", pointers: [], detail: "expected value is not numeric" };
    }
    const numeric = evidence.filter(
      (e): e is EvidenceItem & { value: number } => typeof e.value === "number",
    );
    if (numeric.length === 0) {
      return { ...base, outcome: "inconclusive", pointers: [], detail: "no numeric evidence items" };
    }
    const tolerance = claim.tolerance ?? 0;
    for (const item of numeric) {
      if (Math.abs(item.value - claim.expected) <= tolerance) {
        return {
          ...base,
          outcome: "pass",
          pointers: [{ source: item.source, locator: item.locator }],
          detail:
            "expected " + claim.expected + " ±" + tolerance +
            ", found " + item.value + " at " + item.source + " / " + item.locator,
        };
      }
    }
    const closest = numeric.reduce((a, b) =>
      Math.abs(b.value - (claim.expected as number)) < Math.abs(a.value - (claim.expected as number)) ? b : a,
    );
    return {
      ...base,
      outcome: "fail",
      pointers: [{ source: closest.source, locator: closest.locator }],
      detail:
        "expected " + claim.expected + " ±" + tolerance +
        ", closest found " + closest.value + " at " + closest.source + " / " + closest.locator,
    };
  },
};

// ---------------------------------------------------------------------------
// Built-in: contains-text
// ---------------------------------------------------------------------------

/**
 * Passes when at least one text evidence item contains the expected string
 * (case-sensitive). Applies to kind "text".
 */
export const containsTextCheck: Check = {
  id: "contains-text",
  kinds: ["text"],

  run(claim: Claim, evidence: EvidenceItem[]): CheckResult {
    const base = { checkId: "contains-text", claimId: claim.id };
    const needle = String(claim.expected);
    const texts = evidence.filter(
      (e): e is EvidenceItem & { value: string } => typeof e.value === "string",
    );
    if (texts.length === 0) {
      return { ...base, outcome: "inconclusive", pointers: [], detail: "no text evidence items" };
    }
    for (const item of texts) {
      if (item.value.includes(needle)) {
        return {
          ...base,
          outcome: "pass",
          pointers: [{ source: item.source, locator: item.locator }],
          detail: "found " + JSON.stringify(needle) + " in " + item.source + " / " + item.locator,
        };
      }
    }
    const counter = texts[0]!;
    return {
      ...base,
      outcome: "fail",
      pointers: [{ source: counter.source, locator: counter.locator }],
      detail: "did not find " + JSON.stringify(needle) + " in " + counter.source + " / " + counter.locator,
    };
  },
};

/** A registry pre-loaded with all built-in checks. */
export function builtinChecks(): CheckRegistry {
  const registry = new CheckRegistry();
  registry.register(exactValueCheck);
  registry.register(numericValueCheck);
  registry.register(containsTextCheck);
  return registry;
}
