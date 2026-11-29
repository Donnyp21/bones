import { describe, expect, it } from "vitest";
import { computeVerdicts } from "../src/verdict.js";
import type { CheckResult, Claim } from "../src/types.js";

const claim: Claim = { id: "c", kind: "value", subject: "s", expected: 1 };
const result = (
  outcome: CheckResult["outcome"],
  pointers: CheckResult["pointers"] = [],
): CheckResult => ({ checkId: "x", claimId: "c", outcome, pointers, detail: "" });
const ptr = [{ source: "s", locator: "l" }];
const verdictOf = (results: CheckResult[]) =>
  computeVerdicts([claim], new Map([["c", results]]))[0]!;

describe("computeVerdicts — verdict-rules.md", () => {
  it("rule 1: all pass with evidence -> VERIFIED", () => {
    expect(verdictOf([result("pass", ptr)]).verdict).toBe("VERIFIED");
  });

  it("rule 2: an evidenced failure -> CONTRADICTED", () => {
    expect(verdictOf([result("fail", ptr)]).verdict).toBe("CONTRADICTED");
  });

  it("rule 3: no results at all -> UNVERIFIABLE", () => {
    expect(verdictOf([]).verdict).toBe("UNVERIFIABLE");
    expect(computeVerdicts([claim], new Map())[0]!.verdict).toBe("UNVERIFIABLE");
  });

  it("I1: passes with zero pointers can never be VERIFIED", () => {
    expect(verdictOf([result("pass", [])]).verdict).toBe("UNVERIFIABLE");
  });

  it("a bare failure without evidence contradicts nothing", () => {
    expect(verdictOf([result("fail", [])]).verdict).toBe("UNVERIFIABLE");
  });

  it("any inconclusive blocks VERIFIED", () => {
    expect(verdictOf([result("pass", ptr), result("inconclusive")]).verdict).toBe(
      "UNVERIFIABLE",
    );
  });

  it("I6: pass + evidenced fail -> CONTRADICTED; pass + bare fail -> UNVERIFIABLE", () => {
    expect(verdictOf([result("pass", ptr), result("fail", ptr)]).verdict).toBe(
      "CONTRADICTED",
    );
    expect(verdictOf([result("pass", ptr), result("fail", [])]).verdict).toBe(
      "UNVERIFIABLE",
    );
  });

  it("I5: exactly one record per claim, pointers unioned and deduplicated", () => {
    const records = computeVerdicts(
      [claim, { ...claim, id: "d" }],
      new Map([["c", [result("pass", ptr), result("pass", ptr)]]]),
    );
    expect(records).toHaveLength(2);
    expect(records[0]!.pointers).toEqual(ptr);
  });
});
