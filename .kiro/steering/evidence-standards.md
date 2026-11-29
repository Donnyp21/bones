# BONES — Evidence Standards

These standards define what counts as evidence in any BONES app. They exist because a
verdict is only as good as the pointer a skeptical human can follow to re-check it.

## An evidence item must have

1. **A source** — where the material came from (URL, file path, chain + contract address,
   or `inline` for data pasted at intake).
2. **A locator** — where inside the source the material sits (JSON path, line range,
   byte offset, block number, function + return value).
3. **The value** — the normalized value extracted, in a typed form (string, number,
   boolean, or address).
4. **A collected-at timestamp** — from the injected clock.

An item missing any of these is not evidence; collectors must refuse or mark it
inconclusive.

## Rules

- **Pointers over copies.** A report cites pointers (source + locator). It may quote the
  extracted value, but the pointer is the citation of record.
- **Primary beats secondary.** A value read from the thing itself (contract storage,
  the original document) outranks a value quoted by an intermediary. When both exist,
  checks should use the primary one and the report should say so.
- **Live reads are stamped.** On-chain or HTTP evidence records when it was read; a
  verdict speaks about that moment, not forever.
- **Absence is data.** If a collector looked and found nothing, that is an inconclusive
  evidence item with a pointer to the empty result — never a silent skip, and never
  treated as proof the checked value is wrong (that is what CONTRADICTED is for, and it
  needs positive evidence of a different value).
- **No evidence, no verdict up.** Evidence can only move a claim toward VERIFIED or
  CONTRADICTED when a check actually consumed it. Unused evidence changes nothing.
