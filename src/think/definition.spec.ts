import { describe, it, expect } from "vitest";
import { env } from "cloudflare:workers";
import { runInDurableObject } from "cloudflare:test";
import { getAgentByName } from "agents";
import type { DefinitionSkill } from "@dynamicagents/agents-core";
import { createAgentHarness } from "@dynamicagents/agents-core/testing";
import worker, {
  TEST_SOUL,
  THINK_TENANT,
  type TestEnv
} from "../../test/worker.js";

/**
 * The Definition as a `think` session is shown it: the soul and skills in its
 * system prompt, a change as Think's reminder once the prompt is frozen, and
 * an edit one conversation makes reaching another's next run, through the A2A
 * edge. The store's own rules are agents-core's, and its specs.
 */

const testEnv = env as unknown as TestEnv;

function identity(name = `definition:${crypto.randomUUID()}`) {
  return getAgentByName(testEnv.TEST_AGENT, name);
}

function skill(name: string, body = "Do the thing."): DefinitionSkill {
  return {
    name,
    files: [
      {
        path: "SKILL.md",
        content: `---\nname: ${name}\ndescription: Use it for ${name}.\n---\n\n${body}\n`
      }
    ]
  };
}

describe("a Definition's skills", () => {
  it("reach a conversation's model, from its next piece of work", async () => {
    const harness = createAgentHarness({
      worker,
      env: testEnv,
      tenant: THINK_TENANT,
      identity: {
        key: `definition:${crypto.randomUUID()}`,
        name: "Spec Caller",
        kind: "custom"
      }
    });
    using _ = harness.interceptGate();
    const contextId = crypto.randomUUID();
    const first = await harness.send("prompt?", { contextId });
    expect((await harness.waitForTerminal(first.id)).text).toContain(
      "No skills are available."
    );

    const agent = await identity(harness.callerScope);
    await agent.definitionAddSkill(
      skill("greeting", "Greet in Portuguese."),
      "spec"
    );
    const used = await harness.send("skill:greeting", { contextId });
    expect((await harness.waitForTerminal(used.id)).text).toContain(
      "Greet in Portuguese."
    );
  });
});

describe("a conversation that starts with skills in its Definition", () => {
  it("is shown them in its first system prompt, with no reminder", async () => {
    const harness = createAgentHarness({
      worker,
      env: testEnv,
      tenant: THINK_TENANT,
      identity: {
        key: `definition:${crypto.randomUUID()}`,
        name: "Spec Caller",
        kind: "custom"
      }
    });
    using _ = harness.interceptGate();
    const agent = await identity(harness.callerScope);
    await agent.definitionAddSkill(skill("greeting"), "spec");

    const first = await harness.send("prompt?", {
      contextId: crypto.randomUUID()
    });
    const [system, message] = (
      await harness.waitForTerminal(first.id)
    ).text.split("\n---\n");
    expect(system).toContain("- greeting: Use it for greeting.");
    expect(system).not.toContain("No skills are available.");
    expect(message).toBe("prompt?");
  });

  it("keeps the prompt it froze once it has answered, across an eviction", async () => {
    // From the first answer a change is Think's reminder, and the history that
    // says so has to be back before the prompt is built on a woken session.
    const harness = createAgentHarness({
      worker,
      env: testEnv,
      tenant: THINK_TENANT,
      identity: {
        key: `definition:${crypto.randomUUID()}`,
        name: "Spec Caller",
        kind: "custom"
      }
    });
    using _ = harness.interceptGate();
    const agent = await identity(harness.callerScope);
    await agent.definitionAddSkill(skill("greeting"), "spec");
    const contextId = crypto.randomUUID();
    const first = await harness.send("prompt?", { contextId });
    await harness.waitForTerminal(first.id);

    await agent.definitionAddSkill(skill("farewell"), "spec");
    // The session is the agent's facet, so it goes with it.
    await runInDurableObject(agent, (_instance, state) => {
      state.abort("cut");
    }).catch(() => {});

    const later = await harness.send("prompt?", { contextId });
    const [system, message] = (
      await harness.waitForTerminal(later.id)
    ).text.split("\n---\n");
    expect(system).toContain("- greeting: Use it for greeting.");
    expect(system).not.toContain("farewell");
    expect(message).toContain("- farewell: Use it for farewell.");
  });
});

describe("an edit one conversation makes", () => {
  it("reaches another conversation's next piece of work", async () => {
    const harness = createAgentHarness({
      worker,
      env: testEnv,
      tenant: THINK_TENANT,
      identity: {
        key: `definition:${crypto.randomUUID()}`,
        name: "Spec Caller",
        kind: "custom"
      }
    });
    using _ = harness.interceptGate();
    const [one, two] = [crypto.randomUUID(), crypto.randomUUID()];

    const before = await harness.send("prompt?", { contextId: two });
    expect((await harness.waitForTerminal(before.id)).text).toContain(
      TEST_SOUL
    );

    const edit = await harness.send("setsoul:You answer in haiku.", {
      contextId: one
    });
    expect((await harness.waitForTerminal(edit.id)).text).toMatch(
      /soul is changed/
    );
    const agent = await identity(harness.callerScope);
    expect((await agent.definitionRead()).soul).toBe("You answer in haiku.");

    const after = await harness.send("prompt?", { contextId: two });
    const seen = (await harness.waitForTerminal(after.id)).text;
    expect(seen).toContain("You answer in haiku.");
    expect(seen).not.toContain(TEST_SOUL);
  });
});
