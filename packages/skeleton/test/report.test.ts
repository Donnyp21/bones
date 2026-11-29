import { describe, expect, it } from "vitest";
import { canonicalStringify, digestRun, renderReport, type RunCore } from "../src/report.js";
import type { VerdictRecord } from "../src/types.js";

const verdicts: VerdictRecord[] = [
  {
    claimId: "a",
    verdict: "VERIFIED",
    results: [
      { checkId: "exact-value", claimId: "a", outcome: "pass", pointers: [{ source: "s", locator: "l" }], detail: "ok" },
    ],
    pointers: [{ source: "s", locator: "l" }],
  },
  {
    claimId: "b",
    verdict: "CONTRADICTED",
    results: [
      { checkId: "exact-value", claimId: "b", outcome: "fail", pointers: [{ source: "s2", locator: "l2" }], detail: "no" },
    ],
    pointers: [{ source: "s2", locator: "l2" }],
  },
  { claimId: "c", verdict: "UNVERIFIABLE", results: [], pointers: [] },
];
const core: RunCore = {
  claims: [
    { id: "a", kind: "value", subject: "sa", expected: 1 },
    { id: "b", kind: "value", subject: "sb", expected: 2 },
    { id: "c", kind: "value", subject: "sc", expected: 3 },
  ],
  verdicts,
  generatedAt: "2026-11-29T00:00:00.000Z",
};

describe("canonicalStringify", () => {
  it("sorts object keys at every depth and is stable", () => {
    expect(canonicalStringify({ b: 1, a: { d: 2, c: 3 } })).toBe(
      canonicalStringify({ a: { c: 3, d: 2 }, b: 1 }),
    );
    expect(canonicalStringify({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
  });
});

describe("digestRun + renderReport", () => {
  it("digest is a 64-hex SHA-256 and stable for identical cores", () => {
    const d = digestRun(core);
    expect(d).toMatch(/^[0-9a-f]{64}$/);
    expect(digestRun(core)).toBe(d);
    expect(digestRun({ ...core, generatedAt: "2026-11-29T01:00:00.000Z" })).not.toBe(d);
  });

  it("report has one section per claim and a Signature section with the digest", () => {
    const d = digestRun(core);
    const report = renderReport(core, d);
    expect(report).toContain("## a — VERIFIED");
    expect(report).toContain("## b — CONTRADICTED");
    expect(report).toContain("## c — UNVERIFIABLE");
    expect(report).toContain("## Signature");
    expect(report).toContain(`SHA-256: ${d}`);
  });

  it("VERIFIED and CONTRADICTED sections list at least one evidence pointer", () => {
    const report = renderReport(core, digestRun(core));
    const aSection = report.split("## a — VERIFIED")[1]!.split("## b")[0]!;
    const bSection = report.split("## b — CONTRADICTED")[1]!.split("## c")[0]!;
    expect(aSection).toContain("s / l");
    expect(bSection).toContain("s2 / l2");
  });
});
