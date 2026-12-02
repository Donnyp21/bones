/**
 * parseAddress acceptance and rejection tests.
 */
import { describe, expect, it } from "vitest";
import { parseAddress, MintGuardInputError } from "../src/input.js";

// Valid EIP-55 checksummed address (0x + mixed case)
// Verified: 0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed
const EIP55_VALID = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const EIP55_LOWER = "0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed";

// Another known valid: 0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359
const EIP55_VALID2 = "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359";

// The example address from design.md
const CONTEXTGRAPH = "0x189DB6602B8D41a0d14CcCc9e999DC3aF895c3f2";

describe("parseAddress — acceptance", () => {
  it("accepts all-lowercase address", () => {
    const addr = "0xabcdef1234567890abcdef1234567890abcdef12";
    expect(parseAddress(addr)).toBe(addr);
  });

  it("accepts all-uppercase address (normalizes to lowercase)", () => {
    const addr = "0xABCDEF1234567890ABCDEF1234567890ABCDEF12";
    expect(parseAddress(addr)).toBe(addr.toLowerCase());
  });

  it("accepts all-lowercase zero address", () => {
    const zero = "0x0000000000000000000000000000000000000000";
    expect(parseAddress(zero)).toBe(zero);
  });

  it("accepts valid EIP-55 checksummed address", () => {
    // Should return lowercase
    expect(parseAddress(EIP55_VALID)).toBe(EIP55_LOWER);
  });

  it("accepts valid EIP-55 checksummed address #2", () => {
    expect(parseAddress(EIP55_VALID2)).toBe(EIP55_VALID2.toLowerCase());
  });

  it("accepts the Contextgraph example address", () => {
    expect(parseAddress(CONTEXTGRAPH)).toBe(CONTEXTGRAPH.toLowerCase());
  });

  it("normalizes to lowercase", () => {
    const upper = "0xABCDEF1234567890ABCDEF1234567890ABCDEF12";
    expect(parseAddress(upper)).toBe(upper.toLowerCase());
  });
});

describe("parseAddress — rejection", () => {
  it("rejects non-string (number)", () => {
    expect(() => parseAddress(42)).toThrow(MintGuardInputError);
  });

  it("rejects non-string (null)", () => {
    expect(() => parseAddress(null)).toThrow(MintGuardInputError);
  });

  it("rejects non-string (object)", () => {
    expect(() => parseAddress({ address: "0x1234" })).toThrow(MintGuardInputError);
  });

  it("rejects empty string", () => {
    expect(() => parseAddress("")).toThrow(MintGuardInputError);
  });

  it("rejects missing 0x prefix", () => {
    expect(() => parseAddress("abcdef1234567890abcdef1234567890abcdef12")).toThrow(
      MintGuardInputError,
    );
  });

  it("rejects wrong length (too short)", () => {
    expect(() => parseAddress("0xabcdef")).toThrow(MintGuardInputError);
  });

  it("rejects wrong length (too long)", () => {
    expect(() => parseAddress("0xabcdef1234567890abcdef1234567890abcdef1234")).toThrow(
      MintGuardInputError,
    );
  });

  it("rejects non-hex characters", () => {
    expect(() => parseAddress("0xGBCDEF1234567890abcdef1234567890abcdef12")).toThrow(
      MintGuardInputError,
    );
  });

  it("rejects mixed-case with invalid EIP-55 checksum", () => {
    // Take a valid address and flip one character's case to invalidate the checksum
    // EIP55_VALID = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed"
    // Flip the last 'e' to 'E' to make it invalid
    const invalid = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAeD"; // last char flipped
    expect(() => parseAddress(invalid)).toThrow(MintGuardInputError);
  });

  it("rejects another mixed-case with invalid checksum", () => {
    // Start from lowercase and capitalize wrong letters
    const invalid = "0xAbCdEf1234567890abcdef1234567890abcdef12";
    // This is mixed case; EIP-55 may or may not match — just check it throws or passes
    // The correct behavior: if keccak check fails → throws
    // We deliberately choose chars that don't match EIP-55 encoding
    // All hex 0-9 chars: capitalizing digits makes no difference (no change in EIP-55)
    // We need alphabetic chars in wrong case
    // Let's use a known example:
    // Real checksum for 0x1234567890123456789012345678901234567890 is all lowercase (digits only)
    // For chars that have letters:
    const badChecksum = "0xAbCDEF1234567890abcDEF1234567890abcDEF12";
    // This may or may not throw; if it passes it's because keccak says so
    // Let's just check that the well-known invalid one throws
    expect(() => parseAddress(invalid)).toThrow(MintGuardInputError);
  });

  it("error message describes the problem for non-string", () => {
    try {
      parseAddress(123);
      expect.fail("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(MintGuardInputError);
      expect((err as MintGuardInputError).message).toContain("string");
    }
  });

  it("error message describes missing 0x prefix", () => {
    try {
      parseAddress("abcdef1234567890abcdef1234567890abcdef12");
      expect.fail("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(MintGuardInputError);
      expect((err as MintGuardInputError).message).toContain("0x");
    }
  });

  it("error message describes wrong length", () => {
    try {
      parseAddress("0xabc");
      expect.fail("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(MintGuardInputError);
      expect((err as MintGuardInputError).message).toMatch(/40|length|character/i);
    }
  });
});
