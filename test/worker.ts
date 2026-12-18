import { handleArtifactRoute } from "@dynamicagents/agents-core/artifacts";
import { a2a, type TestEnv } from "./think/worker.js";

/**
 * The Worker under test: every Durable Object and Workflow `wrangler.jsonc`
 * binds, from the two halves that hold them.
 *
 * - `./think/worker.ts`: step agents on the `think` harness, the task host and
 *   pipeline they run under, and the A2A edge this Worker serves.
 * - `./sandbox/worker.ts`: sandboxes and CLI session sandboxes over a fake
 *   container, and the identity a session reports to.
 *
 * This package is a library and never deploys; the config exists so
 * `@cloudflare/vitest-plugin` has a Worker to bind.
 */

// Each by name, never `export *`: the pool reads this module's exports to
// fill `ctx.exports` and bind the classes `wrangler.jsonc` names, and a name
// that arrives through `export *` is one it never sees.
export {
  COPY,
  EARLIER_NOTE_AT,
  NO_MEMORY_TENANT,
  RECONCILE,
  TEST_SOUL,
  TEST_TENANT,
  THINK_TENANT,
  CappedAgent,
  CappedSession,
  NoMemoryAgent,
  NoMemoryHost,
  NoProgressAgent,
  NoProgressSession,
  NoRunTask,
  OneStepWorkflow,
  TestAgent,
  TestBackground,
  TestChild,
  TestHost,
  TestSession,
  TestStepB,
  TestTask,
  ThinkHost,
  testHost,
  type JobDebug,
  type StepReportDebug,
  type TaskDebug,
  type TestEnv
} from "./think/worker.js";
export {
  TEST_HOMES,
  TestCodexSessionDO,
  TestIdentity,
  TestSandboxDO,
  TestSandboxEgress,
  TestSandboxHttpsDO,
  TestSessionDO
} from "./sandbox/worker.js";

export default {
  async fetch(request: Request, env: TestEnv): Promise<Response> {
    return (await handleArtifactRoute(request, env)) ?? a2a(request, env);
  }
} satisfies ExportedHandler<TestEnv>;
