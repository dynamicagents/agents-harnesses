# @dynamicagents/agents-harnesses

The harnesses a Dynamic Agent runs on. An agent runs exactly one.

A harness is the loop that runs one A2A context's work. `@dynamicagents/agents-core`
wraps it in a task (the A2A edge, the step jobs, the Definition and memory every
session of an identity shares) and defines the contract a harness implements. This
package is the harnesses:

| harness         | subpath        | the loop                                                                                                       |
| --------------- | -------------- | -------------------------------------------------------------------------------------------------------------- |
| **think**       | `/think`       | Cloudflare's Think, in a facet of the step agent's own Durable Object                                          |
| **claude-code** | `/claude-code` | the Claude Code CLI, one long-lived `claude -p` per context in a [`/sandbox`](src/sandbox/README.md) container |
| **codex**       | `/codex`       | OpenAI's Codex, one long-lived `codex app-server` per context in a `/sandbox` container                        |

**An agent stays on its harness.** A harness names its `kind`, and the first to open
a session of a caller's step agent is the one it runs on: its memory and
conversations are in that harness's format, and no harness reads another's. To run
on another, deploy a new agent.

Optional capabilities (a browser, a shell over a checkout, GitHub) are
`@dynamicagents/agents-plugins`, which builds on this package. An agent needs it
only for a capability: on a CLI harness, that is GitHub's egress.

## Install

```bash
npm install @dynamicagents/agents-core @dynamicagents/agents-harnesses
# and the packages of the one harness the agent runs. For `think`:
npm install @cloudflare/think @cloudflare/computer just-bash
# For `claude-code` or `codex`:
npm install @cloudflare/sandbox
```

Its required peers are agents-core, `agents`, `ai` and `zod`, which every Dynamic
Agent installs whatever its harness. Each harness's own packages are optional peers,
because an agent runs one harness and installs only that one's:

- `think`: `@cloudflare/think`, what Think's skills import (`just-bash` and
  `@cloudflare/computer`), and `@ai-sdk/openai` for an `openai/*` model slug;
- `claude-code` and `codex`: `@cloudflare/sandbox`.

Every harness here needs the Worker's `AI` binding, which core does not require:
each reaches its model through it and AI Gateway. `think`'s model takes it as
`AiEnv`, from `/think/model`, and a CLI's sandbox forwards the CLI's model calls
over it.

## Naming a model

Name a family once, and an update of this package moves it to that family's newest
model:

| harness       | families                                         | what decides the model                 |
| ------------- | ------------------------------------------------ | -------------------------------------- |
| `claude-code` | `opus`, `sonnet`, `haiku`, `fable`               | the Claude Code version the image pins |
| `codex`       | `astra`, `sol`, `terra`, `luna`                  | `CODEX_MODELS`, from `/codex`          |
| `think`       | `openai/` and one of Codex's, as in `openai/sol` | the same `CODEX_MODELS`                |

An OpenAI family moves only to a model AI Gateway serves. Any other provider's model on
`think` is its full slug.

**To stay on one model, name its full id**, such as `claude-opus-5-5` or `gpt-6.1-sol`:
an id is sent as it is. A family moves for the conversations already open too, each on
its next run, whose first model call pays for a prompt no cache holds. An effort level is
the model's own scale, so the same level can think for longer, or cost more, after a
move.

**A refused model fails the run**, named by its family or by its id. Left to itself,
Claude Code answers a refused family on an older model of it; the driver turns that off
(`CLAUDE_CODE_DISABLE_MODEL_ACCESS_FALLBACK`).

## The `think` harness

A step agent's `harness()` returns `thinkHarness`, over a session class the Worker
exports. Each A2A context runs in a session of its own, a facet of the step agent:

```ts
import { StepAgent } from "@dynamicagents/agents-core/agent";
import {
  thinkHarness,
  ThinkSessionAgent
} from "@dynamicagents/agents-harnesses/think";
import {
  gatewayLogFields,
  workersAIModel
} from "@dynamicagents/agents-harnesses/think/model";

export class MyAgent extends StepAgent<Env> {
  protected readonly memory = true;

  protected definitionDefaults() {
    return { soul: "You help the team plan its releases." };
  }

  protected harness() {
    return thinkHarness(this, MySession);
  }
}

export class MySession extends ThinkSessionAgent<Env> {
  protected readonly compactAfterTokens = 100_000;
  protected readonly keepRecentTokens = 20_000;

  getModel() {
    return workersAIModel(this.env, {
      modelId: "@cf/zai-org/glm-5.2",
      sessionAffinity: this.name,
      ...gatewayLogFields({ agent: "my-agent", taskId: this.turnTaskId() })
    });
  }
}
```

The session reads the identity's Definition and memory as each run starts: the soul
and skills in its system prompt, memory in a block the model writes with
`set_context`. A write made from a copy another conversation has since changed is
refused and shown what memory now reads.

### Sub-agents

A sub-agent is a Think agent of its own, a `SubAgent`, dispatched through Think's
agent tools. Describe it as a `SubAgentSpec`, bind the spec to a class, and list the
class in the session's `getSubAgents()`; the session offers the model one tool per
sub-agent.

```ts
import {
  SubAgent,
  type SubAgentSpec
} from "@dynamicagents/agents-harnesses/think";

const RESEARCH: SubAgentSpec<{ task: string }> = {
  name: "research",
  description: "Look something up and report back.",
  inputSchema: z.object({ task: z.string() }),
  soul: "You research one question thoroughly.",
  formatInput: ({ task }) => task
};

export class Researcher extends SubAgent<Env> {
  static override spec = RESEARCH;
  getModel() {
    return workersAIModel(this.env, { modelId: "@cf/zai-org/glm-5.2" });
  }
}
```

**Awaited or detached, nothing in between.** A Think turn lives inside one
invocation and is cut after at most fifteen minutes, and an awaited run in flight at
the cut is lost. So a sub-agent that may run longer declares `detached: true`: the
call returns at once, the session's run stays open while the sub-agent's is, and its
result arrives as an input of the run that started it. A run ends on the turn that
leaves no detached run open.

`prepare` and `settle` bracket each run on the parent: acquire what the run needs and
no model can supply, and release it once, on every terminal.

### Plugins

A capability a Think session carries is a plugin, installed in the session's
`getPlugins()`. The contract has Think's own shape: tools, actions and prompt blocks.
`definePlugin` builds one, and `@dynamicagents/agents-plugins` is the published set.

The session assembles its plugins at start, never mid-request, and fails on a
duplicate plugin name, a missing declared binding, or a `PLUGIN_CONTRACT_VERSION`
mismatch, so a plugin built against another contract fails with a readable sentence
rather than a structural-type error. `restrictTools(plugin, { allow })` narrows what
an agent takes from a plugin while the plugin's `requires` still holds.

### Testing a Think agent

`/think/testing` has the scripted models a spec drives a session with:
`scriptedModel` answers from a rule over what the model was shown, and `mockModel`
from a fixed list of steps. The rest of a spec's harness is agents-core's
`/testing`.

## The CLI harnesses

`claude-code` and `codex` each run their CLI in a session sandbox, a `/sandbox`
container per identity and context, driven by a daemon the image runs. Each
subpath's README has the wiring, the image and the egress it needs:

- [`/claude-code`](src/claude-code/README.md)
- [`/codex`](src/codex/README.md)
- [`/sandbox`](src/sandbox/README.md), the container both run in, and the checkout
  sandbox agents-plugins' `/computer` and `/repo-github` build on. They import
  `/sandbox/client`, what reaches a sandbox from outside its object, so a Worker
  holding only their tools carries no container backend. `/sandbox/testing` is a
  fake container a spec runs a sandbox over.

## Contributing

[`AGENTS.md`](AGENTS.md) holds the rules for changing this package.

## License

Apache-2.0. See [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE).
