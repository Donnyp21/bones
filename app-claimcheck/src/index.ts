/**
 * Public API for @bones/claimcheck library use.
 */
export {
  parseClaimCheckInput,
  toPipelineArgs,
  ClaimCheckInputError,
  type ClaimCheckInput,
  type ClaimCheckEntry,
  type EvidenceSpec,
  type InlineEvidenceSpec,
  type JsonEvidenceSpec,
  type TextEvidenceSpec,
  type PipelineArgs,
} from "./input.js";

export {
  runClaimCheck,
  localFetcher,
  summarizeVerdicts,
  claimCheckRegistry,
  valueCheck,
  type ClaimCheckDeps,
  type VerdictSummary,
} from "./run.js";
