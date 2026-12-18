/**
 * `@dynamicagents/agents-harnesses/sandbox/client`: what builds on a sandbox
 * from outside its object, such as `sandboxExec` and a plugin's tools that
 * drive one over RPC, and the egress rule a sandbox runs for them. Its module graph holds neither
 * the object nor `@cloudflare/sandbox`, so a Worker that only reaches a
 * sandbox carries no container backend. The object and the session hosted on
 * one are `@dynamicagents/agents-harnesses/sandbox`, which re-exports all of
 * this.
 */
export { RUN_DIR } from "../constants.js";
export { SANDBOX_ROOT, normalizeAbsolute } from "../workspace.js";
export { shellQuote, type SandboxUser } from "../agent-exec.js";
export { sandboxNameFromRuntime, SANDBOX_RUNTIME_KEY } from "../name.js";
export {
  DEFAULT_EXEC_TIMEOUT_MS,
  sandboxExec,
  type SandboxExecConfig,
  type SandboxExecHost
} from "../exec.js";
export {
  CREDENTIAL_HEADERS,
  egressPlan,
  forward,
  sandboxEgress,
  type EgressCall,
  type EgressPlan,
  type SandboxEgressRule
} from "../egress.js";
export {
  renderAdvisory,
  shapeOf,
  type AdvisoryShape,
  type SandboxAdvisory
} from "../advisory.js";
