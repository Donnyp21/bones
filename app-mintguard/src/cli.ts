#!/usr/bin/env node
/**
 * MintGuard CLI.
 *
 * Usage:
 *   mintguard <address> [--rpc <url>] [--out <report.md>] [--json <results.json>]
 *
 * Exit codes:
 *   0 — run completed, no CONTRADICTED line.
 *   1 — run completed, at least one CONTRADICTED line.
 *   2 — usage error or malformed input (MintGuardInputError).
 */
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseAddress, MintGuardInputError } from "./input.js";
import { runMintGuard, buildProductionDeps, summarizeVerdicts } from "./run.js";

// ---------------------------------------------------------------------------
// Argv parsing
// ---------------------------------------------------------------------------

function parseArgv(argv: string[]): {
  address: string;
  rpcUrl?: string;
  outFile?: string;
  jsonFile?: string;
} {
  const args = argv.slice(2);

  let address: string | undefined;
  let rpcUrl: string | undefined;
  let outFile: string | undefined;
  let jsonFile: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--rpc" && args[i + 1]) {
      rpcUrl = args[++i]!;
    } else if (a === "--out" && args[i + 1]) {
      outFile = args[++i]!;
    } else if (a === "--json" && args[i + 1]) {
      jsonFile = args[++i]!;
    } else if (!a.startsWith("--")) {
      address = a;
    } else {
      process.stderr.write(`Unknown option: ${a}\n`);
      process.exit(2);
    }
  }

  if (!address) {
    process.stderr.write(
      "Usage: mintguard <address> [--rpc <url>] [--out <file>] [--json <file>]\n",
    );
    process.exit(2);
  }

  return { address, rpcUrl, outFile, jsonFile };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const { address: rawAddress, rpcUrl, outFile, jsonFile } = parseArgv(process.argv);

  // Validate address
  let address: string;
  try {
    address = parseAddress(rawAddress);
  } catch (err) {
    if (err instanceof MintGuardInputError) {
      process.stderr.write(`${err.message}\n`);
    } else {
      process.stderr.write(`Unexpected error: ${String(err)}\n`);
    }
    process.exit(2);
  }

  // Build production deps (possibly with --rpc override)
  const deps = buildProductionDeps(rpcUrl);

  // Run pipeline
  let output;
  try {
    output = await runMintGuard(address, deps);
  } catch (err) {
    process.stderr.write(`Pipeline error: ${String(err)}\n`);
    process.exit(2);
  }

  const summary = summarizeVerdicts(output.verdicts);

  // Report to stdout
  process.stdout.write(output.report + "\n");

  // Summary to stderr
  process.stderr.write(
    `Verdicts: ${summary.verified} VERIFIED, ${summary.contradicted} CONTRADICTED, ${summary.unverifiable} UNVERIFIABLE (${summary.total} total) — digest ${output.digest.slice(0, 12)}…\n`,
  );

  // Write --out file if requested
  if (outFile) {
    await writeFile(resolve(outFile), output.report, "utf8");
  }

  // Write --json file if requested
  if (jsonFile) {
    const jsonOut = {
      claims: output.claims,
      verdicts: output.verdicts,
      digest: output.digest,
    };
    await writeFile(resolve(jsonFile), JSON.stringify(jsonOut, null, 2), "utf8");
  }

  process.exit(summary.exitCode);
}

main().catch((err) => {
  process.stderr.write(`Unhandled error: ${String(err)}\n`);
  process.exit(2);
});
