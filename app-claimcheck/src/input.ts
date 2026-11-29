/**
 * ClaimCheck input format: parsing, validation, and binding to skeleton args.
 *
 * parseClaimCheckInput validates the raw JSON document and returns a typed
 * ClaimCheckInput. toPipelineArgs strips evidence arrays and builds the
 * RunInput + CollectorEntry list the skeleton expects.
 */
import {
  jsonPathCollector,
  textCollector,
  type CollectorEntry,
  type Fetcher,
} from "@bones/skeleton";
import type { Claim, RunInput } from "@bones/skeleton";

// ---------------------------------------------------------------------------
// Evidence spec types
// ---------------------------------------------------------------------------

export interface InlineEvidenceSpec {
  type: "inline";
  value: string | number | boolean;
}

export interface JsonEvidenceSpec {
  type: "json";
  source: string;
  path: string;
}

export interface TextEvidenceSpec {
  type: "text";
  source: string;
}

export type EvidenceSpec = InlineEvidenceSpec | JsonEvidenceSpec | TextEvidenceSpec;

// ---------------------------------------------------------------------------
// Input types
// ---------------------------------------------------------------------------

/** A claim with its evidence specs attached (before stripping for the skeleton). */
export interface ClaimCheckEntry {
  id: string;
  kind: string;
  subject: string;
  expected: string | number | boolean;
  tolerance?: number;
  note?: string;
  evidence?: EvidenceSpec[];
}

/** The parsed, validated ClaimCheck document. */
export interface ClaimCheckInput {
  title?: string;
  claims: ClaimCheckEntry[];
}

// ---------------------------------------------------------------------------
// Validation error
// ---------------------------------------------------------------------------

/** Thrown when a document fails structural validation; lists all problems. */
export class ClaimCheckInputError extends Error {
  constructor(public readonly problems: string[]) {
    super(`ClaimCheck input malformed:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
    this.name = "ClaimCheckInputError";
  }
}

// ---------------------------------------------------------------------------
// parseClaimCheckInput
// ---------------------------------------------------------------------------

/**
 * Validate a raw (unknown) value as a ClaimCheck document.
 * Collects all structural problems and throws ClaimCheckInputError if any are found.
 */
export function parseClaimCheckInput(raw: unknown): ClaimCheckInput {
  const problems: string[] = [];

  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ClaimCheckInputError(["document must be a JSON object"]);
  }

  const doc = raw as Record<string, unknown>;

  if (!("claims" in doc)) {
    throw new ClaimCheckInputError(['document must have a "claims" array']);
  }

  if (!Array.isArray(doc.claims)) {
    throw new ClaimCheckInputError(['"claims" must be an array']);
  }

  const entries: ClaimCheckEntry[] = [];

  for (let i = 0; i < doc.claims.length; i++) {
    const raw = doc.claims[i];
    const prefix = `claims[${i}]`;

    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
      problems.push(`${prefix}: must be an object`);
      continue;
    }

    const c = raw as Record<string, unknown>;

    if (typeof c.id !== "string" || c.id.trim() === "") {
      problems.push(`${prefix}: "id" must be a non-empty string`);
    }
    if (typeof c.kind !== "string" || c.kind.trim() === "") {
      problems.push(`${prefix}: "kind" must be a non-empty string`);
    }
    if (typeof c.subject !== "string" || c.subject.trim() === "") {
      problems.push(`${prefix}: "subject" must be a non-empty string`);
    }
    if (
      typeof c.expected !== "string" &&
      typeof c.expected !== "number" &&
      typeof c.expected !== "boolean"
    ) {
      problems.push(`${prefix}: "expected" must be a string, number, or boolean`);
    }
    if (c.tolerance !== undefined && typeof c.tolerance !== "number") {
      problems.push(`${prefix}: "tolerance" must be a number when present`);
    }
    if (c.note !== undefined && typeof c.note !== "string") {
      problems.push(`${prefix}: "note" must be a string when present`);
    }

    // Validate evidence array if present
    const evidenceSpecs: EvidenceSpec[] = [];
    if (c.evidence !== undefined) {
      if (!Array.isArray(c.evidence)) {
        problems.push(`${prefix}: "evidence" must be an array when present`);
      } else {
        for (let j = 0; j < c.evidence.length; j++) {
          const ev = c.evidence[j];
          const ep = `${prefix}.evidence[${j}]`;

          if (ev === null || typeof ev !== "object" || Array.isArray(ev)) {
            problems.push(`${ep}: must be an object`);
            continue;
          }

          const e = ev as Record<string, unknown>;

          if (e.type === "inline") {
            if (
              typeof e.value !== "string" &&
              typeof e.value !== "number" &&
              typeof e.value !== "boolean"
            ) {
              problems.push(
                `${ep}: inline evidence must have a "value" (string, number, or boolean)`,
              );
            } else {
              evidenceSpecs.push({ type: "inline", value: e.value });
            }
          } else if (e.type === "json") {
            if (typeof e.source !== "string" || e.source.trim() === "") {
              problems.push(`${ep}: json evidence must have a non-empty "source"`);
            }
            if (typeof e.path !== "string" || e.path.trim() === "") {
              problems.push(`${ep}: json evidence must have a non-empty "path"`);
            }
            if (
              typeof e.source === "string" &&
              e.source.trim() !== "" &&
              typeof e.path === "string" &&
              e.path.trim() !== ""
            ) {
              evidenceSpecs.push({ type: "json", source: e.source, path: e.path });
            }
          } else if (e.type === "text") {
            if (typeof e.source !== "string" || e.source.trim() === "") {
              problems.push(`${ep}: text evidence must have a non-empty "source"`);
            } else {
              evidenceSpecs.push({ type: "text", source: e.source });
            }
          } else {
            problems.push(
              `${ep}: unknown evidence type ${JSON.stringify(e.type)}; must be "inline", "json", or "text"`,
            );
          }
        }
      }
    }

    // Only push entry if the core fields were valid
    if (
      typeof c.id === "string" &&
      c.id.trim() !== "" &&
      typeof c.kind === "string" &&
      c.kind.trim() !== "" &&
      typeof c.subject === "string" &&
      c.subject.trim() !== "" &&
      (typeof c.expected === "string" ||
        typeof c.expected === "number" ||
        typeof c.expected === "boolean")
    ) {
      const entry: ClaimCheckEntry = {
        id: c.id,
        kind: c.kind,
        subject: c.subject,
        expected: c.expected,
      };
      if (typeof c.tolerance === "number") entry.tolerance = c.tolerance;
      if (typeof c.note === "string") entry.note = c.note;
      if (evidenceSpecs.length > 0) entry.evidence = evidenceSpecs;
      entries.push(entry);
    }
  }

  if (problems.length > 0) {
    throw new ClaimCheckInputError(problems);
  }

  const result: ClaimCheckInput = { claims: entries };
  if (typeof doc.title === "string") result.title = doc.title;
  return result;
}

// ---------------------------------------------------------------------------
// toPipelineArgs
// ---------------------------------------------------------------------------

/** Wrap a collector so it only fires for one specific claim id. */
function onlyFor(entry: CollectorEntry, claimId: string): CollectorEntry {
  return {
    ...entry,
    collect: async (claim: Claim, fetcher: Fetcher, now: () => string) =>
      claim.id === claimId ? entry.collect(claim, fetcher, now) : [],
  };
}

export interface PipelineArgs {
  input: RunInput;
  collectors: CollectorEntry[];
}

/**
 * Convert a parsed ClaimCheckInput into the RunInput + CollectorEntry list
 * the skeleton pipeline expects.
 *
 * - Evidence arrays are stripped from claims (Claim has no such field).
 * - Inline evidence is gathered into RunInput.inlineEvidence.
 * - JSON and text sources become bound collectors (onlyFor their claim).
 */
export function toPipelineArgs(parsed: ClaimCheckInput): PipelineArgs {
  const claims: Claim[] = [];
  const inlineEvidence: Record<string, string | number | boolean> = {};
  const collectors: CollectorEntry[] = [];

  for (const entry of parsed.claims) {
    // Strip evidence from the skeleton claim
    const claim: Claim = {
      id: entry.id,
      kind: entry.kind,
      subject: entry.subject,
      expected: entry.expected,
    };
    if (entry.tolerance !== undefined) claim.tolerance = entry.tolerance;
    if (entry.note !== undefined) claim.note = entry.note;
    claims.push(claim);

    if (!entry.evidence) continue;

    let collectorIndex = 0;
    for (const spec of entry.evidence) {
      if (spec.type === "inline") {
        // Last inline spec for a claim wins (or we could accumulate — but only
        // the pipeline's inlineCollector picks up one value per claim id anyway).
        inlineEvidence[entry.id] = spec.value;
      } else if (spec.type === "json") {
        const collectorId = `cc:${entry.id}:${collectorIndex}`;
        collectors.push(
          onlyFor(jsonPathCollector(collectorId, spec.source, spec.path), entry.id),
        );
        collectorIndex++;
      } else if (spec.type === "text") {
        const collectorId = `cc:${entry.id}:${collectorIndex}`;
        collectors.push(
          onlyFor(textCollector(collectorId, spec.source), entry.id),
        );
        collectorIndex++;
      }
    }
  }

  const input: RunInput = { claims };
  if (Object.keys(inlineEvidence).length > 0) {
    input.inlineEvidence = inlineEvidence;
  }

  return { input, collectors };
}
