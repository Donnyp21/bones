/**
 * MintGuard address input validation.
 *
 * parseAddress(raw) → normalized lowercase 0x-prefixed Ethereum address.
 * Throws MintGuardInputError on any validation failure.
 *
 * Accepts:
 *   - All-lowercase:   0x + 40 hex chars (a-f 0-9)
 *   - All-uppercase:   0x + 40 hex chars (A-F 0-9)
 *   - EIP-55 mixed:    checksum verified via Keccak-256
 *
 * Rejects:
 *   - Non-string values
 *   - Empty string
 *   - Missing 0x prefix
 *   - Wrong length (not exactly 42 chars total)
 *   - Non-hexadecimal characters
 *   - Mixed-case with an invalid EIP-55 checksum
 */

import { keccak256 } from "./keccak.js";

/** Thrown when an address fails validation. */
export class MintGuardInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MintGuardInputError";
  }
}

/**
 * Validate and normalize a contract address.
 * Returns the address in lowercase (0x + 40 lowercase hex chars).
 */
export function parseAddress(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new MintGuardInputError(
      `Address must be a string, got ${typeof raw}`,
    );
  }

  if (raw.length === 0) {
    throw new MintGuardInputError("Address must not be empty");
  }

  if (!raw.startsWith("0x") && !raw.startsWith("0X")) {
    throw new MintGuardInputError(
      `Address must start with "0x", got "${raw.slice(0, 4)}…"`,
    );
  }

  const hex = raw.slice(2);

  if (hex.length !== 40) {
    throw new MintGuardInputError(
      `Address must be 40 hex characters after 0x, got ${hex.length}`,
    );
  }

  if (!/^[0-9a-fA-F]{40}$/.test(hex)) {
    throw new MintGuardInputError(
      `Address contains non-hexadecimal characters: "${raw}"`,
    );
  }

  // Determine casing: all-lower, all-upper, or mixed
  const lower = hex.toLowerCase();
  const upper = hex.toUpperCase();

  if (hex === lower || hex === upper) {
    // All-lowercase or all-uppercase: accept without checksum verification
    return "0x" + lower;
  }

  // Mixed-case: verify EIP-55 checksum — the input's casing must match
  // the canonical EIP-55 encoding of its lowercase form exactly.
  const expected = eip55Encode(lower);
  if (hex !== expected) {
    throw new MintGuardInputError(
      `Invalid EIP-55 checksum for address "${raw}"; expected "${expected}"`,
    );
  }

  return "0x" + lower;
}

/**
 * Encode a lowercase address hex (40 chars, no 0x) in EIP-55 checksum form.
 * Returns the 40-char mixed-case hex.
 */
function eip55Encode(hex: string): string {
  const bytes = new TextEncoder().encode(hex);
  const hash = keccak256(bytes);
  // For each hex character, uppercase if the corresponding nibble of the hash ≥ 8
  let out = "";
  for (let i = 0; i < 40; i++) {
    const nibble = (hash[Math.floor(i / 2)]! >>> (i % 2 === 0 ? 4 : 0)) & 0x0f;
    const ch = hex[i]!;
    out += nibble >= 8 ? ch.toUpperCase() : ch.toLowerCase();
  }
  return out;
}
