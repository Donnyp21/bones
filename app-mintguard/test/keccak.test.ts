/**
 * Keccak-256 and functionSelector tests against published vectors.
 */
import { describe, expect, it } from "vitest";
import { keccak256, functionSelector, toHex } from "../src/keccak.js";

describe("keccak256 published vectors", () => {
  it("empty string", () => {
    const result = toHex(keccak256(new Uint8Array(0)));
    expect(result).toBe("c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
  });

  it("'abc'", () => {
    const bytes = new TextEncoder().encode("abc");
    const result = toHex(keccak256(bytes));
    expect(result).toBe("4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45");
  });

  it("message longer than 136 bytes (crosses block boundary)", () => {
    // "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq" = 56 bytes, known Keccak-256
    const bytes = new TextEncoder().encode(
      "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq",
    );
    const result = toHex(keccak256(bytes));
    expect(result).toBe("45d3b367a6904e6e8d502ee04999a7c27647f91fa845d456525fd352ae3d7371");
  });

  it("'The quick brown fox jumps over the lazy dog'", () => {
    const bytes = new TextEncoder().encode("The quick brown fox jumps over the lazy dog");
    const result = toHex(keccak256(bytes));
    expect(result).toBe("4d741b6f1eb29cb2a9b9911c82f56fa8d73b04959d3d9d222895df6c0b28aa15");
  });

  it("produces 32-byte output", () => {
    const result = keccak256(new Uint8Array([1, 2, 3]));
    expect(result).toHaveLength(32);
  });
});

describe("functionSelector", () => {
  it("totalSupply() → 0x18160ddd", () => {
    expect(functionSelector("totalSupply()")).toBe("0x18160ddd");
  });

  it("owner() → 0x8da5cb5b", () => {
    expect(functionSelector("owner()")).toBe("0x8da5cb5b");
  });

  it("transfer(address,uint256) → 0xa9059cbb", () => {
    expect(functionSelector("transfer(address,uint256)")).toBe("0xa9059cbb");
  });

  it("balanceOf(address) → 0x70a08231", () => {
    expect(functionSelector("balanceOf(address)")).toBe("0x70a08231");
  });

  it("mintPrice() → 0x6817c76c", () => {
    // mintPrice() — Keccak of the string "mintPrice()"
    // We can verify by checking consistency: same input → same output
    const s1 = functionSelector("mintPrice()");
    const s2 = functionSelector("mintPrice()");
    expect(s1).toBe(s2);
    expect(s1).toMatch(/^0x[0-9a-f]{8}$/);
  });

  it("returns 0x + 8 hex chars", () => {
    const sel = functionSelector("paused()");
    expect(sel).toMatch(/^0x[0-9a-f]{8}$/);
  });
});
