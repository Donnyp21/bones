/**
 * Signed report rendering (Requirement 5).
 *
 * The signature is a SHA-256 digest over the canonical JSON of
 * { claims, verdicts, generatedAt }. Canonical = object keys sorted
 * recursively, arrays in run order, no whitespace — so identical inputs
 * with the same clock produce a byte-identical report and digest.
 */
import { createHash } from "node:crypto";
import type { Claim, VerdictRecord } from "./types.js";

/** Deterministic JSON stringify: object keys sorted at every depth. */
export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return "[" + value.map(canonicalStringify).join(",") + "]";
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return (
    "{" +
    entries.map(([k, v]) => JSON.stringify(k) + ":" + canonicalStringify(v)).join(",") +
    "}"
  );
}

/** The signed content of a run: everything a verdict rests on. */
export interface RunCore {
  claims: Claim[];
  verdicts: VerdictRecord[];
  generatedAt: string;
}

/** SHA-256 hex digest over the canonical form of a run's core content. */
export function digestRun(core: RunCore): string {
  return createHash("sha256").update(canonicalStringify(core), "utf8").digest("hex");
}

/** Render the human-readable Markdown report for a completed run. */
export function renderReport(core: RunCore, digest: string): string {
  const claimById = new Map(core.claims.map((c) => [c.id, c]));
  const counts = { VERIFIED: 0, CONTRADICTED: 0, UNVERIFIABLE: 0 };
  for (const v of core.verdicts) counts[v.verdict]++;

  const lines: string[] = [
    "# BONES Verification Report",
    "",
    `Generated: ${core.generatedAt}`,
    "",
    `Claims: ${core.verdicts.length} — VERIFIED ${counts.VERIFIED}, ` +
      `CONTRADICTED ${counts.CONTRADICTED}, UNVERIFIABLE ${counts.UNVERIFIABLE}`,
    "",
  ];

  for (const record of core.verdicts) {
    const claim = claimById.get(record.claimId);
    lines.push(`## ${record.claimId} — ${record.verdict}`, "");
    if (claim) {
      lines.push(`- Subject: ${claim.subject}`);
      lines.push(`- Kind: ${claim.kind}`);
      lines.push(`- Expected: ${JSON.stringify(claim.expected)}`);
      if (claim.note) lines.push(`- Note: ${claim.note}`);
    }
    lines.push("", "Checks:");
    if (record.results.length === 0) {
      lines.push("- (no applicable checks)");
    }
    for (const r of record.results) {
      lines.push(`- ${r.checkId}: ${r.outcome} — ${r.detail}`);
    }
    lines.push("", "Evidence:");
    if (record.pointers.length === 0) {
      lines.push("- (none)");
    }
    for (const p of record.pointers) {
      lines.push(`- ${p.source} / ${p.locator}`);
    }
    lines.push("");
  }

  lines.push(
    "## Signature",
    "",
    `SHA-256: ${digest}`,
    "",
    "Recompute by digesting the canonical JSON of { claims, verdicts, generatedAt }.",
    "",
  );
  return lines.join("\n");
}
