/**
 * Chain and Sourcify data clients for MintGuard.
 *
 * ChainClient — JSON-RPC over HTTP POST (eth_getCode, eth_call).
 * SourcifyClient — Sourcify v2 REST API (GET /server/v2/contract/56/<address>?fields=abi).
 *
 * All clients accept an injected fetch function for testability.
 * Network and RPC errors become ChainError; HTTP 404 from Sourcify returns
 * a SourcifyContract with status 404 and null matches (not an exception).
 *
 * ABI helpers:
 *   findGetter(abi, names) — first no-arg view/pure function whose name matches
 *   isMintFunction(entry) — name matches the mint pattern, state-changing
 *   privilegedFunctions(abi) — entries from the privileged-name list
 *
 * Return-data decoders (32-byte ABI-encoded):
 *   decodeUint256(hex) — BigInt
 *   decodeBool(hex) — boolean
 *   decodeAddress(hex) — "0x" + 40 lowercase hex
 */

// ---------------------------------------------------------------------------
// Fetch type (injectable)
// ---------------------------------------------------------------------------

/** Minimal fetch interface accepted by the clients. */
export type FetchFn = (
  url: string,
  options?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;

// ---------------------------------------------------------------------------
// ABI types
// ---------------------------------------------------------------------------

export interface AbiEntry {
  type: string;              // "function" | "event" | "constructor" | ...
  name?: string;
  inputs?: AbiParam[];
  outputs?: AbiParam[];
  stateMutability?: string;  // "view" | "pure" | "nonpayable" | "payable"
  /** Legacy pre-ABI-v2 field. */
  constant?: boolean;
}

export interface AbiParam {
  name?: string;
  type: string;
  components?: AbiParam[];
}

// ---------------------------------------------------------------------------
// ChainError
// ---------------------------------------------------------------------------

export type ChainErrorKind = "transport" | "rpc" | "revert" | "http";

/** Error thrown by ChainClient and SourcifyClient on unrecoverable failures. */
export class ChainError extends Error {
  constructor(
    public readonly kind: ChainErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "ChainError";
  }
}

// ---------------------------------------------------------------------------
// ChainClient
// ---------------------------------------------------------------------------

export interface ChainClient {
  /** Call eth_getCode at the given address. Returns "0x" for no code. */
  getCode(address: string): Promise<string>;
  /** Call eth_call with the given 0x-prefixed calldata. Returns the result hex. */
  call(address: string, data: string): Promise<string>;
}

let _rpcId = 1;

/** Build a ChainClient backed by JSON-RPC POST to rpcUrl. */
export function createChainClient(rpcUrl: string, fetchFn: FetchFn): ChainClient {
  async function rpc(method: string, params: unknown[]): Promise<unknown> {
    const id = _rpcId++;
    let res: { ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> };
    try {
      res = await fetchFn(rpcUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", method, params, id }),
      });
    } catch (err) {
      throw new ChainError("transport", `RPC transport failure for ${method}: ${String(err)}`);
    }

    if (!res.ok) {
      throw new ChainError("http", `HTTP ${res.status} from RPC endpoint`);
    }

    let body: unknown;
    try {
      body = await res.json();
    } catch (err) {
      throw new ChainError("transport", `Failed to parse RPC response JSON: ${String(err)}`);
    }

    const r = body as Record<string, unknown>;
    if ("error" in r && r.error !== null && r.error !== undefined) {
      const err = r.error as Record<string, unknown>;
      const msg = typeof err.message === "string" ? err.message : JSON.stringify(err);
      if (
        msg.toLowerCase().includes("execution reverted") ||
        msg.toLowerCase().includes("revert")
      ) {
        throw new ChainError("revert", `eth_call revert: ${msg}`);
      }
      throw new ChainError("rpc", `JSON-RPC error: ${msg}`);
    }

    return (r as Record<string, unknown>).result;
  }

  return {
    async getCode(address: string): Promise<string> {
      const result = await rpc("eth_getCode", [address, "latest"]);
      return typeof result === "string" ? result : "0x";
    },

    async call(address: string, data: string): Promise<string> {
      let result: unknown;
      try {
        result = await rpc("eth_call", [{ to: address, data }, "latest"]);
      } catch (err) {
        if (err instanceof ChainError && err.kind === "revert") throw err;
        // Also catch reverts signalled in the result string
        throw err;
      }
      if (typeof result === "string") {
        if (result.toLowerCase().includes("execution reverted")) {
          throw new ChainError("revert", `eth_call revert: ${result}`);
        }
        return result;
      }
      throw new ChainError("rpc", `Unexpected eth_call result: ${JSON.stringify(result)}`);
    },
  };
}

// ---------------------------------------------------------------------------
// SourcifyClient
// ---------------------------------------------------------------------------

export interface SourcifyContract {
  status: number;          // HTTP status code (200 or 404)
  match: string | null;    // "exact_match" | "partial_match" | null
  creationMatch: string | null;
  runtimeMatch: string | null;
  abi?: AbiEntry[];
}

export interface SourcifyClient {
  /** Fetch Sourcify v2 contract info for BSC (chain 56). */
  getContract(address: string): Promise<SourcifyContract>;
}

/** Build a SourcifyClient backed by the Sourcify v2 API. */
export function createSourcifyClient(baseUrl: string, fetchFn: FetchFn): SourcifyClient {
  return {
    async getContract(address: string): Promise<SourcifyContract> {
      const url = `${baseUrl}/server/v2/contract/56/${address}?fields=abi`;
      let res: { ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> };
      try {
        res = await fetchFn(url);
      } catch (err) {
        throw new ChainError("transport", `Sourcify transport failure: ${String(err)}`);
      }

      if (res.status === 404) {
        return { status: 404, match: null, creationMatch: null, runtimeMatch: null };
      }

      if (!res.ok) {
        throw new ChainError("http", `Sourcify HTTP ${res.status} for ${address}`);
      }

      let body: unknown;
      try {
        body = await res.json();
      } catch (err) {
        throw new ChainError("transport", `Failed to parse Sourcify response: ${String(err)}`);
      }

      const b = body as Record<string, unknown>;
      return {
        status: 200,
        match: typeof b.match === "string" ? b.match : null,
        creationMatch: typeof b.creationMatch === "string" ? b.creationMatch : null,
        runtimeMatch: typeof b.runtimeMatch === "string" ? b.runtimeMatch : null,
        abi: Array.isArray(b.abi) ? (b.abi as AbiEntry[]) : undefined,
      };
    },
  };
}

// ---------------------------------------------------------------------------
// ABI helpers
// ---------------------------------------------------------------------------

/** True if an ABI entry is a no-arg view or pure function. */
function isNoArgViewPure(entry: AbiEntry): boolean {
  if (entry.type !== "function") return false;
  const mut = entry.stateMutability;
  if (mut !== "view" && mut !== "pure") return false;
  return !entry.inputs || entry.inputs.length === 0;
}

/**
 * Find the first no-arg view/pure function whose name exactly matches one
 * of the given candidate names (checked in order).
 */
export function findGetter(abi: AbiEntry[], names: string[]): AbiEntry | undefined {
  for (const name of names) {
    const found = abi.find((e) => e.name === name && isNoArgViewPure(e));
    if (found) return found;
  }
  return undefined;
}

/** Mint function name pattern: lowercased name matches the documented list. */
const MINT_NAMES = new Set(["mint", "claim", "freemint", "publicmint"]);
const MINT_PREFIX = "mint";

/**
 * True if the ABI entry is a state-changing function matching the mint pattern.
 * "State-changing" = not view, not pure.
 */
export function isMintFunction(entry: AbiEntry): boolean {
  if (entry.type !== "function") return false;
  const mut = entry.stateMutability;
  if (mut === "view" || mut === "pure") return false;
  const name = (entry.name ?? "").toLowerCase();
  return MINT_NAMES.has(name) || name.startsWith(MINT_PREFIX);
}

/** List of privileged function names per design.md. */
const PRIVILEGED_NAMES = new Set([
  "pause", "unpause", "setPrice", "setMintPrice", "setBaseURI",
  "setMintOpen", "withdraw", "withdrawAll", "transferOwnership",
  "renounceOwnership", "setPassAddress", "openGenesis",
]);

/**
 * Return all ABI functions whose names appear on the privileged list.
 */
export function privilegedFunctions(abi: AbiEntry[]): AbiEntry[] {
  return abi.filter(
    (e) => e.type === "function" && e.name !== undefined && PRIVILEGED_NAMES.has(e.name),
  );
}

// ---------------------------------------------------------------------------
// Return-data decoders (32-byte ABI word)
// ---------------------------------------------------------------------------

/** Decode a 32-byte ABI-encoded uint256 result (0x + 64 hex) to BigInt. */
export function decodeUint256(hex: string): bigint {
  const clean = hex.startsWith("0x") || hex.startsWith("0X") ? hex.slice(2) : hex;
  if (clean.length !== 64) {
    throw new ChainError("rpc", `Expected 32-byte return data, got ${clean.length / 2} bytes`);
  }
  return BigInt("0x" + clean);
}

/** Decode a 32-byte ABI-encoded bool result to boolean. */
export function decodeBool(hex: string): boolean {
  const val = decodeUint256(hex);
  return val !== 0n;
}

/** Decode a 32-byte ABI-encoded address result to lowercase "0x..." string. */
export function decodeAddress(hex: string): string {
  const clean = hex.startsWith("0x") || hex.startsWith("0X") ? hex.slice(2) : hex;
  if (clean.length !== 64) {
    throw new ChainError("rpc", `Expected 32-byte return data for address, got ${clean.length / 2} bytes`);
  }
  // Address is in the low 20 bytes (40 hex chars)
  return "0x" + clean.slice(24).toLowerCase();
}

// ---------------------------------------------------------------------------
// Getter candidate lists (exported for checklist.ts)
// ---------------------------------------------------------------------------

export const PRICE_CANDIDATES = [
  "mintPrice", "mintCost", "cost", "price", "PRICE", "getPrice",
  "publicMintPrice", "salePrice", "unitPrice",
];

export const SUPPLY_CAP_CANDIDATES = [
  "maxSupply", "MAX_SUPPLY", "maxTokens", "MAX_TOKENS", "maxMintSupply",
];

export const OPEN_CANDIDATES = [
  "publicMintOpen", "mintOpen", "isMintOpen", "mintEnabled",
  "mintingEnabled", "saleActive", "publicSaleActive",
];
