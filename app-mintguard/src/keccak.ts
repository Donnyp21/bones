/**
 * Pure-TypeScript Keccak-256 using BigInt keccak-f[1600].
 *
 * Rate: 136 bytes (1088 bits), capacity: 512 bits, output: 256 bits.
 * Domain separation suffix: 0x01 (Keccak, NOT SHA3 which uses 0x06).
 *
 * Exports:
 *   keccak256(bytes) → Uint8Array(32)
 *   functionSelector(signature) → "0x" + 8 hex chars (first 4 bytes)
 *   toHex(bytes) → lowercase hex string
 */

// ---------------------------------------------------------------------------
// 64-bit arithmetic using BigInt
// ---------------------------------------------------------------------------

const MASK64 = 0xffffffffffffffffn;

function rol64(x: bigint, n: bigint): bigint {
  return ((x << n) | (x >> (64n - n))) & MASK64;
}

// ---------------------------------------------------------------------------
// Keccak-f[1600] round constants
// ---------------------------------------------------------------------------

const RC: bigint[] = [
  0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an, 0x8000000080008000n,
  0x000000000000808bn, 0x0000000080000001n, 0x8000000080008081n, 0x8000000000008009n,
  0x000000000000008an, 0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
  0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n, 0x8000000000008003n,
  0x8000000000008002n, 0x8000000000000080n, 0x000000000000800an, 0x800000008000000an,
  0x8000000080008081n, 0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];

/** Rotation offsets indexed by [x][y] in the keccak spec. */
const RHO_OFFSETS: number[][] = [
  [0, 36, 3, 41, 18],
  [1, 44, 10, 45, 2],
  [62, 6, 43, 15, 61],
  [28, 55, 25, 21, 56],
  [27, 20, 39, 8, 14],
];

// ---------------------------------------------------------------------------
// Keccak-f[1600] permutation
// ---------------------------------------------------------------------------

/** Lane index: state[x + 5*y] */
function idx(x: number, y: number): number {
  return x + 5 * y;
}

/**
 * Apply one full Keccak-f[1600] permutation to the 25-lane state (BigInt[25]).
 */
function keccakF(A: bigint[]): void {
  for (let round = 0; round < 24; round++) {
    // --- θ step ---
    const C: bigint[] = new Array(5) as bigint[];
    for (let x = 0; x < 5; x++) {
      C[x] = A[idx(x, 0)]! ^ A[idx(x, 1)]! ^ A[idx(x, 2)]! ^ A[idx(x, 3)]! ^ A[idx(x, 4)]!;
    }
    const D: bigint[] = new Array(5) as bigint[];
    for (let x = 0; x < 5; x++) {
      D[x] = C[(x + 4) % 5]! ^ rol64(C[(x + 1) % 5]!, 1n);
    }
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        A[idx(x, y)] = A[idx(x, y)]! ^ D[x]!;
      }
    }

    // --- ρ and π steps ---
    const B: bigint[] = new Array(25).fill(0n) as bigint[];
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        B[idx(y, (2 * x + 3 * y) % 5)] = rol64(A[idx(x, y)]!, BigInt(RHO_OFFSETS[x]![y]!));
      }
    }

    // --- χ step ---
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 5; y++) {
        A[idx(x, y)] = B[idx(x, y)]! ^ (~B[idx((x + 1) % 5, y)]! & B[idx((x + 2) % 5, y)]!) & MASK64;
      }
    }

    // --- ι step ---
    A[0] = A[0]! ^ RC[round]!;
  }
}

// ---------------------------------------------------------------------------
// Sponge construction
// ---------------------------------------------------------------------------

const RATE_BYTES = 136; // Keccak-256: rate = 1088 bits = 136 bytes

/**
 * Compute Keccak-256 of an arbitrary byte array.
 * Uses Keccak padding (0x01 suffix), NOT SHA-3 (0x06 suffix).
 */
export function keccak256(input: Uint8Array): Uint8Array {
  // --- Padding ---
  // Append 0x01, zero-pad to rate boundary, set high bit of last byte
  const len = input.length;
  const padLen = RATE_BYTES - (len % RATE_BYTES);
  const padded = new Uint8Array(len + padLen);
  padded.set(input);
  padded[len] = 0x01;
  padded[padded.length - 1]! |= 0x80;

  // --- State (25 × 64-bit lanes) ---
  const A: bigint[] = new Array(25).fill(0n) as bigint[];

  // --- Absorb ---
  for (let offset = 0; offset < padded.length; offset += RATE_BYTES) {
    // XOR block into first (RATE_BYTES/8) = 17 lanes
    for (let i = 0; i < RATE_BYTES / 8; i++) {
      // Read 8 bytes little-endian into one 64-bit lane
      let lane = 0n;
      for (let b = 0; b < 8; b++) {
        lane |= BigInt(padded[offset + i * 8 + b]!) << BigInt(8 * b);
      }
      A[i] = A[i]! ^ lane;
    }
    keccakF(A);
  }

  // --- Squeeze: first 32 bytes (4 lanes × 8 bytes each, little-endian) ---
  const out = new Uint8Array(32);
  for (let i = 0; i < 4; i++) {
    const lane = A[i]!;
    for (let b = 0; b < 8; b++) {
      out[i * 8 + b] = Number((lane >> BigInt(8 * b)) & 0xffn);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// functionSelector
// ---------------------------------------------------------------------------

/**
 * Compute the ABI function selector for a signature string.
 * Returns "0x" + the first 4 bytes of keccak256(UTF-8 signature) as hex.
 *
 * Example: functionSelector("totalSupply()") === "0x18160ddd"
 */
export function functionSelector(signature: string): string {
  const bytes = new TextEncoder().encode(signature);
  const hash = keccak256(bytes);
  return "0x" + Array.from(hash.slice(0, 4))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// ---------------------------------------------------------------------------
// Hex helper (exported for use in input.ts and tests)
// ---------------------------------------------------------------------------

/** Convert a Uint8Array to a lowercase hex string. */
export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
