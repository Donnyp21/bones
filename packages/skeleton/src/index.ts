/** Public API of @bones/skeleton. */
export type {
  Claim,
  EvidenceItem,
  CheckResult,
  Verdict,
  VerdictRecord,
  RunInput,
  RunOutput,
} from "./types.js";
export { IntakeError, validateClaimSet } from "./intake.js";
export {
  EvidenceStore,
  inlineCollector,
  jsonPathCollector,
  textCollector,
  type Fetcher,
  type Collector,
  type CollectorEntry,
} from "./evidence.js";
export {
  CheckRegistry,
  builtinChecks,
  exactValueCheck,
  numericValueCheck,
  containsTextCheck,
  type Check,
} from "./checks.js";
export { computeVerdicts } from "./verdict.js";
export { canonicalStringify, digestRun, renderReport, type RunCore } from "./report.js";
export { runPipeline, type PipelineDeps } from "./pipeline.js";
