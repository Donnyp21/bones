/**
 * Property-based tests for the verdict engine invariants I1–I5
 * (.kiro/steering/verdict-rules.md), over generated claims and check results.
 */
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { computeVerdicts } from "../src/verdict.js";
import { digestRun } from "../src/report.js";
import type { CheckResult, Claim } from "../src/types.js";

const pointerArb = fc.record({
  source: fc.string({ minLength: 1, maxLength: 8 }),
  locator: fc.string({ minLength: 1, maxLength: 8 }),
});

const resultArb = (claimId: string): fc.Arbitrary<CheckResult> =>
  fc.record({
    checkId: fc.string({ minLength: 1, maxLength: 6 }),
    claimId: fc.constant(claimId),
    outcome: fc.constantFrom("pass", "fail", "inconclusive"),
    pointers: fc.array(pointerArb, { maxLength: 3 }),
    detail: fc.string({ maxLength: 10 }),
  });

const scenarioArb = fc
  .array(
    fc.record({
      id: fc.string({ minLength: 1, maxLength: 6 }),
      resultCount: fc.nat({ max: 4 }),
    }),
    { minLength: 1, maxLength: 5 },
  )
  .chain((specs) => {
    // Deduplicate claim ids so the scenario is a valid claim set.
    const unique = [...new Map(specs.map((s) => [s.id, s])).values()];
    return fc
      .tuple(
        ...unique.map((s) =>
          fc.array(resultArb(s.id), {
            minLength: s.resultCount,
            maxLength: s.resultCount,
          }),
        ),
      )
      .map((resultsPerClaim) => {
        const claims: Claim[] = unique.map((s) => ({
          id: s.id,
          kind: "value",
          subject: "s",
          expected: 1,
        }));
        const map = new Map<string, CheckResult[]>(
          unique.map((s, i) => [s.id, resultsPerClaim[i]!]),
        );
        return { claims, map };
      });
  });

describe("verdict engine invariants (fast-check)", () => {
  it("I1: no evidence pointers anywhere => never VERIFIED", () => {
    fc.assert(
      fc.property(scenarioArb, ({ claims, map }) => {
        const stripped = new Map(
          [...map].map(([k, rs]) => [
            k,
            rs.map((r) => ({ ...r, pointers: [] })),
          ]),
        );
        for (const rec of computeVerdicts(claims, stripped)) {
          expect(rec.verdict).not.toBe("VERIFIED");
        }
      }),
    );
  });

  it("I2: determinism — identical inputs give identical verdicts and digest", () => {
    fc.assert(
      fc.property(scenarioArb, ({ claims, map }) => {
        const a = computeVerdicts(claims, map);
        const b = computeVerdicts(claims, map);
        expect(a).toEqual(b);
        const core = { claims, verdicts: a, generatedAt: "2026-11-29T00:00:00.000Z" };
        expect(digestRun(core)).toBe(
          digestRun({ claims, verdicts: b, generatedAt: "2026-11-29T00:00:00.000Z" }),
        );
      }),
    );
  });

  it("I3: every VERIFIED record carries >= 1 evidence pointer", () => {
    fc.assert(
      fc.property(scenarioArb, ({ claims, map }) => {
        for (const rec of computeVerdicts(claims, map)) {
          if (rec.verdict === "VERIFIED") expect(rec.pointers.length).toBeGreaterThanOrEqual(1);
        }
      }),
    );
  });

  it("I4: every CONTRADICTED record has a failing check with >= 1 pointer", () => {
    fc.assert(
      fc.property(scenarioArb, ({ claims, map }) => {
        for (const rec of computeVerdicts(claims, map)) {
          if (rec.verdict === "CONTRADICTED") {
            expect(
              rec.results.some((r) => r.outcome === "fail" && r.pointers.length >= 1),
            ).toBe(true);
          }
        }
      }),
    );
  });

  it("I5: verdicts are total — exactly one record per claim, ids preserved in order", () => {
    fc.assert(
      fc.property(scenarioArb, ({ claims, map }) => {
        const records = computeVerdicts(claims, map);
        expect(records.map((r) => r.claimId)).toEqual(claims.map((c) => c.id));
      }),
    );
  });
});
