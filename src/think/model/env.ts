/**
 * Workers AI, which every model here is reached through.
 *
 * It is also the way out to the other providers in AI Gateway's catalog, which
 * is why nothing here takes a model credential: see
 * {@link file://./catalog.ts catalogModel}.
 *
 * Core requires no `AI` binding, since it runs no model. The harnesses that do
 * require it where they read it: here, for a `think` session's model, and in
 * {@link file://../../sandbox/gateway.ts forwardToGateway}, for a CLI's model
 * calls out of its sandbox.
 */
export interface AiEnv {
  AI: Ai;
}
