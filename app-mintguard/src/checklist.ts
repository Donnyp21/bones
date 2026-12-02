/**
 * MintGuard checklist: 8 claims and their bound evidence collectors.
 *
 * CHECKLIST — the eight skeleton Claim objects (kind "value").
 * mintGuardCollectors(address, clients) — one CollectorEntry per claim,
 * bound via onlyFor; collectors share one lazy Sourcify snapshot and one
 * lazy owner() call per invocation.
 */

import { functionSelector } from "./keccak.js";
import {
  type ChainClient,
  type SourcifyClient,
  type SourcifyContract,
  type AbiEntry,
  ChainError,
  findGetter,
  isMintFunction,
  privilegedFunctions,
  decodeUint256,
  decodeBool,
  decodeAddress,
  PRICE_CANDIDATES,
  SUPPLY_CAP_CANDIDATES,
  OPEN_CANDIDATES,
} from "./chain.js";
import type { Claim, CollectorEntry, EvidenceItem, Fetcher } from "@bones/skeleton";

// ---------------------------------------------------------------------------
// CHECKLIST
// ---------------------------------------------------------------------------

export const CHECKLIST: Claim[] = [
  {
    id: "contract-exists",
    kind: "value",
    subject: "Contract bytecode exists on BSC",
    expected: true,
  },
  {
    id: "source-verified",
    kind: "value",
    subject: "Contract source is verified on Sourcify",
    expected: true,
  },
  {
    id: "mint-function-present",
    kind: "value",
    subject: "ABI contains at least one mint-pattern function",
    expected: true,
  },
  {
    id: "mint-price-zero",
    kind: "value",
    subject: "Mint price is zero (free mint)",
    expected: 0,
  },
  {
    id: "supply-not-exhausted",
    kind: "value",
    subject: "Current supply is below the max supply cap",
    expected: true,
  },
  {
    id: "mint-open",
    kind: "value",
    subject: "Minting is currently open",
    expected: true,
  },
  {
    id: "owner-known",
    kind: "value",
    subject: "Contract owner address is accessible",
    expected: true,
  },
  {
    id: "ownership-renounced",
    kind: "value",
    subject: "Contract ownership has been renounced (owner is zero address)",
    expected: true,
  },
];

// ---------------------------------------------------------------------------
// Clients interface
// ---------------------------------------------------------------------------

export interface MintGuardClients {
  chain: ChainClient;
  sourcify: SourcifyClient;
}

// ---------------------------------------------------------------------------
// onlyFor binding idiom (mirrors ClaimCheck)
// ---------------------------------------------------------------------------

/** Wrap a collector so it only fires for one specific claim id. */
function onlyFor(entry: CollectorEntry, claimId: string): CollectorEntry {
  return {
    ...entry,
    collect: async (claim: Claim, fetcher: Fetcher, now: () => string) =>
      claim.id === claimId ? entry.collect(claim, fetcher, now) : [],
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function inconclusiveItem(
  source: string,
  locator: string,
  reason: string,
  now: () => string,
): EvidenceItem {
  return { source, locator, value: null, inconclusive: reason, collectedAt: now() };
}

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

// ---------------------------------------------------------------------------
// mintGuardCollectors
// ---------------------------------------------------------------------------

/**
 * Build one CollectorEntry per checklist claim, sharing lazy fetches for
 * the Sourcify snapshot and the owner() call.
 */
export function mintGuardCollectors(
  address: string,
  rpcUrl: string,
  clients: MintGuardClients,
): CollectorEntry[] {
  const sourcifyUrl = `https://sourcify.dev/server/v2/contract/56/${address}?fields=abi`;

  // Lazy Sourcify snapshot — fetched once, shared across all collectors
  let sourcifyPromise: Promise<SourcifyContract> | null = null;
  function getSourcery(): Promise<SourcifyContract> {
    if (!sourcifyPromise) {
      sourcifyPromise = clients.sourcify.getContract(address);
    }
    return sourcifyPromise;
  }

  // Lazy owner() result — resolved once, shared across owner-known and
  // ownership-renounced. Per Req 3.4 the call is only made when the ABI
  // exposes an owner() getter; every failure mode resolves to an error
  // string, which both collectors surface as inconclusive (UNVERIFIABLE).
  const ownerSelector = functionSelector("owner()");
  type OwnerResult = { address: string } | { error: string };
  let ownerPromise: Promise<OwnerResult> | null = null;
  function getOwnerResult(): Promise<OwnerResult> {
    if (!ownerPromise) {
      ownerPromise = (async (): Promise<OwnerResult> => {
        const abiResult = await getAbi();
        if ("error" in abiResult) {
          return { error: `cannot confirm an owner() getter: ${abiResult.error}` };
        }
        if (!findGetter(abiResult.abi, ["owner"])) {
          return { error: "ABI exposes no owner() getter" };
        }
        try {
          const hex = await clients.chain.call(address, ownerSelector);
          return { address: decodeAddress(hex) };
        } catch (err) {
          return { error: `owner() call failed: ${String(err)}` };
        }
      })();
    }
    return ownerPromise;
  }

  // -------------------------------------------------------------------------
  // 1. contract-exists
  // -------------------------------------------------------------------------
  const contractExistsCollector: CollectorEntry = {
    id: "mg:contract-exists",
    kinds: ["value"],
    collect: async (_claim, _fetcher, now) => {
      let code: string;
      try {
        code = await clients.chain.getCode(address);
      } catch (err) {
        return [
          inconclusiveItem(
            rpcUrl,
            `eth_getCode(${address})`,
            `RPC failure: ${String(err)}`,
            now,
          ),
        ];
      }
      const hasCode = code !== "0x" && code.length > 2;
      return [
        {
          source: rpcUrl,
          locator: `eth_getCode(${address}) → ${hasCode ? `${Math.floor((code.length - 2) / 2)} bytes` : "0x (no code)"}`,
          value: hasCode,
          collectedAt: now(),
        },
      ];
    },
  };

  // -------------------------------------------------------------------------
  // 2. source-verified
  // -------------------------------------------------------------------------
  const sourceVerifiedCollector: CollectorEntry = {
    id: "mg:source-verified",
    kinds: ["value"],
    collect: async (_claim, _fetcher, now) => {
      let snap: SourcifyContract;
      try {
        snap = await getSourcery();
      } catch (err) {
        return [
          inconclusiveItem(
            sourcifyUrl,
            "Sourcify v2 match",
            `Transport failure: ${String(err)}`,
            now,
          ),
        ];
      }

      if (snap.status === 404) {
        return [
          {
            source: sourcifyUrl,
            locator: `Sourcify v2 match=null creationMatch=null runtimeMatch=null (HTTP 404)`,
            value: false,
            collectedAt: now(),
          },
        ];
      }

      const isVerified = snap.match !== null;
      return [
        {
          source: sourcifyUrl,
          locator: `Sourcify v2 match=${JSON.stringify(snap.match)} creationMatch=${JSON.stringify(snap.creationMatch)} runtimeMatch=${JSON.stringify(snap.runtimeMatch)}`,
          value: isVerified,
          collectedAt: now(),
        },
      ];
    },
  };

  // Helper: resolve the ABI from the shared Sourcify snapshot.
  type AbiResult = { abi: AbiEntry[] } | { error: string };
  async function getAbi(): Promise<AbiResult> {
    let snap: SourcifyContract;
    try {
      snap = await getSourcery();
    } catch (err) {
      return { error: `Sourcify transport failure: ${String(err)}` };
    }

    if (snap.status === 404 || !snap.abi) {
      return { error: "ABI not available (source not verified or ABI not returned)" };
    }

    return { abi: snap.abi };
  }

  /** Wrap an ABI resolution error as a claim's inconclusive item. */
  function abiErrorItem(error: string, now: () => string): EvidenceItem {
    return inconclusiveItem(sourcifyUrl, "Sourcify v2 abi", error, now);
  }

  // -------------------------------------------------------------------------
  // 3. mint-function-present
  // -------------------------------------------------------------------------
  const mintFunctionCollector: CollectorEntry = {
    id: "mg:mint-function-present",
    kinds: ["value"],
    collect: async (_claim, _fetcher, now) => {
      const result = await getAbi();
      if ("error" in result) return [abiErrorItem(result.error, now)];

      const mintFns = result.abi.filter(isMintFunction);
      const names = mintFns.map((f) => f.name ?? "(unnamed)");

      if (names.length === 0) {
        return [
          {
            source: sourcifyUrl,
            locator: `ABI functions checked for mint pattern — none found`,
            value: false,
            collectedAt: now(),
          },
        ];
      }

      return [
        {
          source: sourcifyUrl,
          locator: `ABI mint functions: ${names.join(", ")}`,
          value: true,
          collectedAt: now(),
        },
      ];
    },
  };

  // -------------------------------------------------------------------------
  // 4. mint-price-zero
  // -------------------------------------------------------------------------
  const mintPriceCollector: CollectorEntry = {
    id: "mg:mint-price-zero",
    kinds: ["value"],
    collect: async (_claim, _fetcher, now) => {
      const result = await getAbi();
      if ("error" in result) return [abiErrorItem(result.error, now)];

      const getter = findGetter(result.abi, PRICE_CANDIDATES);
      if (!getter) {
        return [
          inconclusiveItem(
            sourcifyUrl,
            `No no-arg price getter found (candidates: ${PRICE_CANDIDATES.join(", ")})`,
            "No exposed price getter",
            now,
          ),
        ];
      }

      const selector = functionSelector(`${getter.name!}()`);
      let raw: string;
      try {
        raw = await clients.chain.call(address, selector);
      } catch (err) {
        return [
          inconclusiveItem(
            rpcUrl,
            `eth_call ${getter.name!}() → revert`,
            `Call reverted: ${String(err)}`,
            now,
          ),
        ];
      }

      let price: bigint;
      try {
        price = decodeUint256(raw);
      } catch (err) {
        return [
          inconclusiveItem(
            rpcUrl,
            `eth_call ${getter.name!}() → ${raw}`,
            `Decode failed: ${String(err)}`,
            now,
          ),
        ];
      }

      return [
        {
          source: rpcUrl,
          locator: `eth_call ${getter.name!}() → ${raw} (${price.toString()} wei)`,
          value: Number(price),
          collectedAt: now(),
        },
      ];
    },
  };

  // -------------------------------------------------------------------------
  // 5. supply-not-exhausted
  // -------------------------------------------------------------------------
  const supplyCollector: CollectorEntry = {
    id: "mg:supply-not-exhausted",
    kinds: ["value"],
    collect: async (_claim, _fetcher, now) => {
      const result = await getAbi();
      if ("error" in result) return [abiErrorItem(result.error, now)];

      const totalSupplyGetter = findGetter(result.abi, ["totalSupply"]);
      if (!totalSupplyGetter) {
        return [
          inconclusiveItem(
            sourcifyUrl,
            `No totalSupply() getter in ABI`,
            "totalSupply() not in ABI",
            now,
          ),
        ];
      }

      const capGetter = findGetter(result.abi, SUPPLY_CAP_CANDIDATES);
      if (!capGetter) {
        return [
          inconclusiveItem(
            sourcifyUrl,
            `No cap getter found (candidates: ${SUPPLY_CAP_CANDIDATES.join(", ")})`,
            "No supply cap getter in ABI",
            now,
          ),
        ];
      }

      // Call totalSupply()
      let totalRaw: string;
      try {
        totalRaw = await clients.chain.call(address, functionSelector("totalSupply()"));
      } catch (err) {
        return [
          inconclusiveItem(
            rpcUrl,
            `eth_call totalSupply() → revert`,
            `totalSupply() reverted: ${String(err)}`,
            now,
          ),
        ];
      }

      // Call cap getter
      let capRaw: string;
      try {
        capRaw = await clients.chain.call(address, functionSelector(`${capGetter.name!}()`));
      } catch (err) {
        return [
          inconclusiveItem(
            rpcUrl,
            `eth_call ${capGetter.name!}() → revert`,
            `${capGetter.name!}() reverted: ${String(err)}`,
            now,
          ),
        ];
      }

      let totalSupply: bigint;
      let cap: bigint;
      try {
        totalSupply = decodeUint256(totalRaw);
        cap = decodeUint256(capRaw);
      } catch (err) {
        return [
          inconclusiveItem(
            rpcUrl,
            `decode error`,
            `Failed to decode supply values: ${String(err)}`,
            now,
          ),
        ];
      }

      const notExhausted = totalSupply < cap;
      return [
        {
          source: rpcUrl,
          locator: `totalSupply()=${totalSupply.toString()} ${capGetter.name!}()=${cap.toString()}`,
          value: notExhausted,
          collectedAt: now(),
        },
      ];
    },
  };

  // -------------------------------------------------------------------------
  // 6. mint-open
  // -------------------------------------------------------------------------
  const mintOpenCollector: CollectorEntry = {
    id: "mg:mint-open",
    kinds: ["value"],
    collect: async (_claim, _fetcher, now) => {
      const result = await getAbi();
      if ("error" in result) return [abiErrorItem(result.error, now)];

      // Try the open candidates first
      const openGetter = findGetter(result.abi, OPEN_CANDIDATES);
      if (openGetter) {
        const selector = functionSelector(`${openGetter.name!}()`);
        let raw: string;
        try {
          raw = await clients.chain.call(address, selector);
        } catch (err) {
          return [
            inconclusiveItem(
              rpcUrl,
              `eth_call ${openGetter.name!}() → revert`,
              `Call reverted: ${String(err)}`,
              now,
            ),
          ];
        }

        let val: boolean;
        try {
          val = decodeBool(raw);
        } catch (err) {
          return [
            inconclusiveItem(
              rpcUrl,
              `eth_call ${openGetter.name!}() → ${raw}`,
              `Decode failed: ${String(err)}`,
              now,
            ),
          ];
        }

        return [
          {
            source: rpcUrl,
            locator: `eth_call ${openGetter.name!}() → ${raw} (${val})`,
            value: val,
            collectedAt: now(),
          },
        ];
      }

      // Try paused() (inverted)
      const pausedGetter = findGetter(result.abi, ["paused"]);
      if (pausedGetter) {
        const selector = functionSelector("paused()");
        let raw: string;
        try {
          raw = await clients.chain.call(address, selector);
        } catch (err) {
          return [
            inconclusiveItem(
              rpcUrl,
              `eth_call paused() → revert`,
              `Call reverted: ${String(err)}`,
              now,
            ),
          ];
        }

        let paused: boolean;
        try {
          paused = decodeBool(raw);
        } catch (err) {
          return [
            inconclusiveItem(
              rpcUrl,
              `eth_call paused() → ${raw}`,
              `Decode failed: ${String(err)}`,
              now,
            ),
          ];
        }

        return [
          {
            source: rpcUrl,
            locator: `eth_call paused() → ${raw} (paused=${paused}, mintOpen=${!paused})`,
            value: !paused,
            collectedAt: now(),
          },
        ];
      }

      return [
        inconclusiveItem(
          sourcifyUrl,
          `No mint-open or paused getter found (candidates: ${[...OPEN_CANDIDATES, "paused"].join(", ")})`,
          "No open/paused getter in ABI",
          now,
        ),
      ];
    },
  };

  // -------------------------------------------------------------------------
  // 7. owner-known
  // -------------------------------------------------------------------------
  const ownerKnownCollector: CollectorEntry = {
    id: "mg:owner-known",
    kinds: ["value"],
    collect: async (_claim, _fetcher, now) => {
      const res = await getOwnerResult();
      if ("error" in res) {
        return [inconclusiveItem(rpcUrl, "eth_call owner()", res.error, now)];
      }

      // Privileged surface from the ABI, recorded as evidence on this line.
      const abiResult = await getAbi();
      const privNames =
        "abi" in abiResult
          ? privilegedFunctions(abiResult.abi).map((f) => f.name!)
          : [];

      const locator =
        privNames.length > 0
          ? `eth_call owner() → ${res.address}; privileged functions: ${privNames.join(", ")}`
          : `eth_call owner() → ${res.address}`;

      return [
        {
          source: rpcUrl,
          locator,
          value: true,
          collectedAt: now(),
        },
      ];
    },
  };

  // -------------------------------------------------------------------------
  // 8. ownership-renounced
  // -------------------------------------------------------------------------
  const ownershipRenouncedCollector: CollectorEntry = {
    id: "mg:ownership-renounced",
    kinds: ["value"],
    collect: async (_claim, _fetcher, now) => {
      // Use the shared, ABI-gated owner() result
      const res = await getOwnerResult();

      if ("error" in res) {
        return [inconclusiveItem(rpcUrl, "eth_call owner()", res.error, now)];
      }

      const isZero = res.address === ZERO_ADDRESS;
      return [
        {
          source: rpcUrl,
          locator: `eth_call owner() → ${res.address} (zero=${isZero})`,
          value: isZero,
          collectedAt: now(),
        },
      ];
    },
  };

  return [
    onlyFor(contractExistsCollector, "contract-exists"),
    onlyFor(sourceVerifiedCollector, "source-verified"),
    onlyFor(mintFunctionCollector, "mint-function-present"),
    onlyFor(mintPriceCollector, "mint-price-zero"),
    onlyFor(supplyCollector, "supply-not-exhausted"),
    onlyFor(mintOpenCollector, "mint-open"),
    onlyFor(ownerKnownCollector, "owner-known"),
    onlyFor(ownershipRenouncedCollector, "ownership-renounced"),
  ];
}
