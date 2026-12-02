/**
 * Checklist collector tests.
 *
 * Tests every line's VERIFIED / CONTRADICTED / UNVERIFIABLE paths against
 * mocked ChainClient and SourcifyClient. Never calls the real network.
 */
import { describe, expect, it } from "vitest";
import { runPipeline } from "@bones/skeleton";
import type { EvidenceItem } from "@bones/skeleton";
import { CHECKLIST, mintGuardCollectors } from "../src/checklist.js";
import { ChainError, type ChainClient, type SourcifyClient, type SourcifyContract, type AbiEntry } from "../src/chain.js";
import { mintGuardRegistry } from "../src/run.js";

const ADDR = "0xabcdef1234567890abcdef1234567890abcdef12";
const RPC_URL = "https://bsc-dataseed.binance.org";
const FIXED_NOW = () => "2026-12-02T00:00:00.000Z";

// ---------------------------------------------------------------------------
// ABI fixtures
// ---------------------------------------------------------------------------

/** Minimal ABI with mint function + price + supply getters */
const STANDARD_ABI: AbiEntry[] = [
  { type: "function", name: "mint", inputs: [], stateMutability: "nonpayable" },
  { type: "function", name: "mintPrice", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "totalSupply", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "maxSupply", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "mintOpen", inputs: [], outputs: [{ name: "", type: "bool" }], stateMutability: "view" },
  { type: "function", name: "owner", inputs: [], outputs: [{ name: "", type: "address" }], stateMutability: "view" },
  { type: "function", name: "withdraw", inputs: [], stateMutability: "nonpayable" },
  { type: "function", name: "transferOwnership", inputs: [{ name: "", type: "address" }], stateMutability: "nonpayable" },
  { type: "function", name: "renounceOwnership", inputs: [], stateMutability: "nonpayable" },
];

/** Contextgraph-shaped ABI: priceFor takes an arg, no totalSupply/maxSupply, mintOpen() */
const CONTEXTGRAPH_ABI: AbiEntry[] = [
  { type: "function", name: "mintFree", inputs: [], stateMutability: "nonpayable" },
  { type: "function", name: "mintFreePass", inputs: [{ name: "", type: "address" }], stateMutability: "nonpayable" },
  { type: "function", name: "mintPaid", inputs: [{ name: "", type: "uint256" }], stateMutability: "payable" },
  // priceFor takes an argument — not a no-arg getter
  { type: "function", name: "priceFor", inputs: [{ name: "", type: "uint256" }], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  // Tier constants (not generic price getters matching candidate list)
  { type: "function", name: "TIER1_PRICE", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "TIER2_PRICE", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  // Per-graph supply, not totalSupply/maxSupply
  { type: "function", name: "nodesInGraph", inputs: [{ name: "", type: "uint256" }], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "MAX_PER_GRAPH", inputs: [{ name: "", type: "uint256" }], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  // Open getter
  { type: "function", name: "mintOpen", inputs: [], outputs: [{ name: "", type: "bool" }], stateMutability: "view" },
  { type: "function", name: "owner", inputs: [], outputs: [{ name: "", type: "address" }], stateMutability: "view" },
  // Privileged
  { type: "function", name: "openGenesis", inputs: [], stateMutability: "nonpayable" },
  { type: "function", name: "setBaseURI", inputs: [{ name: "", type: "string" }], stateMutability: "nonpayable" },
  { type: "function", name: "setMintOpen", inputs: [{ name: "", type: "bool" }], stateMutability: "nonpayable" },
  { type: "function", name: "setPassAddress", inputs: [{ name: "", type: "address" }], stateMutability: "nonpayable" },
  { type: "function", name: "withdraw", inputs: [], stateMutability: "nonpayable" },
  { type: "function", name: "transferOwnership", inputs: [{ name: "", type: "address" }], stateMutability: "nonpayable" },
  { type: "function", name: "renounceOwnership", inputs: [], stateMutability: "nonpayable" },
];

/** ABI with paused() but no open getter */
const PAUSED_ABI: AbiEntry[] = [
  { type: "function", name: "mint", inputs: [], stateMutability: "nonpayable" },
  { type: "function", name: "paused", inputs: [], outputs: [{ name: "", type: "bool" }], stateMutability: "view" },
  { type: "function", name: "owner", inputs: [], outputs: [{ name: "", type: "address" }], stateMutability: "view" },
];

// ---------------------------------------------------------------------------
// ABI with no mint functions
// ---------------------------------------------------------------------------

const NO_MINT_ABI: AbiEntry[] = [
  { type: "function", name: "totalSupply", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "owner", inputs: [], outputs: [{ name: "", type: "address" }], stateMutability: "view" },
];

// ---------------------------------------------------------------------------
// 32-byte ABI-encoded return values
// ---------------------------------------------------------------------------

/** Encode a uint256 to 32-byte hex */
function encodeUint256(n: bigint): string {
  return "0x" + n.toString(16).padStart(64, "0");
}

/** Encode a bool to 32-byte hex */
function encodeBool(b: boolean): string {
  return encodeUint256(b ? 1n : 0n);
}

/** Encode an address to 32-byte hex */
function encodeAddress(addr: string): string {
  const hex = addr.startsWith("0x") ? addr.slice(2) : addr;
  return "0x" + "00".repeat(12) + hex.toLowerCase();
}

const ZERO_ADDR = "0x0000000000000000000000000000000000000000";
const LIVE_OWNER = "0x34cfe8057706ab502eaa902c4d831e82838779ab";

// ---------------------------------------------------------------------------
// Mock factories
// ---------------------------------------------------------------------------

function mockChain(overrides: Partial<{
  getCode: (addr: string) => Promise<string>;
  call: (addr: string, data: string) => Promise<string>;
}>): ChainClient {
  return {
    getCode: overrides.getCode ?? (async () => "0x60806040"),
    call: overrides.call ?? (async () => encodeUint256(0n)),
  };
}

function mockSourcify(contract: SourcifyContract): SourcifyClient {
  return {
    getContract: async () => contract,
  };
}

function sourcifyOk(abi?: AbiEntry[]): SourcifyContract {
  return {
    status: 200,
    match: "exact_match",
    creationMatch: "exact_match",
    runtimeMatch: "exact_match",
    abi,
  };
}

function sourcify404(): SourcifyContract {
  return { status: 404, match: null, creationMatch: null, runtimeMatch: null };
}

// ---------------------------------------------------------------------------
// Run pipeline helper
// ---------------------------------------------------------------------------

async function runChecklist(
  chain: ChainClient,
  sourcify: SourcifyClient,
): Promise<Map<string, string>> {
  const collectors = mintGuardCollectors(ADDR, RPC_URL, { chain, sourcify });
  const output = await runPipeline(
    { claims: CHECKLIST },
    { collectors, registry: mintGuardRegistry(), now: FIXED_NOW },
  );
  return new Map(output.verdicts.map((v) => [v.claimId, v.verdict]));
}

// ---------------------------------------------------------------------------
// 1. contract-exists
// ---------------------------------------------------------------------------

describe("contract-exists", () => {
  it("VERIFIED when eth_getCode returns non-empty bytecode", async () => {
    const chain = mockChain({ getCode: async () => "0x60806040" });
    const sourcify = mockSourcify(sourcifyOk(STANDARD_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("contract-exists")).toBe("VERIFIED");
  });

  it("CONTRADICTED when eth_getCode returns 0x (no code)", async () => {
    const chain = mockChain({ getCode: async () => "0x" });
    const sourcify = mockSourcify(sourcify404());
    const v = await runChecklist(chain, sourcify);
    expect(v.get("contract-exists")).toBe("CONTRADICTED");
  });

  it("UNVERIFIABLE when getCode throws (transport failure)", async () => {
    const chain = mockChain({
      getCode: async () => { throw new ChainError("transport", "network down"); },
    });
    const sourcify = mockSourcify(sourcify404());
    const v = await runChecklist(chain, sourcify);
    expect(v.get("contract-exists")).toBe("UNVERIFIABLE");
  });
});

// ---------------------------------------------------------------------------
// 2. source-verified
// ---------------------------------------------------------------------------

describe("source-verified", () => {
  it("VERIFIED when Sourcify returns non-null match", async () => {
    const chain = mockChain({});
    const sourcify = mockSourcify(sourcifyOk(STANDARD_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("source-verified")).toBe("VERIFIED");
  });

  it("CONTRADICTED when Sourcify returns HTTP 404", async () => {
    const chain = mockChain({});
    const sourcify = mockSourcify(sourcify404());
    const v = await runChecklist(chain, sourcify);
    expect(v.get("source-verified")).toBe("CONTRADICTED");
  });

  it("UNVERIFIABLE when Sourcify throws (transport failure)", async () => {
    const chain = mockChain({});
    const sourcify: SourcifyClient = {
      getContract: async () => { throw new ChainError("transport", "network down"); },
    };
    const v = await runChecklist(chain, sourcify);
    expect(v.get("source-verified")).toBe("UNVERIFIABLE");
  });
});

// ---------------------------------------------------------------------------
// 3. mint-function-present
// ---------------------------------------------------------------------------

describe("mint-function-present", () => {
  it("VERIFIED when ABI has mint function", async () => {
    const chain = mockChain({});
    const sourcify = mockSourcify(sourcifyOk(STANDARD_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("mint-function-present")).toBe("VERIFIED");
  });

  it("VERIFIED when ABI has mintFree (starts with 'mint')", async () => {
    const chain = mockChain({});
    const sourcify = mockSourcify(sourcifyOk(CONTEXTGRAPH_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("mint-function-present")).toBe("VERIFIED");
  });

  it("CONTRADICTED when ABI has no mint function", async () => {
    const chain = mockChain({});
    const sourcify = mockSourcify(sourcifyOk(NO_MINT_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("mint-function-present")).toBe("CONTRADICTED");
  });

  it("UNVERIFIABLE when source not verified (no ABI)", async () => {
    const chain = mockChain({});
    const sourcify = mockSourcify(sourcify404());
    const v = await runChecklist(chain, sourcify);
    expect(v.get("mint-function-present")).toBe("UNVERIFIABLE");
  });
});

// ---------------------------------------------------------------------------
// 4. mint-price-zero
// ---------------------------------------------------------------------------

describe("mint-price-zero", () => {
  it("VERIFIED when price getter returns 0", async () => {
    const chain = mockChain({ call: async (_, data) => {
      // mintPrice() selector
      if (data.startsWith("0x6817c76c")) return encodeUint256(0n);
      return encodeUint256(0n);
    }});
    const sourcify = mockSourcify(sourcifyOk(STANDARD_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("mint-price-zero")).toBe("VERIFIED");
  });

  it("CONTRADICTED when price getter returns non-zero", async () => {
    const chain = mockChain({ call: async () => encodeUint256(1000000000000000000n) });
    const sourcify = mockSourcify(sourcifyOk(STANDARD_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("mint-price-zero")).toBe("CONTRADICTED");
  });

  it("UNVERIFIABLE when no price getter in ABI (Contextgraph-shaped)", async () => {
    const chain = mockChain({});
    const sourcify = mockSourcify(sourcifyOk(CONTEXTGRAPH_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("mint-price-zero")).toBe("UNVERIFIABLE");
  });

  it("UNVERIFIABLE when price getter call reverts", async () => {
    const chain = mockChain({ call: async (_, data) => {
      if (data.startsWith("0x6817c76c")) throw new ChainError("revert", "execution reverted");
      return encodeAddress(LIVE_OWNER);
    }});
    const sourcify = mockSourcify(sourcifyOk(STANDARD_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("mint-price-zero")).toBe("UNVERIFIABLE");
  });

  it("UNVERIFIABLE when source not verified (no ABI)", async () => {
    const chain = mockChain({});
    const sourcify = mockSourcify(sourcify404());
    const v = await runChecklist(chain, sourcify);
    expect(v.get("mint-price-zero")).toBe("UNVERIFIABLE");
  });
});

// ---------------------------------------------------------------------------
// 5. supply-not-exhausted
// ---------------------------------------------------------------------------

describe("supply-not-exhausted", () => {
  it("VERIFIED when totalSupply < maxSupply", async () => {
    const chain = mockChain({ call: async (_, data) => {
      if (data.startsWith("0x18160ddd")) return encodeUint256(500n);  // totalSupply
      if (data.startsWith("0xd5abeb01")) return encodeUint256(1000n); // maxSupply
      if (data.startsWith("0x8da5cb5b")) return encodeAddress(LIVE_OWNER); // owner
      if (data.startsWith("0x24bbd049")) return encodeBool(true); // mintOpen
      return encodeUint256(0n);
    }});
    const sourcify = mockSourcify(sourcifyOk(STANDARD_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("supply-not-exhausted")).toBe("VERIFIED");
  });

  it("CONTRADICTED when totalSupply >= maxSupply (sold out)", async () => {
    const chain = mockChain({ call: async (_, data) => {
      if (data.startsWith("0x18160ddd")) return encodeUint256(1000n); // totalSupply
      if (data.startsWith("0xd5abeb01")) return encodeUint256(1000n); // maxSupply
      if (data.startsWith("0x8da5cb5b")) return encodeAddress(LIVE_OWNER);
      if (data.startsWith("0x24bbd049")) return encodeBool(true);
      return encodeUint256(0n);
    }});
    const sourcify = mockSourcify(sourcifyOk(STANDARD_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("supply-not-exhausted")).toBe("CONTRADICTED");
  });

  it("UNVERIFIABLE when no totalSupply getter (Contextgraph-shaped)", async () => {
    const chain = mockChain({});
    const sourcify = mockSourcify(sourcifyOk(CONTEXTGRAPH_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("supply-not-exhausted")).toBe("UNVERIFIABLE");
  });

  it("UNVERIFIABLE when source not verified", async () => {
    const chain = mockChain({});
    const sourcify = mockSourcify(sourcify404());
    const v = await runChecklist(chain, sourcify);
    expect(v.get("supply-not-exhausted")).toBe("UNVERIFIABLE");
  });
});

// ---------------------------------------------------------------------------
// 6. mint-open
// ---------------------------------------------------------------------------

describe("mint-open", () => {
  it("VERIFIED when mintOpen() returns true", async () => {
    const chain = mockChain({ call: async (_, data) => {
      if (data.startsWith("0x24bbd049")) return encodeBool(true); // mintOpen
      if (data.startsWith("0x18160ddd")) return encodeUint256(500n);
      if (data.startsWith("0xd5abeb01")) return encodeUint256(1000n);
      if (data.startsWith("0x8da5cb5b")) return encodeAddress(LIVE_OWNER);
      return encodeUint256(0n);
    }});
    const sourcify = mockSourcify(sourcifyOk(STANDARD_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("mint-open")).toBe("VERIFIED");
  });

  it("CONTRADICTED when mintOpen() returns false", async () => {
    const chain = mockChain({ call: async (_, data) => {
      if (data.startsWith("0x24bbd049")) return encodeBool(false); // mintOpen = false
      if (data.startsWith("0x18160ddd")) return encodeUint256(500n);
      if (data.startsWith("0xd5abeb01")) return encodeUint256(1000n);
      if (data.startsWith("0x8da5cb5b")) return encodeAddress(LIVE_OWNER);
      return encodeUint256(0n);
    }});
    const sourcify = mockSourcify(sourcifyOk(STANDARD_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("mint-open")).toBe("CONTRADICTED");
  });

  it("VERIFIED when paused() returns false (inverted = open)", async () => {
    const paused = false;
    const chain = mockChain({ call: async (_, data) => {
      // paused() selector: 0x5c975abb
      if (data.startsWith("0x5c975abb")) return encodeBool(paused);
      if (data.startsWith("0x8da5cb5b")) return encodeAddress(LIVE_OWNER);
      return encodeUint256(0n);
    }});
    const sourcify = mockSourcify(sourcifyOk(PAUSED_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("mint-open")).toBe("VERIFIED");
  });

  it("CONTRADICTED when paused() returns true (inverted = closed)", async () => {
    const chain = mockChain({ call: async (_, data) => {
      if (data.startsWith("0x5c975abb")) return encodeBool(true); // paused = true
      if (data.startsWith("0x8da5cb5b")) return encodeAddress(LIVE_OWNER);
      return encodeUint256(0n);
    }});
    const sourcify = mockSourcify(sourcifyOk(PAUSED_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("mint-open")).toBe("CONTRADICTED");
  });

  it("UNVERIFIABLE when no open/paused getter in ABI", async () => {
    const chain = mockChain({});
    const sourcify = mockSourcify(sourcifyOk(NO_MINT_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("mint-open")).toBe("UNVERIFIABLE");
  });

  it("UNVERIFIABLE when open getter call reverts", async () => {
    const chain = mockChain({ call: async (_, data) => {
      if (data.startsWith("0x24bbd049")) throw new ChainError("revert", "execution reverted");
      return encodeAddress(LIVE_OWNER);
    }});
    const sourcify = mockSourcify(sourcifyOk(STANDARD_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("mint-open")).toBe("UNVERIFIABLE");
  });
});

// ---------------------------------------------------------------------------
// 7. owner-known
// ---------------------------------------------------------------------------

describe("owner-known", () => {
  it("VERIFIED when owner() call succeeds", async () => {
    const chain = mockChain({ call: async () => encodeAddress(LIVE_OWNER) });
    const sourcify = mockSourcify(sourcifyOk(STANDARD_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("owner-known")).toBe("VERIFIED");
  });

  it("UNVERIFIABLE when owner() reverts", async () => {
    const chain = mockChain({
      call: async () => { throw new ChainError("revert", "no owner"); },
    });
    const sourcify = mockSourcify(sourcifyOk(STANDARD_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("owner-known")).toBe("UNVERIFIABLE");
  });

  it("evidence locator includes privileged function names", async () => {
    const chain = mockChain({ call: async () => encodeAddress(LIVE_OWNER) });
    const sourcify = mockSourcify(sourcifyOk(STANDARD_ABI));
    const collectors = mintGuardCollectors(ADDR, RPC_URL, { chain, sourcify });
    const output = await runPipeline(
      { claims: CHECKLIST },
      { collectors, registry: mintGuardRegistry(), now: FIXED_NOW },
    );
    const ownerVerdict = output.verdicts.find((v) => v.claimId === "owner-known")!;
    expect(ownerVerdict.pointers.length).toBeGreaterThan(0);
    // Locator should mention privileged functions
    const ptr = ownerVerdict.pointers[0]!;
    expect(ptr.locator).toContain("withdraw");
  });
});

// ---------------------------------------------------------------------------
// 8. ownership-renounced
// ---------------------------------------------------------------------------

describe("ownership-renounced", () => {
  it("VERIFIED when owner is the zero address", async () => {
    const chain = mockChain({ call: async () => encodeAddress(ZERO_ADDR) });
    const sourcify = mockSourcify(sourcifyOk(STANDARD_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("ownership-renounced")).toBe("VERIFIED");
  });

  it("CONTRADICTED when owner is a live (non-zero) address", async () => {
    const chain = mockChain({ call: async () => encodeAddress(LIVE_OWNER) });
    const sourcify = mockSourcify(sourcifyOk(STANDARD_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("ownership-renounced")).toBe("CONTRADICTED");
  });

  it("UNVERIFIABLE when owner() call fails", async () => {
    const chain = mockChain({
      call: async () => { throw new ChainError("revert", "no owner"); },
    });
    const sourcify = mockSourcify(sourcify404());
    const v = await runChecklist(chain, sourcify);
    expect(v.get("ownership-renounced")).toBe("UNVERIFIABLE");
  });
});

// ---------------------------------------------------------------------------
// Contextgraph-shaped ABI: price and supply UNVERIFIABLE
// ---------------------------------------------------------------------------

describe("Contextgraph-shaped ABI", () => {
  it("mint-price-zero is UNVERIFIABLE (priceFor takes an arg, no no-arg candidate)", async () => {
    const chain = mockChain({ call: async () => encodeAddress(LIVE_OWNER) });
    const sourcify = mockSourcify(sourcifyOk(CONTEXTGRAPH_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("mint-price-zero")).toBe("UNVERIFIABLE");
  });

  it("supply-not-exhausted is UNVERIFIABLE (no totalSupply or standard cap getter)", async () => {
    const chain = mockChain({ call: async () => encodeAddress(LIVE_OWNER) });
    const sourcify = mockSourcify(sourcifyOk(CONTEXTGRAPH_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("supply-not-exhausted")).toBe("UNVERIFIABLE");
  });

  it("mint-function-present is VERIFIED (mintFree, mintFreePass, mintPaid present)", async () => {
    const chain = mockChain({ call: async () => encodeAddress(LIVE_OWNER) });
    const sourcify = mockSourcify(sourcifyOk(CONTEXTGRAPH_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("mint-function-present")).toBe("VERIFIED");
  });

  it("mint-open is VERIFIED when mintOpen() returns true", async () => {
    const chain = mockChain({ call: async (_, data) => {
      if (data.startsWith("0x24bbd049")) return encodeBool(true);
      return encodeAddress(LIVE_OWNER);
    }});
    const sourcify = mockSourcify(sourcifyOk(CONTEXTGRAPH_ABI));
    const v = await runChecklist(chain, sourcify);
    expect(v.get("mint-open")).toBe("VERIFIED");
  });
});

// ---------------------------------------------------------------------------
// Sourcify 404 vs transport failure distinction
// ---------------------------------------------------------------------------

describe("Sourcify 404 vs transport failure", () => {
  it("404 → source-verified CONTRADICTED (definitive non-verification)", async () => {
    const chain = mockChain({});
    const sourcify = mockSourcify(sourcify404());
    const v = await runChecklist(chain, sourcify);
    expect(v.get("source-verified")).toBe("CONTRADICTED");
  });

  it("transport failure → source-verified UNVERIFIABLE", async () => {
    const chain = mockChain({});
    const sourcify: SourcifyClient = {
      getContract: async () => { throw new ChainError("transport", "timeout"); },
    };
    const v = await runChecklist(chain, sourcify);
    expect(v.get("source-verified")).toBe("UNVERIFIABLE");
  });

  it("404 → all ABI-dependent lines UNVERIFIABLE", async () => {
    const chain = mockChain({});
    const sourcify = mockSourcify(sourcify404());
    const v = await runChecklist(chain, sourcify);
    for (const id of ["mint-function-present", "mint-price-zero", "supply-not-exhausted", "mint-open"]) {
      expect(v.get(id)).toBe("UNVERIFIABLE");
    }
  });
});
