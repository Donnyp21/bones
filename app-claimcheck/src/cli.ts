#!/usr/bin/env node
/**
 * ClaimCheck CLI.
 *
 * Usage:
 *   claimcheck <claims.json> [--out <report.md>] [--json <results.json>]
 *
 * Exit codes:
 *   0 — run completed, no CONTRADICTED claim.
 *   1 — run completed, at least one CONTRADICTED claim.
 *   2 — usage error or malformed input.
 */
import { readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseClaimCheckInput, ClaimCheckInputError } from "./input.js";
import { runClaimCheck, localFetcher, summarizeVerdicts } from "./run.js";

// ---------------------------------------------------------------------------
// Argv parsing
// ---------------------------------------------------------------------------

function parseArgv(argv: string[]): {
  claimsPath: string;
  outFile?: string;
  jsonFile?: string;
} {
  const args = argv.slice(2); // strip node + script

  let claimsPath: string | undefined;
  let outFile: string | undefined;
  let jsonFile: string | undefined;

  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--out" && args[i + 1]) {
      outFile = args[++i]!;
    } else if (a === "--json" && args[i + 1]) {
      jsonFile = args[++i]!;
    } else if (!a.startsWith("--")) {
      claimsPath = a;
    } else {
      process.stderr.write(`Unknown option: ${a}\n`);
      process.exit(2);
    }
  }

  if (!claimsPath) {
    process.stderr.write("Usage: claimcheck <claims.json> [--out <file>] [--json <file>]\n");
    process.exit(2);
  }

  return { claimsPath, outFile, jsonFile };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const { claimsPath, outFile, jsonFile } = parseArgv(process.argv);

  const absPath = resolve(claimsPath);
  const baseDir = dirname(absPath);

  // Read and parse input
  let raw: unknown;
  try {
    const text = await readFile(absPath, "utf8");
    raw = JSON.parse(text);
  } catch (err) {
    process.stderr.write(`Failed to read ${absPath}: ${String(err)}\n`);
    process.exit(2);
  }

  let parsed;
  try {
    parsed = parseClaimCheckInput(raw);
  } catch (err) {
    if (err instanceof ClaimCheckInputError) {
      process.stderr.write(`${err.message}\n`);
    } else {
      process.stderr.write(`Unexpected error parsing input: ${String(err)}\n`);
    }
    process.exit(2);
  }

  // Run pipeline
  let output;
  try {
    output = await runClaimCheck(parsed, { fetcher: localFetcher(baseDir) });
  } catch (err) {
    process.stderr.write(`Pipeline error: ${String(err)}\n`);
    process.exit(2);
  }

  const summary = summarizeVerdicts(output.verdicts);

  // Print report to stdout
  process.stdout.write(output.report + "\n");

  // Print summary to stderr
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
