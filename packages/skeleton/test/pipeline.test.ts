import { describe, expect, it } from "vitest";
import { runPipeline } from "../src/pipeline.js";
import {
  jsonPathCollector,
  type CollectorEntry,
  type Fetcher,
} from "../src/evidence.js";
import type { Claim, RunInput } from "../src/types.js";

const FIXED = "2026-11-29T00:00:00.000Z";
const now = () => FIXED;

const fetcher: Fetcher = async (source) => {
  if (source === "doc.json") return JSON.stringify({ supply: 90 });
  throw new Error(`unknown source ${source}`);
};

/** Wrap a collector so it only collects for one claim id. */
function onlyFor(entry: CollectorEntry, claimId: string): CollectorEntry {
  return {
    ...entry,
    collect: async (claim: Claim, f: Fetcher, n: () => string) =>
      claim.id === claimId ? entry.collect(claim, f, n) : [],
  };
}

// Fixture: one VERIFIED (inline evidence matches), one CONTRADICTED (JSON
// evidence disagrees), one UNVERIFIABLE (no evidence at all).
const input: RunInput = {
  claims: [
    { id: "v", kind: "value", subject: "inline value", expected: 42 },
    { id: "c", kind: "value", subject: "supply from doc", expected: 100 },
    { id: "u", kind: "value", subject: "nothing known", expected: "?" },
  ],
  inlineEvidence: { v: 42 },
};
const deps = {
  now,
  fetcher,
  collectors: [onlyFor(jsonPathCollector("supply", "doc.json", "supply"), "c")],
};

describe("runPipeline end-to-end", () => {
  it("produces VERIFIED + CONTRADICTED + UNVERIFIABLE and a reproducible digest", async () => {
    const out1 = await runPipeline(input, deps);
    const byId = new Map(out1.verdicts.map((v) => [v.claimId, v.verdict]));
    expect(byId.get("v")).toBe("VERIFIED");
    expect(byId.get("c")).toBe("CONTRADICTED");
    expect(byId.get("u")).toBe("UNVERIFIABLE");
    expect(out1.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(out1.report).toContain("## Signature");

    const out2 = await runPipeline(input, deps);
    expect(out2.digest).toBe(out1.digest);
    expect(out2.report).toBe(out1.report);
  });

  it("rejects a malformed claim set at intake", async () => {
    await expect(
      runPipeline({ claims: [{ id: "x" } as never] }, { now }),
    ).rejects.toThrow(/Claim set rejected/);
  });
});
