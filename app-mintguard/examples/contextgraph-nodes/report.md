# BONES Verification Report

Generated: 2026-12-02T05:04:04.494Z

Claims: 8 — VERIFIED 5, CONTRADICTED 1, UNVERIFIABLE 2

## contract-exists — VERIFIED

- Subject: Contract bytecode exists on BSC
- Kind: value
- Expected: true

Checks:
- exact-value: pass — expected true, found true at https://bsc-dataseed.binance.org / eth_getCode(0x189db6602b8d41a0d14cccc9e999dc3af895c3f2) → 10163 bytes

Evidence:
- https://bsc-dataseed.binance.org / eth_getCode(0x189db6602b8d41a0d14cccc9e999dc3af895c3f2) → 10163 bytes

## source-verified — VERIFIED

- Subject: Contract source is verified on Sourcify
- Kind: value
- Expected: true

Checks:
- exact-value: pass — expected true, found true at https://sourcify.dev/server/v2/contract/56/0x189db6602b8d41a0d14cccc9e999dc3af895c3f2?fields=abi / Sourcify v2 match="exact_match" creationMatch="exact_match" runtimeMatch="exact_match"

Evidence:
- https://sourcify.dev/server/v2/contract/56/0x189db6602b8d41a0d14cccc9e999dc3af895c3f2?fields=abi / Sourcify v2 match="exact_match" creationMatch="exact_match" runtimeMatch="exact_match"

## mint-function-present — VERIFIED

- Subject: ABI contains at least one mint-pattern function
- Kind: value
- Expected: true

Checks:
- exact-value: pass — expected true, found true at https://sourcify.dev/server/v2/contract/56/0x189db6602b8d41a0d14cccc9e999dc3af895c3f2?fields=abi / ABI mint functions: mintFree, mintFreePass, mintPaid, mintPaidPass

Evidence:
- https://sourcify.dev/server/v2/contract/56/0x189db6602b8d41a0d14cccc9e999dc3af895c3f2?fields=abi / ABI mint functions: mintFree, mintFreePass, mintPaid, mintPaidPass

## mint-price-zero — UNVERIFIABLE

- Subject: Mint price is zero (free mint)
- Kind: value
- Expected: 0

Checks:
- numeric-value: inconclusive — no numeric evidence items

Evidence:
- (none)

## supply-not-exhausted — UNVERIFIABLE

- Subject: Current supply is below the max supply cap
- Kind: value
- Expected: true

Checks:
- exact-value: inconclusive — no usable evidence items

Evidence:
- (none)

## mint-open — VERIFIED

- Subject: Minting is currently open
- Kind: value
- Expected: true

Checks:
- exact-value: pass — expected true, found true at https://bsc-dataseed.binance.org / eth_call mintOpen() → 0x0000000000000000000000000000000000000000000000000000000000000001 (true)

Evidence:
- https://bsc-dataseed.binance.org / eth_call mintOpen() → 0x0000000000000000000000000000000000000000000000000000000000000001 (true)

## owner-known — VERIFIED

- Subject: Contract owner address is accessible
- Kind: value
- Expected: true

Checks:
- exact-value: pass — expected true, found true at https://bsc-dataseed.binance.org / eth_call owner() → 0x34cfe8057706ab502eaa902c4d831e82838779ab; privileged functions: openGenesis, renounceOwnership, setBaseURI, setMintOpen, setPassAddress, transferOwnership, withdraw

Evidence:
- https://bsc-dataseed.binance.org / eth_call owner() → 0x34cfe8057706ab502eaa902c4d831e82838779ab; privileged functions: openGenesis, renounceOwnership, setBaseURI, setMintOpen, setPassAddress, transferOwnership, withdraw

## ownership-renounced — CONTRADICTED

- Subject: Contract ownership has been renounced (owner is zero address)
- Kind: value
- Expected: true

Checks:
- exact-value: fail — expected true, found false at https://bsc-dataseed.binance.org / eth_call owner() → 0x34cfe8057706ab502eaa902c4d831e82838779ab (zero=false)

Evidence:
- https://bsc-dataseed.binance.org / eth_call owner() → 0x34cfe8057706ab502eaa902c4d831e82838779ab (zero=false)

## Signature

SHA-256: 839feb9297fa01b262f15d974be3cd0e88e1f598aa36292c6f6a653e09a2fcc8

Recompute by digesting the canonical JSON of { claims, verdicts, generatedAt }.
