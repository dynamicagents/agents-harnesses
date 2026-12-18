import type { Agent } from "agents";
import {
  sha256Hex,
  type Harness,
  type HarnessSession
} from "@dynamicagents/agents-core";
import type { ThinkSessionAgent } from "./session.js";

/**
 * The `think` harness's kind, as an identity is pinned to it. Stored in every
 * identity that ever ran on it, so it never changes.
 */
export const THINK_HARNESS = "think";

/**
 * A `think` session class: exported from the Worker under its own name, and
 * bound to no namespace (see {@link ThinkSessionAgent}).
 */
export type SessionClass = new (
  ctx: DurableObjectState,
  env: never
) => ThinkSessionAgent;

/**
 * The `think` harness for a step agent: each context a facet of `agent`, of
 * the class given, named by the context's hash. A facet's turn runs as a job
 * on the agent's one job loop, so a caller's contexts take turns, and the
 * agent's own queued work waits for the turn too. That is intended.
 *
 * What a step agent's `harness()` returns:
 *
 * ```ts
 * protected harness(): Harness {
 *   return thinkHarness(this, MySession);
 * }
 * ```
 */
export function thinkHarness(
  agent: Pick<Agent, "dynamicAgents">,
  Cls: SessionClass
): Harness {
  return {
    kind: THINK_HARNESS,
    session: async (contextId) => {
      const name = await sha256Hex(contextId);
      const facet = async () =>
        (await agent.dynamicAgents.get(Cls, name)) as unknown as Omit<
          HarnessSession,
          "name"
        >;
      return {
        name,
        submit: async (input, options) =>
          (await facet()).submit(input, options),
        abort: async (operationId) => (await facet()).abort(operationId),
        ask: async (askId, ask) => (await facet()).ask(askId, ask),
        events: async (query) => (await facet()).events(query),
        compact: async () => (await facet()).compact()
      };
    }
  };
}
