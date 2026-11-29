/**
 * ClaimCheck run logic: localFetcher, runClaimCheck, summarizeVerdicts.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  runPipeline,
  CheckRegistry,
  containsTextCheck,
  exactValueCheck,
  numericValueCheck,
  type Check,
  type RunOutput,
  type Fetcher,
  type PipelineDeps,
} from "@bones/skeleton";
import type { VerdictRecord } from "@bones/skeleton";
import { toPipelineArgs, type ClaimCheckInput } from "./input.js";

// ---------------------------------------------------------------------------
// Check composition
// ---------------------------------------------------------------------------

/**
 * The skeleton's two built-in "value" checks both apply to kind "value":
 * exact-value passes/fails on strict equality, numeric-value is
 * inconclusive for non-numeric expected values. The verdict engine
 * requires every result to pass for VERIFIED, so with both registered a
 * string claim could never verify (pass + inconclusive = UNVERIFIABLE).
 *
 * ClaimCheck therefore registers ONE composite value check that delegates
 * by the expected value's type — numeric claims to numeric-value (which
 * honors tolerance), everything else to exact-value. This is check
 * composition, not new verdict logic: the delegated result is returned
 * untouched, checkId included.
 */
export const valueCheck: Check = {
  id: "value",
  kinds: ["value"],
  run: (claim, evidence) =>
    typeof claim.expected === "number"
      ? numericValueCheck.run(claim, evidence)
      : exactValueCheck.run(claim, evidence),
};

/** The check registry ClaimCheck runs with unless a caller overrides it. */
export function claimCheckRegistry(): CheckRegistry {
  const registry = new CheckRegistry();
  registry.register(valueCheck);
  registry.register(containsTextCheck);
  return registry;
}

// ---------------------------------------------------------------------------
// localFetcher
// ---------------------------------------------------------------------------

/**
 * Build a Fetcher that:
 *   - retrieves http:// and https:// sources via platform fetch,
 *   - reads anything else as a file path relative to baseDir.
 *
 * Failure (network error, missing file) propagates as a thrown Error, which
 * the skeleton collectors catch and convert to inconclusive evidence.
 */
export function localFetcher(baseDir: string): Fetcher {
  return async (source: string): Promise<string> => {
    if (source.startsWith("http://") || source.startsWith("https://")) {
      const res = await fetch(source);
      if (!res.ok) throw new Error(`HTTP ${res.status} fetching ${source}`);
      return res.text();
    }
    const absPath = join(baseDir, source);
    return readFile(absPath, "utf8");
  };
}

// ---------------------------------------------------------------------------
// runClaimCheck
// ---------------------------------------------------------------------------

/** Additional dependencies a caller may inject beyond the skeleton defaults. */
export interface ClaimCheckDeps {
  /** Clock: returns an ISO timestamp. Defaults to real time. */
  now?: () => string;
  /** Source fetcher. Defaults to localFetcher("") — only useful for inline evidence. */
  fetcher?: Fetcher;
  /** Check registry. Defaults to claimCheckRegistry(). */
  registry?: CheckRegistry;
}

/**
 * Run the skeleton pipeline over a parsed ClaimCheckInput.
 * Returns the skeleton RunOutput unchanged.
 */
export async function runClaimCheck(
  parsed: ClaimCheckInput,
  deps: ClaimCheckDeps = {},
): Promise<RunOutput> {
  const { input, collectors } = toPipelineArgs(parsed);

  const pipelineDeps: PipelineDeps = {
    collectors,
    registry: deps.registry ?? claimCheckRegistry(),
  };
  if (deps.now !== undefined) pipelineDeps.now = deps.now;
  if (deps.fetcher !== undefined) pipelineDeps.fetcher = deps.fetcher;

  return runPipeline(input, pipelineDeps);
}

// ---------------------------------------------------------------------------
// summarizeVerdicts
// ---------------------------------------------------------------------------

export interface VerdictSummary {
  verified: number;
  contradicted: number;
  unverifiable: number;
  total: number;
  /** Exit code per Req 3.3: 0 = no CONTRADICTED, 1 = at least one CONTRADICTED. */
  exitCode: 0 | 1;
}

/**
 * Count verdicts and derive the exit code.
 * Exit code 1 when any claim is CONTRADICTED; 0 otherwise.
 */
export function summarizeVerdicts(verdicts: VerdictRecord[]): VerdictSummary {
  let verified = 0;
  let contradicted = 0;
  let unverifiable = 0;

  for (const v of verdicts) {
    if (v.verdict === "VERIFIED") verified++;
    else if (v.verdict === "CONTRADICTED") contradicted++;
    else unverifiable++;
  }

  return {
    verified,
    contradicted,
    unverifiable,
    total: verdicts.length,
    exitCode: contradicted > 0 ? 1 : 0,
  };
}
