import { describe, expect, it } from "vitest";
import {
  EvidenceStore,
  inlineCollector,
  jsonPathCollector,
  textCollector,
  type Fetcher,
} from "../src/evidence.js";
import type { Claim } from "../src/types.js";

const claim: Claim = { id: "c1", kind: "value", subject: "s", expected: 1 };
const now = () => "2026-11-29T00:00:00.000Z";

describe("inlineCollector", () => {
  it("registers inline evidence with source 'inline' and a claim locator", async () => {
    const entry = inlineCollector({ c1: 42 });
    const items = await entry.collect(claim, async () => "", now);
    expect(items).toEqual([
      { source: "inline", locator: "claim:c1", value: 42, collectedAt: now() },
    ]);
  });

  it("produces nothing for claims without inline evidence", async () => {
    const entry = inlineCollector({ other: 1 });
    expect(await entry.collect(claim, async () => "", now)).toEqual([]);
  });
});

describe("jsonPathCollector", () => {
  const doc = JSON.stringify({ data: { supply: 60000, nested: [{ v: "x" }] } });
  const fetcher: Fetcher = async (source) => {
    if (source === "doc.json") return doc;
    throw new Error("not found");
  };

  it("extracts a value by path", async () => {
    const entry = jsonPathCollector("j", "doc.json", "data.supply");
    const items = await entry.collect(claim, fetcher, now);
    expect(items[0]!.value).toBe(60000);
    expect(items[0]!.locator).toBe("data.supply");
  });

  it("extracts through array indices", async () => {
    const entry = jsonPathCollector("j", "doc.json", "data.nested[0].v");
    const items = await entry.collect(claim, fetcher, now);
    expect(items[0]!.value).toBe("x");
  });

  it("missing path becomes inconclusive, never a throw", async () => {
    const entry = jsonPathCollector("j", "doc.json", "data.absent");
    const items = await entry.collect(claim, fetcher, now);
    expect(items[0]!.value).toBeNull();
    expect(items[0]!.inconclusive).toContain("no scalar value");
  });

  it("fetch failure becomes inconclusive, never a throw", async () => {
    const entry = jsonPathCollector("j", "missing.json", "data.supply");
    const items = await entry.collect(claim, fetcher, now);
    expect(items[0]!.value).toBeNull();
    expect(items[0]!.inconclusive).toContain("fetch failed");
  });
});

describe("textCollector", () => {
  it("returns the whole document; failure is inconclusive", async () => {
    const ok = textCollector("t", "page");
    const items = await ok.collect(claim, async () => "hello world", now);
    expect(items[0]!.value).toBe("hello world");
    const bad = await ok.collect(
      claim,
      async () => {
        throw new Error("boom");
      },
      now,
    );
    expect(bad[0]!.value).toBeNull();
  });
});

describe("EvidenceStore", () => {
  it("groups items by claim", () => {
    const store = new EvidenceStore();
    store.add("c1", [
      { source: "s", locator: "l", value: 1, collectedAt: now() },
    ]);
    expect(store.forClaim("c1")).toHaveLength(1);
    expect(store.forClaim("nope")).toEqual([]);
  });
});
