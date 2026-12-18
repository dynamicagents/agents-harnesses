import { defineConfig } from "vitest/config";
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import path from "node:path";
import {
  GATE_ORIGIN,
  TEST_AGENT_PRIVATE_JWK
} from "@dynamicagents/agents-core/testing/fixtures";
import {
  createVcr,
  recordFromEnv
} from "@dynamicagents/agents-core/testing/node";

/**
 * Specs run **inside workerd**, not Node.
 *
 * A `think` session drives `ctx.storage.sql`, alarms and facets under a real
 * step agent, and a sandbox is a Durable Object over a container; none of it
 * has a Node-side stand-in. So the pool boots the real runtime with the
 * Durable Objects declared in `wrangler.jsonc`, and `test/worker.ts` is the
 * host that owns them.
 */

/**
 * Every outbound `fetch` a spec makes flows through this recorder. A request
 * with no active cassette is blocked and names itself, instead of reaching the
 * network or failing as an unnamed `internal error; reference = …`.
 *
 * A recorded spec announces its cassette over an in-band control channel — the
 * spec runs in workerd and has no filesystem, so it cannot reach the recorder any
 * other way — and keys it per test. A credential it records with reaches it only
 * through a `miniflare.bindings` entry: workerd never sees Node's `process.env`.
 *
 * `recordFromEnv()` is `RECORD=1`, compared rather than coerced — every
 * non-empty string is truthy, so `RECORD=0` and `RECORD=false`, the two things
 * someone reaches for to turn recording *off*, would otherwise turn it on and
 * overwrite committed cassettes with live traffic.
 *
 * `excludeHeaders` is what keeps a credential out of a committed cassette, and
 * why playback needs no key configured at all.
 */
const vcr = createVcr({
  snapshotsDir: path.resolve(import.meta.dirname, "./test/snapshots"),
  record: recordFromEnv(),
  excludeHeaders: ["authorization", "x-api-key", "cookie", "set-cookie"],
  // The Artifacts simulator's git remote.
  allowNetworkHosts: ["127.0.0.1"]
});

export default defineConfig({
  resolve: {
    /**
     * Force one copy of every shared peer.
     *
     * A sibling checkout installed for the inner loop can resolve its imports
     * through its own `node_modules`, and Vite resolves through realpath. Two
     * copies of `agents` in one Worker breaks `instanceof` and makes
     * `Session`/`SessionMessage` two unrelated types, which is precisely the
     * failure a published install cannot have and a linked checkout silently
     * can. `npm run link:local` installs a tarball, which hoists these anyway.
     */
    dedupe: ["agents", "ai", "zod", "@cloudflare/think"]
  },
  plugins: [
    cloudflareTest({
      // Bindings come from the one wrangler config, so the test host and the
      // snippets in each harness's README cannot drift apart.
      wrangler: { configPath: "./wrangler.jsonc" },
      // Required, not merely the documented default: Workers AI has no local
      // execution mode, so leaving this unset makes the pool eagerly establish a
      // remote connection per test file — seconds of startup plus a reproducible
      // teardown hang. Every model here is scripted.
      remoteBindings: false,
      miniflare: {
        // The hook Miniflare 4 and 5 both have. `fetchMock` was removed in pool
        // 0.20, and an unknown key here is ignored rather than rejected — which
        // is exactly how the previous wiring failed silently.
        outboundService: vcr.outboundService,
        bindings: {
          A2A_SIGNING_KEY: JSON.stringify(TEST_AGENT_PRIVATE_JWK),
          GATE_ORIGINS: JSON.stringify([GATE_ORIGIN])
        },
        // Test-only bindings for the `think` session and sub-agent facets. A
        // deployment needs none, since facet storage is created beneath the
        // bound parent, but the pool only marks *bound* classes as Durable
        // Object classes, so without these no facet is created.
        durableObjects: {
          THINK_SESSION: { className: "TestSession", useSQLite: true },
          CAPPED_SESSION: { className: "CappedSession", useSQLite: true },
          NOPROGRESS_SESSION: {
            className: "NoProgressSession",
            useSQLite: true
          },
          TEST_CHILD: { className: "TestChild", useSQLite: true },
          TEST_BACKGROUND: { className: "TestBackground", useSQLite: true }
        }
      }
    })
  ],
  test: {
    // Node realm. Flushes cassettes and stops the recorder after the run;
    // without it a `RECORD=1` run hangs on open sockets.
    globalSetup: ["@dynamicagents/agents-core/testing/vcr-global-setup"],
    include: ["src/**/*.spec.ts", "test/**/*.spec.ts"],
    // A lifecycle spec waits on real alarms: a detached child sleeps for
    // seconds.
    testTimeout: 60_000,
    hookTimeout: 60_000
  }
});
