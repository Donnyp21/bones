/** Core data model for the BONES pipeline. */

export interface Claim {
  id: string;
  kind: string;
  subject: string;
  expected: string | number | boolean;
  tolerance?: number;
  note?: string;
}

export interface EvidenceItem {
  source: string;
  locator: string;
  value: string | number | boolean | null;
  inconclusive?: string;
  collectedAt: string;
}

export interface CheckResult {
  checkId: string;
  claimId: string;
  outcome: "pass" | "fail" | "inconclusive";
  pointers: Array<{ source: string; locator: string }>;
  detail: string;
}

export type Verdict = "VERIFIED" | "CONTRADICTED" | "UNVERIFIABLE";

export interface VerdictRecord {
  claimId: string;
  verdict: Verdict;
  results: CheckResult[];
  pointers: Array<{ source: string; locator: string }>;
}

export interface RunInput {
  claims: Claim[];
  inlineEvidence?: Record<string, string | number | boolean>;
}

export interface RunOutput {
  claims: Claim[];
  verdicts: VerdictRecord[];
  generatedAt: string;
  digest: string;
  report: string;
}
