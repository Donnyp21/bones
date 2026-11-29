/** Claim intake and validation (Requirement 1). */
import type { Claim } from "./types.js";

/** Thrown when any claim in a submitted set is malformed or duplicated. */
export class IntakeError extends Error {
  constructor(public readonly problems: string[]) {
    super("Claim set rejected:\n" + problems.map(p => "  - " + p).join("\n"));
    this.name = "IntakeError";
  }
}

/**
 * Validate a raw array of claims.
 * Returns typed Claim[] on success; throws IntakeError listing all problems on failure.
 */
export function validateClaimSet(claims: unknown[]): Claim[] {
  const problems: string[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < claims.length; i++) {
    const raw = claims[i];
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
      problems.push(`claim[${i}]: must be an object`);
      continue;
    }
    const c = raw as Record<string, unknown>;

    if (typeof c["id"] !== "string" || (c["id"] as string).trim() === "") {
      problems.push(`claim[${i}]: missing or empty id`);
    } else {
      if (seenIds.has(c["id"] as string))
        problems.push(`claim[${i}]: duplicate id ${JSON.stringify(c["id"])}`);
      seenIds.add(c["id"] as string);
    }

    if (typeof c["kind"] !== "string" || (c["kind"] as string).trim() === "")
      problems.push(`claim[${i}]: missing or empty kind`);

    if (typeof c["subject"] !== "string" || (c["subject"] as string).trim() === "")
      problems.push(`claim[${i}]: missing or empty subject`);

    const exp = c["expected"];
    if (exp === undefined || exp === null) {
      problems.push(`claim[${i}]: missing expected`);
    } else if (typeof exp !== "string" && typeof exp !== "number" && typeof exp !== "boolean") {
      problems.push(`claim[${i}]: expected must be string|number|boolean, got ${typeof exp}`);
    }

    if (c["tolerance"] !== undefined) {
      if (typeof c["tolerance"] !== "number" || (c["tolerance"] as number) < 0)
        problems.push(`claim[${i}]: tolerance must be a non-negative number`);
    }
  }

  if (problems.length > 0) throw new IntakeError(problems);
  return claims as Claim[];
}
