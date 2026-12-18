/**
 * `@dynamicagents/agents-harnesses/think`: the `think` harness, Cloudflare's
 * Think as the loop a step agent's contexts run in.
 *
 * {@link thinkHarness} is what a step agent's `harness()` returns, over a
 * {@link ThinkSessionAgent} subclass the Worker exports. Only Think hosts
 * plugins and sub-agents, so their contracts are here too: {@link AgentPlugin}
 * and {@link definePlugin} for a capability a session carries, and
 * {@link SubAgent} with its {@link SubAgentSpec} for the child a session
 * dispatches. The model catalog is `/think/model`, and the scripted models a
 * spec drives a session with are `/think/testing`.
 */

export {
  THINK_HARNESS,
  thinkHarness,
  type SessionClass
} from "./harness.js";
export { ThinkSessionAgent, type SessionTurnMetadata } from "./session.js";

export { MEMORY_FILE } from "./memory.js";

export {
  SEARCH_HISTORY_TOOL_NAME,
  searchHistoryTool,
  type HistoryHit
} from "./tools.js";

export {
  PLUGIN_CONTRACT_VERSION,
  definePlugin,
  restrictTools,
  type AgentPlugin,
  type PluginContext,
  type PluginContextBlock,
  type PluginRequirements,
  type RestrictToolsOptions
} from "./plugin.js";
export {
  PluginSetupError,
  assemblePlugins,
  type AssembledPlugins
} from "./assemble.js";

export type {
  SubAgentPrepareContext,
  SubAgentSettleContext,
  SubAgentSpec
} from "./subagent/contract.js";
export {
  NOTE_MILESTONE,
  SubAgent,
  type NoteData,
  type SubAgentClass
} from "./subagent/subagent.js";
