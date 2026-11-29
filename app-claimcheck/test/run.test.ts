import { describe, expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseClaimCheckInput } from "../src/input.js";
import { runClaimCheck, localFetcher, summarizeVerdicts } from "../src/run.js";
import type { Fetcher } from "@bones/skeleton";

// ---------------------------------------------------------------------------
// In-memory fetcher replicating examples/scout-report/evidence/
// ---------------------------------------------------------------------------

const SUBMISSION_RECORD = JSON.stringify({
  id: "01a2216e-767a-7494-bcfe-cd7f5a26b75f",
  bounty: "make-minecraft-01",
  title: "HIGHWATER",
  status: "finished",
  prize_usd: 1000,
  owner: "donny-permana",
  submitted_at: "2026-11-28",
  platform: "make.fun",
});

const SUPPLY_SNAPSHOT = JSON.stringify({
  token: "CTX",
  node: 2467,
  graph: 2,
  claimable: 60000,
  snapshot_at: "2026-11-29T00:00:00.000Z",
  source: "contextgraph",
});

const SCOUT_NOTES = `Scout report — HIGHWATER submission — 2026-11-29

Submission 01a2216e-767a-7494-bcfe-cd7f5a26b75f (HIGHWATER, make-minecraft-01) was
located on make.fun. Status confirmed as "finished" via API-verified read of the
submission record. Prize pool listed as $1000 USD in the official record.

Contextgraph snapshot: Node #2467 (Graph 2) carries a claimable amount of
60,000 CTX.

No payout receipt located in the evidence bundle.

Reviewed by: bones-scout-agent
`;

const inMemoryFetcher: Fetcher = async (source: string): Promise<string> => {
  // Strip any leading baseDir prefix; just match on trailing path segments
  if (source.endsWith("submission-record.json")) return SUBMISSION_RECORD;
  if (source.endsWith("supply-snapshot.json")) return SUPPLY_SNAPSHOT;
  if (source.endsWith("scout-notes.txt")) return SCOUT_NOTES;
  // payout-receipt.json is deliberately absent
  throw new Error(`file not found: ${source}`);
};

// Fixed clock for deterministic digests
const FIXED = "2026-11-29T06:00:00.000Z";
const fixedClock = () => FIXED;

// ---------------------------------------------------------------------------
// Fixture: the scout-report claims document (matches examples/scout-report/claims.json)
// ---------------------------------------------------------------------------

const SCOUT_REPORT_DOC = {
  title: "Scout report fact-check — HIGHWATER submission — 2026-11-29",
  claims: [
    {
      id: "submission-id",
      kind: "value",
      subject: "HIGHWATER submission ID on make.fun",
      expected: "01a2216e-767a-7494-bcfe-cd7f5a26b75f",
      evidence: [
        { type: "json", source: "evidence/submission-record.json", path: "id" },
      ],
    },
    {
      id: "submission-status",
      kind: "value",
      subject: "HIGHWATER submission status on make.fun",
      expected: "finished",
      evidence: [
        { type: "json", source: "evidence/submission-record.json", path: "status" },
      ],
    },
    {
      id: "prize-pool",
      kind: "value",
      subject: "HIGHWATER prize pool in USD",
      expected: 2000,
      evidence: [
        { type: "json", source: "evidence/submission-record.json", path: "prize_usd" },
      ],
    },
    {
      id: "ctx-node-claim",
      kind: "value",
      subject: "Contextgraph Node #2467 claimable amount (CTX)",
      expected: 60000,
      evidence: [
        { type: "json", source: "evidence/supply-snapshot.json", path: "claimable" },
      ],
    },
    {
      id: "notes-mention-verified",
      kind: "text",
      subject: "Scout notes describe the submission as API-verified",
      expected: "API-verified",
      evidence: [{ type: "text", source: "evidence/scout-notes.txt" }],
    },
    {
      id: "payout-receipt",
      kind: "value",
      subject: "Payout receipt recorded in evidence bundle",
      expected: true,
      evidence: [
        { type: "json", source: "evidence/payout-receipt.json", path: "paid" },
      ],
    },
    {
      id: "unbacked-claim",
      kind: "value",
      subject: "Reviewer sign-off recorded (no evidence supplied)",
      expected: true,
    },
  ],
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("runClaimCheck end-to-end over scout-report example", () => {
  it("produces the expected verdict for each claim", async () => {
    const parsed = parseClaimCheckInput(SCOUT_REPORT_DOC);
    const output = await runClaimCheck(parsed, {
      now: fixedClock,
      fetcher: inMemoryFetcher,
    });

    const byId = new Map(output.verdicts.map((v) => [v.claimId, v.verdict]));

    expect(byId.get("submission-id")).toBe("VERIFIED");
    expect(byId.get("submission-status")).toBe("VERIFIED");
    expect(byId.get("prize-pool")).toBe("CONTRADICTED");
    expect(byId.get("ctx-node-claim")).toBe("VERIFIED");
    expect(byId.get("notes-mention-verified")).toBe("VERIFIED");
    expect(byId.get("payout-receipt")).toBe("UNVERIFIABLE");
    expect(byId.get("unbacked-claim")).toBe("UNVERIFIABLE");
  });

  it("covers all 7 claims with exactly one verdict each", async () => {
    const parsed = parseClaimCheckInput(SCOUT_REPORT_DOC);
    const output = await runClaimCheck(parsed, {
      now: fixedClock,
      fetcher: inMemoryFetcher,
    });

    expect(output.verdicts).toHaveLength(7);
    // Every claim id appears exactly once
    const ids = output.verdicts.map((v) => v.claimId);
    const unique = new Set(ids);
    expect(unique.size).toBe(7);
  });

  it("produces a 64-hex-char digest", async () => {
    const parsed = parseClaimCheckInput(SCOUT_REPORT_DOC);
    const output = await runClaimCheck(parsed, {
      now: fixedClock,
      fetcher: inMemoryFetcher,
    });
    expect(output.digest).toMatch(/^[0-9a-f]{64}$/);
  });

  it("digest is reproducible with the same clock", async () => {
    const parsed = parseClaimCheckInput(SCOUT_REPORT_DOC);
    const deps = { now: fixedClock, fetcher: inMemoryFetcher };

    const out1 = await runClaimCheck(parsed, deps);
    const out2 = await runClaimCheck(parsed, deps);

    expect(out2.digest).toBe(out1.digest);
    expect(out2.report).toBe(out1.report);
  });

  it("report is Markdown containing verdict tokens and a Signature section", async () => {
    const parsed = parseClaimCheckInput(SCOUT_REPORT_DOC);
    const output = await runClaimCheck(parsed, {
      now: fixedClock,
      fetcher: inMemoryFetcher,
    });

    expect(output.report).toContain("VERIFIED");
    expect(output.report).toContain("CONTRADICTED");
    expect(output.report).toContain("UNVERIFIABLE");
    expect(output.report).toContain("## Signature");
  });

  it("report cites evidence pointers for VERIFIED and CONTRADICTED claims", async () => {
    const parsed = parseClaimCheckInput(SCOUT_REPORT_DOC);
    const output = await runClaimCheck(parsed, {
      now: fixedClock,
      fetcher: inMemoryFetcher,
    });

    // VERIFIED claims must have at least one pointer
    const verified = output.verdicts.filter((v) => v.verdict === "VERIFIED");
    for (const v of verified) {
      expect(v.pointers.length).toBeGreaterThan(0);
    }

    // CONTRADICTED claims must have at least one pointer
    const contradicted = output.verdicts.filter((v) => v.verdict === "CONTRADICTED");
    for (const v of contradicted) {
      expect(v.pointers.length).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------------------
// Bundled example on disk — the shipped files themselves, via localFetcher.
// Guards against the in-memory fixtures above drifting from the example.
// ---------------------------------------------------------------------------

describe("bundled examples/scout-report on disk", () => {
  it("produces the design's verdict table from the real files", async () => {
    const exampleDir = join(
      dirname(fileURLToPath(import.meta.url)),
      "..",
      "examples",
      "scout-report",
    );
    const raw = JSON.parse(
      await readFile(join(exampleDir, "claims.json"), "utf8"),
    ) as unknown;
    const parsed = parseClaimCheckInput(raw);
    const output = await runClaimCheck(parsed, {
      now: fixedClock,
      fetcher: localFetcher(exampleDir),
    });

    const byId = new Map(output.verdicts.map((v) => [v.claimId, v.verdict]));
    expect(byId.get("submission-id")).toBe("VERIFIED");
    expect(byId.get("submission-status")).toBe("VERIFIED");
    expect(byId.get("prize-pool")).toBe("CONTRADICTED");
    expect(byId.get("ctx-node-claim")).toBe("VERIFIED");
    expect(byId.get("notes-mention-verified")).toBe("VERIFIED");
    expect(byId.get("payout-receipt")).toBe("UNVERIFIABLE");
    expect(byId.get("unbacked-claim")).toBe("UNVERIFIABLE");
    expect(summarizeVerdicts(output.verdicts).exitCode).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Check composition — the composite value check (see src/run.ts).
// With both skeleton built-ins registered, a string claim would get
// pass (exact-value) + inconclusive (numeric-value) and could never be
// VERIFIED. The composite delegates by expected type: exactly one result.
// ---------------------------------------------------------------------------

describe("composite value check", () => {
  it("a string value claim with matching evidence is VERIFIED", async () => {
    const parsed = parseClaimCheckInput({
      claims: [
        {
          id: "s",
          kind: "value",
          subject: "status string",
          expected: "finished",
          evidence: [{ type: "inline", value: "finished" }],
        },
      ],
    });
    const output = await runClaimCheck(parsed, { now: fixedClock });
    expect(output.verdicts[0]!.verdict).toBe("VERIFIED");
    expect(output.verdicts[0]!.results).toHaveLength(1);
    expect(output.verdicts[0]!.results[0]!.checkId).toBe("exact-value");
  });

  it("a numeric claim within tolerance is VERIFIED via numeric-value", async () => {
    const parsed = parseClaimCheckInput({
      claims: [
        {
          id: "n",
          kind: "value",
          subject: "approx amount",
          expected: 100,
          tolerance: 5,
          evidence: [{ type: "inline", value: 103 }],
        },
      ],
    });
    const output = await runClaimCheck(parsed, { now: fixedClock });
    expect(output.verdicts[0]!.verdict).toBe("VERIFIED");
    expect(output.verdicts[0]!.results[0]!.checkId).toBe("numeric-value");
  });

  it("a numeric claim outside tolerance is CONTRADICTED", async () => {
    const parsed = parseClaimCheckInput({
      claims: [
        {
          id: "n",
          kind: "value",
          subject: "approx amount",
          expected: 100,
          tolerance: 5,
          evidence: [{ type: "inline", value: 120 }],
        },
      ],
    });
    const output = await runClaimCheck(parsed, { now: fixedClock });
    expect(output.verdicts[0]!.verdict).toBe("CONTRADICTED");
  });
});

// ---------------------------------------------------------------------------
// summarizeVerdicts
// ---------------------------------------------------------------------------

describe("summarizeVerdicts", () => {
  it("counts each verdict kind correctly", async () => {
    const parsed = parseClaimCheckInput(SCOUT_REPORT_DOC);
    const output = await runClaimCheck(parsed, {
      now: fixedClock,
      fetcher: inMemoryFetcher,
    });

    const summary = summarizeVerdicts(output.verdicts);
    // 4 VERIFIED (submission-id, submission-status, ctx-node-claim, notes-mention-verified)
    expect(summary.verified).toBe(4);
    // 1 CONTRADICTED (prize-pool)
    expect(summary.contradicted).toBe(1);
    // 2 UNVERIFIABLE (payout-receipt, unbacked-claim)
    expect(summary.unverifiable).toBe(2);
    expect(summary.total).toBe(7);
  });

  it("exit code is 1 when CONTRADICTED claims exist", async () => {
    const parsed = parseClaimCheckInput(SCOUT_REPORT_DOC);
    const output = await runClaimCheck(parsed, {
      now: fixedClock,
      fetcher: inMemoryFetcher,
    });
    const summary = summarizeVerdicts(output.verdicts);
    expect(summary.exitCode).toBe(1);
  });

  it("exit code is 0 when no CONTRADICTED claims exist", async () => {
    const parsed = parseClaimCheckInput({
      claims: [
        {
          id: "c1",
          kind: "value",
          subject: "inline value",
          expected: 42,
          evidence: [{ type: "inline", value: 42 }],
        },
      ],
    });
    const output = await runClaimCheck(parsed, { now: fixedClock });
    const summary = summarizeVerdicts(output.verdicts);
    expect(summary.exitCode).toBe(0);
  });

  it("exit code is 0 when all claims are UNVERIFIABLE", async () => {
    const parsed = parseClaimCheckInput({
      claims: [
        { id: "u", kind: "value", subject: "unknown", expected: "?" },
      ],
    });
    const output = await runClaimCheck(parsed, { now: fixedClock });
    const summary = summarizeVerdicts(output.verdicts);
    expect(summary.exitCode).toBe(0);
    expect(summary.unverifiable).toBe(1);
  });
});
