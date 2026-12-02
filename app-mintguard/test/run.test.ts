/**
 * End-to-end runMintGuard tests over mocked clients with a fixed clock.
 * Verifies: verdict per claim, digest shape + reproducibility, summary counts + exit codes.
 */
import { describe, expect, it } from "vitest";
import { runMintGuard, summarizeVerdicts, mintGuardRegistry } from "../src/run.js";
import { ChainError, type ChainClient, type SourcifyClient, type AbiEntry } from "../src/chain.js";

const ADDR = "0xabcdef1234567890abcdef1234567890abcdef12";
const RPC_URL = "https://bsc-dataseed.binance.org";
const FIXED_NOW = () => "2026-12-02T00:00:00.000Z";

// ---------------------------------------------------------------------------
// ABI fixture: Contextgraph-shaped
// ---------------------------------------------------------------------------

const CONTEXTGRAPH_ABI: AbiEntry[] = [
  { type: "function", name: "mintFree", inputs: [], stateMutability: "nonpayable" },
  { type: "function", name: "mintFreePass", inputs: [{ name: "", type: "address" }], stateMutability: "nonpayable" },
  { type: "function", name: "mintPaid", inputs: [{ name: "", type: "uint256" }], stateMutability: "payable" },
  { type: "function", name: "mintPaidPass", inputs: [{ name: "", type: "address" }], stateMutability: "payable" },
  { type: "function", name: "priceFor", inputs: [{ name: "", type: "uint256" }], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "TIER1_PRICE", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "TIER2_PRICE", inputs: [], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "nodesInGraph", inputs: [{ name: "", type: "uint256" }], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "MAX_PER_GRAPH", inputs: [{ name: "", type: "uint256" }], outputs: [{ name: "", type: "uint256" }], stateMutability: "view" },
  { type: "function", name: "mintOpen", inputs: [], outputs: [{ name: "", type: "bool" }], stateMutability: "view" },
  { type: "function", name: "owner", inputs: [], outputs: [{ name: "", type: "address" }], stateMutability: "view" },
  { type: "function", name: "openGenesis", inputs: [], stateMutability: "nonpayable" },
  { type: "function", name: "setBaseURI", inputs: [{ name: "", type: "string" }], stateMutability: "nonpayable" },
  { type: "function", name: "setMintOpen", inputs: [{ name: "", type: "bool" }], stateMutability: "nonpayable" },
  { type: "function", name: "setPassAddress", inputs: [{ name: "", type: "address" }], stateMutability: "nonpayable" },
  { type: "function", name: "withdraw", inputs: [], stateMutability: "nonpayable" },
  { type: "function", name: "transferOwnership", inputs: [{ name: "", type: "address" }], stateMutability: "nonpayable" },
  { type: "function", name: "renounceOwnership", inputs: [], stateMutability: "nonpayable" },
];

// ---------------------------------------------------------------------------
// Return-data helpers
// ---------------------------------------------------------------------------

function encodeUint256(n: bigint): string {
  return "0x" + n.toString(16).padStart(64, "0");
}

function encodeBool(b: boolean): string {
  return encodeUint256(b ? 1n : 0n);
}

function encodeAddress(addr: string): string {
  const hex = addr.startsWith("0x") ? addr.slice(2) : addr;
  return "0x" + "00".repeat(12) + hex.toLowerCase();
}

const LIVE_OWNER = "0x34cfe8057706ab502eaa902c4d831e82838779ab";

// ---------------------------------------------------------------------------
// Contextgraph-shaped mock clients
// ---------------------------------------------------------------------------

function makeContextgraphChain(): ChainClient {
  return {
    getCode: async () => "0x60806040deadbeef",
    call: async (_addr, data) => {
      // mintOpen() — 0x24bbd049
      if (data.startsWith("0x24bbd049")) return encodeBool(true);
      // owner() — 0x8da5cb5b
      if (data.startsWith("0x8da5cb5b")) return encodeAddress(LIVE_OWNER);
      // Default: return a valid uint256 0
      return encodeUint256(0n);
    },
  };
}

function makeContextgraphSourcify(): SourcifyClient {
  return {
    getContract: async () => ({
      status: 200,
      match: "exact_match",
      creationMatch: "exact_match",
      runtimeMatch: "exact_match",
      abi: CONTEXTGRAPH_ABI,
    }),
  };
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("runMintGuard end-to-end (Contextgraph-shaped fixture)", () => {
  it("produces expected verdicts per the design.md table", async () => {
    const output = await runMintGuard(ADDR, {
      chain: makeContextgraphChain(),
      sourcify: makeContextgraphSourcify(),
      now: FIXED_NOW,
      registry: mintGuardRegistry(),
      rpcUrl: RPC_URL,
    });

    const byId = new Map(output.verdicts.map((v) => [v.claimId, v.verdict]));

    expect(byId.get("contract-exists")).toBe("VERIFIED");
    expect(byId.get("source-verified")).toBe("VERIFIED");
    expect(byId.get("mint-function-present")).toBe("VERIFIED");
    expect(byId.get("mint-price-zero")).toBe("UNVERIFIABLE");     // priceFor takes an arg
    expect(byId.get("supply-not-exhausted")).toBe("UNVERIFIABLE"); // no standard supply getters
    expect(byId.get("mint-open")).toBe("VERIFIED");               // mintOpen() = true
    expect(byId.get("owner-known")).toBe("VERIFIED");             // owner() succeeds
    expect(byId.get("ownership-renounced")).toBe("CONTRADICTED");  // owner is live address
  });

  it("covers all 8 claims with exactly one verdict each", async () => {
    const output = await runMintGuard(ADDR, {
      chain: makeContextgraphChain(),
      sourcify: makeContextgraphSourcify(),
      now: FIXED_NOW,
      registry: mintGuardRegistry(),
      rpcUrl: RPC_URL,
    });

    expect(output.verdicts).toHaveLength(8);
    const ids = output.verdicts.map((v) => v.claimId);
    expect(new Set(ids).size).toBe(8);
  });

  it("digest is a 64-char hex string", async () => {
    const output = await runMintGuard(ADDR, {
      chain: makeContextgraphChain(),
      sourcify: makeContextgraphSourcify(),
      now: FIXED_NOW,
      registry: mintGuardRegistry(),
      rpcUrl: RPC_URL,
    });
    expect(output.digest).toMatch(/^[0-9a-f]{64}$/);
  });

  it("digest is reproducible with the same clock and inputs", async () => {
    const deps = {
      chain: makeContextgraphChain(),
      sourcify: makeContextgraphSourcify(),
      now: FIXED_NOW,
      registry: mintGuardRegistry(),
      rpcUrl: RPC_URL,
    };
    const out1 = await runMintGuard(ADDR, deps);
    const out2 = await runMintGuard(ADDR, {
      chain: makeContextgraphChain(),
      sourcify: makeContextgraphSourcify(),
      now: FIXED_NOW,
      registry: mintGuardRegistry(),
      rpcUrl: RPC_URL,
    });
    expect(out2.digest).toBe(out1.digest);
    expect(out2.report).toBe(out1.report);
  });

  it("report contains all three verdict tokens and a Signature section", async () => {
    const output = await runMintGuard(ADDR, {
      chain: makeContextgraphChain(),
      sourcify: makeContextgraphSourcify(),
      now: FIXED_NOW,
      registry: mintGuardRegistry(),
      rpcUrl: RPC_URL,
    });
    expect(output.report).toContain("VERIFIED");
    expect(output.report).toContain("CONTRADICTED");
    expect(output.report).toContain("UNVERIFIABLE");
    expect(output.report).toContain("## Signature");
  });

  it("VERIFIED claims have at least one evidence pointer", async () => {
    const output = await runMintGuard(ADDR, {
      chain: makeContextgraphChain(),
      sourcify: makeContextgraphSourcify(),
      now: FIXED_NOW,
      registry: mintGuardRegistry(),
      rpcUrl: RPC_URL,
    });
    for (const v of output.verdicts.filter((v) => v.verdict === "VERIFIED")) {
      expect(v.pointers.length).toBeGreaterThan(0);
    }
  });

  it("CONTRADICTED claims have at least one evidence pointer", async () => {
    const output = await runMintGuard(ADDR, {
      chain: makeContextgraphChain(),
      sourcify: makeContextgraphSourcify(),
      now: FIXED_NOW,
      registry: mintGuardRegistry(),
      rpcUrl: RPC_URL,
    });
    for (const v of output.verdicts.filter((v) => v.verdict === "CONTRADICTED")) {
      expect(v.pointers.length).toBeGreaterThan(0);
    }
  });
});

// ---------------------------------------------------------------------------
// summarizeVerdicts + exit codes
// ---------------------------------------------------------------------------

describe("summarizeVerdicts", () => {
  it("counts correctly from Contextgraph fixture (5V, 1C, 2U)", async () => {
    const output = await runMintGuard(ADDR, {
      chain: makeContextgraphChain(),
      sourcify: makeContextgraphSourcify(),
      now: FIXED_NOW,
      registry: mintGuardRegistry(),
      rpcUrl: RPC_URL,
    });
    const summary = summarizeVerdicts(output.verdicts);
    // contract-exists, source-verified, mint-function-present, mint-open, owner-known = 5 VERIFIED
    expect(summary.verified).toBe(5);
    // ownership-renounced = 1 CONTRADICTED
    expect(summary.contradicted).toBe(1);
    // mint-price-zero, supply-not-exhausted = 2 UNVERIFIABLE
    expect(summary.unverifiable).toBe(2);
    expect(summary.total).toBe(8);
  });

  it("exit code is 1 when CONTRADICTED claims exist", async () => {
    const output = await runMintGuard(ADDR, {
      chain: makeContextgraphChain(),
      sourcify: makeContextgraphSourcify(),
      now: FIXED_NOW,
      registry: mintGuardRegistry(),
      rpcUrl: RPC_URL,
    });
    const summary = summarizeVerdicts(output.verdicts);
    expect(summary.exitCode).toBe(1);
  });

  it("exit code is 0 when no CONTRADICTED claims", async () => {
    // Renounced ownership (zero address) → no CONTRADICTED
    const chain: ChainClient = {
      getCode: async () => "0x60806040",
      call: async (_addr, data) => {
        if (data.startsWith("0x24bbd049")) return encodeBool(true);
        // owner() returns zero address
        if (data.startsWith("0x8da5cb5b"))
          return "0x" + "0".repeat(64);
        return encodeUint256(0n);
      },
    };
    const output = await runMintGuard(ADDR, {
      chain,
      sourcify: makeContextgraphSourcify(),
      now: FIXED_NOW,
      registry: mintGuardRegistry(),
      rpcUrl: RPC_URL,
    });
    const summary = summarizeVerdicts(output.verdicts);
    expect(summary.exitCode).toBe(0);
    expect(summary.contradicted).toBe(0);
  });

  it("exit code is 0 when all claims UNVERIFIABLE (no code, no source)", async () => {
    const chain: ChainClient = {
      getCode: async () => { throw new ChainError("transport", "down"); },
      call: async () => { throw new ChainError("transport", "down"); },
    };
    const sourcify: SourcifyClient = {
      getContract: async () => { throw new ChainError("transport", "down"); },
    };
    const output = await runMintGuard(ADDR, {
      chain,
      sourcify,
      now: FIXED_NOW,
      registry: mintGuardRegistry(),
      rpcUrl: RPC_URL,
    });
    const summary = summarizeVerdicts(output.verdicts);
    expect(summary.exitCode).toBe(0);
    expect(summary.contradicted).toBe(0);
  });
});
