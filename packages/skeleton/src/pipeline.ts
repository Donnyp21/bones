/**
 * Pipeline orchestrator: Intake -> Evidence -> Checks -> Verdict -> Report.
 *
 * All side-effecting dependencies (clock, fetcher) are injected, so a run
 * is fully deterministic for identical inputs (invariant I2).
 */
import { validateClaimSet } from "./intake.js";
import {
  EvidenceStore,
  inlineCollector,
  type CollectorEntry,
  type Fetcher,
} from "./evidence.js";
import { CheckRegistry, builtinChecks } from "./checks.js";
import { computeVerdicts } from "./verdict.js";
import { digestRun, renderReport } from "./report.js";
import type { CheckResult, RunInput, RunOutput } from "./types.js";

/** Dependencies a caller may inject; defaults are production-sane. */
export interface PipelineDeps {
  /** Clock: returns an ISO timestamp. Defaults to real time. */
  now?: () => string;
  /** Source fetcher for collectors. Defaults to global fetch (text). */
  fetcher?: Fetcher;
  /** Check registry. Defaults to the built-in checks. */
  registry?: CheckRegistry;
  /** Extra collectors (JSON-path, text, app-specific). Inline is built in. */
  collectors?: CollectorEntry[];
}

const defaultFetcher: Fetcher = async (source) => {
  const res = await fetch(source);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${source}`);
  return res.text();
};

/**
 * Run the full five-stage pipeline over a claim set.
 * Throws IntakeError on a malformed claim set; otherwise always returns a
 * complete RunOutput with exactly one verdict per claim.
 */
export async function runPipeline(
  input: RunInput,
  deps: PipelineDeps = {},
): Promise<RunOutput> {
  const now = deps.now ?? (() => new Date().toISOString());
  const fetcher = deps.fetcher ?? defaultFetcher;
  const registry = deps.registry ?? builtinChecks();

  // Stage 1 — Intake.
  const claims = validateClaimSet(input.claims as unknown[]);

  // Stage 2 — Evidence: inline collector always runs; app collectors run
  // for the claim kinds they declare (empty kinds = all).
  const store = new EvidenceStore();
  const collectors: CollectorEntry[] = [
    inlineCollector(input.inlineEvidence),
    ...(deps.collectors ?? []),
  ];
  for (const claim of claims) {
    for (const entry of collectors) {
      if (entry.kinds.length === 0 || entry.kinds.includes(claim.kind)) {
        store.add(claim.id, await entry.collect(claim, fetcher, now));
      }
    }
  }

  // Stage 3 — Checks.
  const resultsByClaim = new Map<string, CheckResult[]>();
  for (const claim of claims) {
    resultsByClaim.set(claim.id, registry.runAll(claim, store.forClaim(claim.id)));
  }

  // Stage 4 — Verdict.
  const verdicts = computeVerdicts(claims, resultsByClaim);

  // Stage 5 — Report (signed).
  const generatedAt = now();
  const core = { claims, verdicts, generatedAt };
  const digest = digestRun(core);
  const report = renderReport(core, digest);

  return { claims, verdicts, generatedAt, digest, report };
}
