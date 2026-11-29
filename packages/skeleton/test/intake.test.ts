import { describe, expect, it } from "vitest";
import { IntakeError, validateClaimSet } from "../src/intake.js";

describe("validateClaimSet", () => {
  it("accepts a valid set and preserves optional fields", () => {
    const claims = validateClaimSet([
      { id: "a", kind: "value", subject: "supply", expected: 42, tolerance: 1, note: "n" },
    ]);
    expect(claims).toHaveLength(1);
    expect(claims[0]!.tolerance).toBe(1);
    expect(claims[0]!.note).toBe("n");
  });

  it("rejects a claim with a missing field, naming the problem", () => {
    expect(() => validateClaimSet([{ id: "a", kind: "value", expected: 1 }])).toThrow(
      IntakeError,
    );
    try {
      validateClaimSet([{ id: "a", kind: "value", expected: 1 }]);
    } catch (err) {
      expect((err as IntakeError).problems.join(" ")).toContain("subject");
    }
  });

  it("rejects duplicate ids", () => {
    expect(() =>
      validateClaimSet([
        { id: "a", kind: "value", subject: "s", expected: 1 },
        { id: "a", kind: "value", subject: "s", expected: 2 },
      ]),
    ).toThrow(/duplicate id/);
  });

  it("rejects a non-scalar expected value", () => {
    expect(() =>
      validateClaimSet([{ id: "a", kind: "value", subject: "s", expected: { x: 1 } }]),
    ).toThrow(/expected must be/);
  });

  it("rejects non-object entries and negative tolerance", () => {
    expect(() => validateClaimSet([42])).toThrow(/must be an object/);
    expect(() =>
      validateClaimSet([
        { id: "a", kind: "value", subject: "s", expected: 1, tolerance: -1 },
      ]),
    ).toThrow(/tolerance/);
  });
});
