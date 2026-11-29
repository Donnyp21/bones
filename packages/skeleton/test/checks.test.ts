import { describe, expect, it } from "vitest";
import {
  builtinChecks,
  containsTextCheck,
  exactValueCheck,
  numericValueCheck,
} from "../src/checks.js";
import type { Claim, EvidenceItem } from "../src/types.js";

const ev = (value: EvidenceItem["value"], locator = "p"): EvidenceItem => ({
  source: "src",
  locator,
  value,
  collectedAt: "2026-11-29T00:00:00.000Z",
});
const valueClaim = (expected: Claim["expected"], extra: Partial<Claim> = {}): Claim => ({
  id: "c",
  kind: "value",
  subject: "s",
  expected,
  ...extra,
});

describe("exactValueCheck", () => {
  it("passes on strict equality, with a pointer", () => {
    const r = exactValueCheck.run(valueClaim(42), [ev(42)]);
    expect(r.outcome).toBe("pass");
    expect(r.pointers).toEqual([{ source: "src", locator: "p" }]);
  });

  it("fails with counter-evidence when values differ", () => {
    const r = exactValueCheck.run(valueClaim(42), [ev(41)]);
    expect(r.outcome).toBe("fail");
    expect(r.pointers).toHaveLength(1);
  });

  it("is inconclusive with no usable evidence", () => {
    expect(exactValueCheck.run(valueClaim(42), []).outcome).toBe("inconclusive");
    expect(exactValueCheck.run(valueClaim(42), [ev(null)]).outcome).toBe("inconclusive");
  });

  it("defers numeric claims with tolerance to numeric-value", () => {
    const r = exactValueCheck.run(valueClaim(42, { tolerance: 2 }), [ev(41)]);
    expect(r.outcome).toBe("inconclusive");
  });
});

describe("numericValueCheck", () => {
  it("passes within tolerance", () => {
    const r = numericValueCheck.run(valueClaim(100, { tolerance: 5 }), [ev(103)]);
    expect(r.outcome).toBe("pass");
  });

  it("fails outside tolerance, pointing at the closest value", () => {
    const r = numericValueCheck.run(valueClaim(100, { tolerance: 5 }), [
      ev(120, "a"),
      ev(110, "b"),
    ]);
    expect(r.outcome).toBe("fail");
    expect(r.pointers[0]!.locator).toBe("b");
  });

  it("is inconclusive for non-numeric expected or evidence", () => {
    expect(numericValueCheck.run(valueClaim("x"), [ev(1)]).outcome).toBe("inconclusive");
    expect(numericValueCheck.run(valueClaim(1), [ev("s")]).outcome).toBe("inconclusive");
  });
});

describe("containsTextCheck", () => {
  const textClaim: Claim = { id: "c", kind: "text", subject: "s", expected: "needle" };
  it("passes when the text contains the expected string", () => {
    expect(containsTextCheck.run(textClaim, [ev("a needle in text")]).outcome).toBe("pass");
  });
  it("fails with a pointer when absent from all text evidence", () => {
    const r = containsTextCheck.run(textClaim, [ev("haystack only")]);
    expect(r.outcome).toBe("fail");
    expect(r.pointers).toHaveLength(1);
  });
  it("is inconclusive without text evidence", () => {
    expect(containsTextCheck.run(textClaim, [ev(5)]).outcome).toBe("inconclusive");
  });
});

describe("determinism (Req 3.3)", () => {
  it("every built-in check returns deep-equal results on repeated runs", () => {
    const registry = builtinChecks();
    const claim = valueClaim(42);
    const evidence = [ev(42), ev(41, "q")];
    expect(registry.runAll(claim, evidence)).toEqual(registry.runAll(claim, evidence));
  });
});
