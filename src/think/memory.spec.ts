import { describe, it, expect, vi } from "vitest";
import { env } from "cloudflare:workers";
import { getAgentByName } from "agents";
import { createAgentHarness } from "@dynamicagents/agents-core/testing";
import { MEMORY_FILE } from "./memory.js";
import worker, {
  NO_MEMORY_TENANT,
  THINK_TENANT,
  type TestEnv
} from "../../test/worker.js";

/**
 * An identity's memory as a `think` session keeps it: written through the
 * session's memory block, committed to the identity, and read by another
 * conversation's next run, through the A2A edge. The store's own rules are
 * agents-core's, and its specs.
 */

const testEnv = env as unknown as TestEnv;

function identity(name = `memory:${crypto.randomUUID()}`) {
  return getAgentByName(testEnv.TEST_AGENT, name);
}

function tenant(name: string) {
  return createAgentHarness({
    worker,
    env: testEnv,
    tenant: name,
    identity: {
      key: `memory:${crypto.randomUUID()}`,
      name: "Spec Caller",
      kind: "custom"
    }
  });
}

describe("an identity's memory, in a think session", () => {
  it("is shared by every conversation", async () => {
    const harness = tenant(THINK_TENANT);
    using _ = harness.interceptGate();
    const [one, two] = [crypto.randomUUID(), crypto.randomUUID()];

    const wrote = await harness.send("remember:The caller drinks tea.", {
      contextId: one
    });
    expect((await harness.waitForTerminal(wrote.id)).text).toMatch(
      /Written to memory/
    );
    const agent = await identity(harness.callerScope);
    expect((await agent.harnessSnapshot()).memory).toEqual([
      expect.objectContaining({
        path: MEMORY_FILE,
        content: "The caller drinks tea."
      })
    ]);

    const read = await harness.send("prompt?", { contextId: two });
    expect((await harness.waitForTerminal(read.id)).text).toContain(
      "The caller drinks tea."
    );
  });

  it("refuses a conversation's write over a copy another has since changed, and shows it what memory now reads", async () => {
    const harness = tenant(THINK_TENANT);
    using _ = harness.interceptGate();
    const agent = await identity(harness.callerScope);
    await agent.memoryCommit("other", [
      { path: MEMORY_FILE, content: "first", writtenAt: Date.now() }
    ]);
    await agent.debugHoldSnapshots(true);

    const sent = await harness.send("remember-then-append:mine|appended");
    await vi.waitFor(
      async () => expect(await agent.debugSnapshots()).toHaveLength(1),
      { timeout: 10_000 }
    );
    // Another conversation writes after this run took its copy.
    await agent.memoryCommit("other", [
      { path: MEMORY_FILE, content: "theirs", writtenAt: Date.now() }
    ]);
    await agent.debugReleaseSnapshots();

    const [refused, appended] = (
      await harness.waitForTerminal(sent.id)
    ).text.split("\n---\n");
    expect(refused).toMatch(/another conversation changed memory/);
    expect(refused).toContain("theirs");
    expect(appended).toMatch(/Written to memory/);
    // The append built on what is stored, not on the text that was refused.
    expect(
      (await agent.harnessSnapshot()).memory?.find(
        (f) => f.path === MEMORY_FILE
      )?.content
    ).toBe("theirs\nappended");
  });

  it("is absent from an identity that keeps none", async () => {
    const harness = tenant(NO_MEMORY_TENANT);
    using _ = harness.interceptGate();
    const agent = await getAgentByName(
      testEnv.NO_MEMORY_AGENT,
      harness.callerScope
    );
    expect((await agent.harnessSnapshot()).memory).toBeNull();
    expect(
      await agent.memoryCommit("s", [
        { path: MEMORY_FILE, content: "x", writtenAt: Date.now() }
      ])
    ).toEqual([
      {
        path: MEMORY_FILE,
        applied: false,
        reason: expect.stringMatching(/keeps no memory/)
      }
    ]);

    const read = await harness.send("prompt?");
    const seen = (await harness.waitForTerminal(read.id)).text;
    expect(seen).not.toMatch(/^MEMORY\b/m);
  });
});
