/**
 * Evidence collection (Requirement 2).
 *
 * Collectors normalize raw sources into EvidenceItems. A collector NEVER
 * throws: a source that cannot be read becomes an inconclusive item
 * (value: null + reason), because absence is data — it is not a pass and
 * it is not a fail (see .kiro/steering/evidence-standards.md).
 */
import type { Claim, EvidenceItem } from "./types.js";

/** Injected source reader: given a source locator, return its raw text. */
export type Fetcher = (source: string) => Promise<string>;

/** A collector gathers evidence items for one claim. */
export type Collector = (
  claim: Claim,
  fetcher: Fetcher,
  now: () => string,
) => Promise<EvidenceItem[]>;

/** A collector plus the claim kinds it applies to (empty = all kinds). */
export interface CollectorEntry {
  id: string;
  kinds: string[];
  collect: Collector;
}

/** In-memory store of collected evidence, grouped by claim id. */
export class EvidenceStore {
  private readonly byClaim = new Map<string, EvidenceItem[]>();

  /** Add items collected for a claim. */
  add(claimId: string, items: EvidenceItem[]): void {
    const existing = this.byClaim.get(claimId) ?? [];
    this.byClaim.set(claimId, [...existing, ...items]);
  }

  /** All items collected for a claim (empty array when none). */
  forClaim(claimId: string): EvidenceItem[] {
    return this.byClaim.get(claimId) ?? [];
  }
}

/** Build an inconclusive item: the collector looked, and could not get a value. */
function inconclusive(
  source: string,
  locator: string,
  reason: string,
  now: () => string,
): EvidenceItem {
  return { source, locator, value: null, inconclusive: reason, collectedAt: now() };
}

/**
 * Collector for evidence supplied inline at intake (Req 2.3).
 * `inlineEvidence` maps claim id -> the value asserted as evidence for it.
 */
export function inlineCollector(
  inlineEvidence: Record<string, string | number | boolean> | undefined,
): CollectorEntry {
  return {
    id: "inline",
    kinds: [],
    collect: async (claim, _fetcher, now) => {
      if (!inlineEvidence || !(claim.id in inlineEvidence)) return [];
      return [
        {
          source: "inline",
          locator: `claim:${claim.id}`,
          value: inlineEvidence[claim.id]!,
          collectedAt: now(),
        },
      ];
    },
  };
}

/** Extract a scalar from parsed JSON by a path like `a.b[0].c` or `$.a.b`. */
function extractPath(
  doc: unknown,
  path: string,
): { found: boolean; value?: string | number | boolean } {
  const cleaned = path.startsWith("$") ? path.slice(1) : path;
  const parts = cleaned
    .split(".")
    .flatMap((seg) => {
      const m = seg.match(/^([^[\]]+)((?:\[\d+\])*)$/);
      if (!m) return [seg];
      const out: string[] = m[1] ? [m[1]] : [];
      for (const idx of m[2]!.matchAll(/\[(\d+)\]/g)) out.push(idx[1]!);
      return out;
    })
    .filter((p) => p !== "");
  let cur: unknown = doc;
  for (const part of parts) {
    if (cur === null || typeof cur !== "object") return { found: false };
    cur = (cur as Record<string, unknown>)[part];
    if (cur === undefined) return { found: false };
  }
  if (typeof cur === "string" || typeof cur === "number" || typeof cur === "boolean") {
    return { found: true, value: cur };
  }
  return { found: false };
}

/**
 * Collector that fetches a JSON document and extracts one value by path.
 * Fetch failure, parse failure, a missing path, or a non-scalar value all
 * become inconclusive items (Req 2.2).
 */
export function jsonPathCollector(
  id: string,
  source: string,
  path: string,
  kinds: string[] = [],
): CollectorEntry {
  return {
    id,
    kinds,
    collect: async (_claim, fetcher, now) => {
      let text: string;
      try {
        text = await fetcher(source);
      } catch (err) {
        return [inconclusive(source, path, `fetch failed: ${String(err)}`, now)];
      }
      let doc: unknown;
      try {
        doc = JSON.parse(text);
      } catch {
        return [inconclusive(source, path, "source is not valid JSON", now)];
      }
      const hit = extractPath(doc, path);
      if (!hit.found) {
        return [inconclusive(source, path, `no scalar value at path ${path}`, now)];
      }
      return [{ source, locator: path, value: hit.value!, collectedAt: now() }];
    },
  };
}

/**
 * Collector that fetches a whole text document as one evidence item
 * (used by the contains-text check). Fetch failure becomes inconclusive.
 */
export function textCollector(
  id: string,
  source: string,
  kinds: string[] = ["text"],
): CollectorEntry {
  return {
    id,
    kinds,
    collect: async (_claim, fetcher, now) => {
      try {
        const text = await fetcher(source);
        return [{ source, locator: "whole-document", value: text, collectedAt: now() }];
      } catch (err) {
        return [
          inconclusive(source, "whole-document", `fetch failed: ${String(err)}`, now),
        ];
      }
    },
  };
}
