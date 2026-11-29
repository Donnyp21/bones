import { describe, expect, it } from "vitest";
import {
  parseClaimCheckInput,
  toPipelineArgs,
  ClaimCheckInputError,
} from "../src/input.js";

// ---------------------------------------------------------------------------
// parseClaimCheckInput — acceptance
// ---------------------------------------------------------------------------

describe("parseClaimCheckInput — acceptance", () => {
  it("parses a minimal valid document", () => {
    const result = parseClaimCheckInput({
      claims: [
        { id: "c1", kind: "value", subject: "thing", expected: 42 },
      ],
    });
    expect(result.claims).toHaveLength(1);
    expect(result.claims[0]!.id).toBe("c1");
    expect(result.claims[0]!.expected).toBe(42);
  });

  it("preserves optional title", () => {
    const result = parseClaimCheckInput({
      title: "My report",
      claims: [],
    });
    expect(result.title).toBe("My report");
  });

  it("accepts all three evidence spec types", () => {
    const result = parseClaimCheckInput({
      claims: [
        {
          id: "c1",
          kind: "value",
          subject: "s",
          expected: "x",
          evidence: [
            { type: "inline", value: "x" },
            { type: "json", source: "data.json", path: "a.b" },
            { type: "text", source: "notes.txt" },
          ],
        },
      ],
    });
    expect(result.claims[0]!.evidence).toHaveLength(3);
  });

  it("accepts boolean and number expected values", () => {
    const result = parseClaimCheckInput({
      claims: [
        { id: "b", kind: "value", subject: "bool", expected: true },
        { id: "n", kind: "value", subject: "num", expected: 3.14 },
      ],
    });
    expect(result.claims[0]!.expected).toBe(true);
    expect(result.claims[1]!.expected).toBe(3.14);
  });

  it("preserves optional tolerance and note", () => {
    const result = parseClaimCheckInput({
      claims: [
        {
          id: "c1",
          kind: "value",
          subject: "s",
          expected: 100,
          tolerance: 5,
          note: "approx",
        },
      ],
    });
    expect(result.claims[0]!.tolerance).toBe(5);
    expect(result.claims[0]!.note).toBe("approx");
  });

  it("claim with no evidence array is valid", () => {
    const result = parseClaimCheckInput({
      claims: [{ id: "u", kind: "value", subject: "unknown", expected: "?" }],
    });
    expect(result.claims[0]!.evidence).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// parseClaimCheckInput — rejection
// ---------------------------------------------------------------------------

describe("parseClaimCheckInput — rejection", () => {
  it("rejects non-object documents", () => {
    expect(() => parseClaimCheckInput("bad")).toThrow(ClaimCheckInputError);
    expect(() => parseClaimCheckInput(null)).toThrow(ClaimCheckInputError);
    expect(() => parseClaimCheckInput([1, 2])).toThrow(ClaimCheckInputError);
  });

  it("rejects missing claims key", () => {
    expect(() => parseClaimCheckInput({})).toThrow(ClaimCheckInputError);
  });

  it("rejects non-array claims", () => {
    expect(() => parseClaimCheckInput({ claims: "nope" })).toThrow(
      ClaimCheckInputError,
    );
  });

  it("rejects claim missing id", () => {
    expect(() =>
      parseClaimCheckInput({
        claims: [{ kind: "value", subject: "s", expected: 1 }],
      }),
    ).toThrow(ClaimCheckInputError);
  });

  it("rejects claim missing kind", () => {
    expect(() =>
      parseClaimCheckInput({
        claims: [{ id: "c1", subject: "s", expected: 1 }],
      }),
    ).toThrow(ClaimCheckInputError);
  });

  it("rejects claim missing subject", () => {
    expect(() =>
      parseClaimCheckInput({
        claims: [{ id: "c1", kind: "value", expected: 1 }],
      }),
    ).toThrow(ClaimCheckInputError);
  });

  it("rejects claim missing expected", () => {
    expect(() =>
      parseClaimCheckInput({
        claims: [{ id: "c1", kind: "value", subject: "s" }],
      }),
    ).toThrow(ClaimCheckInputError);
  });

  it("rejects unknown evidence type", () => {
    expect(() =>
      parseClaimCheckInput({
        claims: [
          {
            id: "c1",
            kind: "value",
            subject: "s",
            expected: 1,
            evidence: [{ type: "unknown-type" }],
          },
        ],
      }),
    ).toThrow(ClaimCheckInputError);
  });

  it("rejects json evidence without path", () => {
    expect(() =>
      parseClaimCheckInput({
        claims: [
          {
            id: "c1",
            kind: "value",
            subject: "s",
            expected: 1,
            evidence: [{ type: "json", source: "file.json" }],
          },
        ],
      }),
    ).toThrow(ClaimCheckInputError);
  });

  it("rejects inline evidence without value", () => {
    expect(() =>
      parseClaimCheckInput({
        claims: [
          {
            id: "c1",
            kind: "value",
            subject: "s",
            expected: 1,
            evidence: [{ type: "inline" }],
          },
        ],
      }),
    ).toThrow(ClaimCheckInputError);
  });

  it("lists all problems in one error", () => {
    let err: ClaimCheckInputError | undefined;
    try {
      parseClaimCheckInput({
        claims: [
          { id: "", kind: "value", subject: "s", expected: 1 }, // empty id
          { id: "c2", kind: "", subject: "s", expected: 1 }, // empty kind
        ],
      });
    } catch (e) {
      if (e instanceof ClaimCheckInputError) err = e;
    }
    expect(err).toBeDefined();
    expect(err!.problems).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// toPipelineArgs — binding
// ---------------------------------------------------------------------------

describe("toPipelineArgs — binding", () => {
  it("strips evidence from claims passed to the skeleton", () => {
    const parsed = parseClaimCheckInput({
      claims: [
        {
          id: "c1",
          kind: "value",
          subject: "s",
          expected: 42,
          evidence: [{ type: "inline", value: 42 }],
        },
      ],
    });
    const { input } = toPipelineArgs(parsed);
    // The claim object must NOT have an 'evidence' key
    expect(
      (input.claims[0] as unknown as Record<string, unknown>)["evidence"],
    ).toBeUndefined();
  });

  it("builds inlineEvidence map from inline specs", () => {
    const parsed = parseClaimCheckInput({
      claims: [
        {
          id: "c1",
          kind: "value",
          subject: "s",
          expected: "hello",
          evidence: [{ type: "inline", value: "hello" }],
        },
      ],
    });
    const { input } = toPipelineArgs(parsed);
    expect(input.inlineEvidence).toEqual({ c1: "hello" });
  });

  it("produces no inlineEvidence key when no inline specs exist", () => {
    const parsed = parseClaimCheckInput({
      claims: [{ id: "c1", kind: "value", subject: "s", expected: 1 }],
    });
    const { input } = toPipelineArgs(parsed);
    expect(input.inlineEvidence).toBeUndefined();
  });

  it("creates one collector per json spec", () => {
    const parsed = parseClaimCheckInput({
      claims: [
        {
          id: "c1",
          kind: "value",
          subject: "s",
          expected: 1,
          evidence: [
            { type: "json", source: "a.json", path: "x" },
            { type: "json", source: "b.json", path: "y" },
          ],
        },
      ],
    });
    const { collectors } = toPipelineArgs(parsed);
    expect(collectors).toHaveLength(2);
  });

  it("creates one collector per text spec", () => {
    const parsed = parseClaimCheckInput({
      claims: [
        {
          id: "c1",
          kind: "text",
          subject: "s",
          expected: "needle",
          evidence: [{ type: "text", source: "notes.txt" }],
        },
      ],
    });
    const { collectors } = toPipelineArgs(parsed);
    expect(collectors).toHaveLength(1);
  });

  it("bound collector returns items only for its own claim id", async () => {
    const parsed = parseClaimCheckInput({
      claims: [
        {
          id: "owner",
          kind: "value",
          subject: "s",
          expected: 7,
          evidence: [{ type: "json", source: "data.json", path: "val" }],
        },
        {
          id: "other",
          kind: "value",
          subject: "s2",
          expected: 99,
        },
      ],
    });
    const { collectors } = toPipelineArgs(parsed);
    const fetcher = async (_src: string) => JSON.stringify({ val: 7 });
    const now = () => "2026-01-01T00:00:00.000Z";

    const collector = collectors[0]!;

    // Should return items for the owning claim
    const ownerClaim = { id: "owner", kind: "value", subject: "s", expected: 7 };
    const ownerItems = await collector.collect(ownerClaim, fetcher, now);
    expect(ownerItems).toHaveLength(1);
    expect(ownerItems[0]!.value).toBe(7);

    // Should return nothing for a different claim
    const otherClaim = { id: "other", kind: "value", subject: "s2", expected: 99 };
    const otherItems = await collector.collect(otherClaim, fetcher, now);
    expect(otherItems).toHaveLength(0);
  });

  it("collector ids are namespaced with claim id and index", () => {
    const parsed = parseClaimCheckInput({
      claims: [
        {
          id: "myid",
          kind: "value",
          subject: "s",
          expected: 1,
          evidence: [
            { type: "json", source: "x.json", path: "a" },
            { type: "text", source: "y.txt" },
          ],
        },
      ],
    });
    const { collectors } = toPipelineArgs(parsed);
    expect(collectors[0]!.id).toBe("cc:myid:0");
    expect(collectors[1]!.id).toBe("cc:myid:1");
  });
});
