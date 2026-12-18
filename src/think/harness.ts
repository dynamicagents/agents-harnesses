// From agents-core d9ab16a: src/agent/agent.ts
/**
 * A `think` session class: exported from the Worker under its own name, and
 * bound to no namespace (see {@link ThinkSessionAgent}).
 */
export type SessionClass = new (
  ctx: DurableObjectState,
  env: never
) => ThinkSessionAgent;


  /**
   * Core's `think` harness: each context a facet of this object, of the class
   * given, named by the context's hash. A facet's turn runs as a job on this
   * object's one job loop, so a caller's contexts take turns, and this
   * object's own queued work waits for the turn too. That is intended.
   */
  protected thinkHarness(Cls: SessionClass): Harness {
    return {
      kind: THINK_HARNESS,
      session: async (contextId) => {
        const name = await sha256Hex(contextId);
        const facet = async () =>
          (await this.dynamicAgents.get(Cls, name)) as unknown as Omit<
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

/** {@link StepAgent.thinkHarness}'s kind, as pinned. */
const THINK_HARNESS = "think";
