/**
 * MintGuard run logic: composite value check, runMintGuard, summarizeVerdicts.
 */

import {
  runPipeline,
  CheckRegistry,
  exactValueCheck,
  numericValueCheck,
  type Check,
  type RunOutput,
  type PipelineDeps,
} from "@bones/skeleton";
import type { VerdictRecord } from "@bones/skeleton";
import { CHECKLIST, mintGuardCollectors, type MintGuardClients } from "./checklist.js";
import {
  createChainClient,
  createSourcifyClient,
  type ChainClient,
  type SourcifyClient,
} from "./chain.js";

// ---------------------------------------------------------------------------
// Check composition (identical to ClaimCheck rationale)
// ---------------------------------------------------------------------------

/**
 * Composite value check: delegates numeric claims to numeric-value,
 * everything else to exact-value. Prevents the string/boolean claims from
 * becoming UNVERIFIABLE due to pass+inconclusive from both skeleton checks.
 */
export const valueCheck: Check = {
  id: "value",
  kinds: ["value"],
  run: (claim, evidence) =>
    typeof claim.expected === "number"
      ? numericValueCheck.run(claim, evidence)
      : exactValueCheck.run(claim, evidence),
};

/** The check registry MintGuard runs with. */
export function mintGuardRegistry(): CheckRegistry {
  const registry = new CheckRegistry();
  registry.register(valueCheck);
  return registry;
}

// ---------------------------------------------------------------------------
// runMintGuard
// ---------------------------------------------------------------------------

export const DEFAULT_RPC_URL = "https://bsc-dataseed.binance.org";
export const DEFAULT_SOURCIFY_BASE = "https://sourcify.dev";

/** Dependencies injectable for testing or override. */
export interface MintGuardDeps {
  chain: ChainClient;
  sourcify: SourcifyClient;
  now?: () => string;
  registry?: CheckRegistry;
  rpcUrl?: string;
}

/**
 * Run the skeleton pipeline over the MintGuard checklist for one address.
 * Returns the skeleton RunOutput unchanged.
 */
export async function runMintGuard(
  address: string,
  deps: MintGuardDeps,
): Promise<RunOutput> {
  const rpcUrl = deps.rpcUrl ?? DEFAULT_RPC_URL;
  const clients: MintGuardClients = {
    chain: deps.chain,
    sourcify: deps.sourcify,
  };

  const collectors = mintGuardCollectors(address, rpcUrl, clients);

  const pipelineDeps: PipelineDeps = {
    collectors,
    registry: deps.registry ?? mintGuardRegistry(),
  };
  if (deps.now !== undefined) pipelineDeps.now = deps.now;

  return runPipeline({ claims: CHECKLIST }, pipelineDeps);
}

// ---------------------------------------------------------------------------
// Production dependency factory
// ---------------------------------------------------------------------------

/** Build production MintGuardDeps from an optional RPC URL override. */
export function buildProductionDeps(rpcUrl?: string): MintGuardDeps {
  const url = rpcUrl ?? DEFAULT_RPC_URL;
  // Use globalThis.fetch (available in Node 18+)
  const fetchFn = globalThis.fetch as Parameters<typeof createChainClient>[1];
  return {
    chain: createChainClient(url, fetchFn),
    sourcify: createSourcifyClient(DEFAULT_SOURCIFY_BASE, fetchFn),
    rpcUrl: url,
  };
}

// ---------------------------------------------------------------------------
// summarizeVerdicts
// ---------------------------------------------------------------------------

export interface VerdictSummary {
  verified: number;
  contradicted: number;
  unverifiable: number;
  total: number;
  /** Exit code: 0 = no CONTRADICTED, 1 = at least one CONTRADICTED. */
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
