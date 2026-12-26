# AGENTS.md — working in `@dynamicagents/agents-harnesses`

`README.md` covers what a harness is, which subpath an agent imports and how it
is wired. This file holds the rules for changing them.

**Read this with the workspace's `AGENTS.md`.** This file is what is specific to
harnesses. The rules that span the train live one level up, in
[`dev-agents`](https://github.com/dynamicagents/dev-agents/blob/main/AGENTS.md),
the workspace these repositories are submodules of: where a change goes, how a
release reaches npm, how a pull request and an issue are handled, and the house
rules for prose and comments. Consult it as the general reference rather than
assuming this file is all of it, because a session started inside this repository
may never be shown it: each submodule is its own repository root.

---

## What a harness is, and the line this package holds

A harness is the loop that runs one A2A context's work, against the contract in
agents-core (`Harness`, `HarnessSession`, and the `HarnessIdentity` a session
reads). **An agent runs exactly one**, as a gate implements exactly one channel:
`think` (Cloudflare's Think, in the step agent's own Durable Object), or a CLI in a
container, `claude-code` or `codex`. Core wraps whichever it is in a task, and owns
everything around the run; this package owns the run.

The train is **agents-core → agents-harnesses → agents-plugins**:

- **A harness never imports a plugin.** What a harness requires never lives in
  agents-plugins, which is optional. An agent on a CLI harness installs no plugins, and the
  `no-restricted-imports` rule in [`eslint.config.js`](eslint.config.js) holds the
  line.
- **Everything only a harness uses lives here**, not in core and not in plugins:
  Think's plugin and sub-agent contracts (only Think hosts them), the model catalog
  and scripted models (only Think's `getModel()` reads them), and the container a CLI
  runs in (`/sandbox`), whose checkout half plugins' `/computer` and `/repo-github`
  build on.
- **One subpath per harness and no root export.** `forbidRootExport` and `buildsOn`
  in [`devkit.config.mjs`](devkit.config.mjs) fail a root barrel and a subpath
  reaching into another it does not build on, so a bundle carries only the harness
  it imports. A CLI harness keeps its own copy of what it shares with Think's in
  shape (`NoteData`, in `src/sandbox/note.ts`) rather than importing Think's.

**What must not change**, because it is stored or deployed:

- **A harness's `kind`** (`"think"`, `"claude-code"`, `"codex"`). An identity is
  pinned to the kind that first opened a session of it, and refuses work under any
  other: a renamed kind is every identity on it refusing every task.
- **A session's class name and storage.** The session classes are a deployment's own
  exports; Think's tables, the run ledger's (`da_harness_*`, core's) and a session
  sandbox's keys are read back by the next deploy. A table made here changes only by a
  new step of its `applySteps` list, whose rules agents-core's `/storage` holds.
- **A sandbox's `adapter` ids and `SANDBOX_CONTRACT`**, which an image built from an
  older version still speaks.
- **The value of `PLUGIN_CONTRACT_VERSION`**, except by the rule under
  [Think's plugin contract](#thinks-plugin-contract).

---

## The `think` harness

`ThinkSessionAgent` (`src/think/session.ts`) is one context's session: a facet of the
identity's step agent, named by the context's hash, and opened by `thinkHarness`
(`src/think/harness.ts`). It keeps the inbox a busy run is steered from on core's run
ledger (`SessionRuns`, from agents-core's `/harness`), so what a run is has one home,
and work that outlives a turn (a detached sub-agent) on Think's own agent tools.

**Build on Think's primitives in a shape Think could absorb.** Where the harness is
ahead of Think (a run spanning turns, a steer, the A2A edge) it is written on Think's
own hooks (`onSubmissionStatus`, `beforeToolCall`, `runAgentTool`'s `onFinish`,
`schedule`, `queue`) rather than around them, and named the way Think names things,
so the day Think grows the same feature the port is a deletion.

### Think's plugin contract

`PLUGIN_CONTRACT_VERSION` in `src/think/plugin.ts` is asserted at session start, so a
plugin built against a different contract fails with a readable message instead of a
structural-type error several frames away.

The contract is **additive-only within a minor**: new capabilities arrive as optional
fields on `AgentPlugin`, in a patch. Removing or re-typing an existing field bumps
`PLUGIN_CONTRACT_VERSION`, and that is a minor: a plugin already on the registry was
compiled against the old contract, so a consumer's build never sees the change, and
the skew surfaces at session start.

> **A contract version no plugin has been published against can still change
> without a bump.** The bump exists to stop a _published_ plugin failing with a
> structural-type error several frames from its cause; until one exists, there is
> nothing for it to protect. Check the registry, not `main`, before deciding.

### Model providers

A provider is a function returning one `LanguageModel` for `getModel()`.
`src/think/model/` ships two, both over the `AI` binding and both through AI Gateway:
`workersAIModel` for a `@cf/...` Workers AI id, and `catalogModel` for a
`"<provider>/<model>"` slug from the gateway's provider catalog. Both are built with
agents' own `createAI`, so the gateway options, the log fields and the error shapes
are one implementation rather than two. `AiEnv`, the `AI` slice both take, is declared
there and not in core, because core runs no model. There is no fallback model on either: a
transient failure is retried by the AI SDK (`maxRetries`, which `beforeTurn` can
tune) and an interrupted turn is continued by Think's chat recovery.

**A catalog slug takes one of two transports, and which one costs something.** A slug
that is not OpenAI's goes down the run path, whose streams carry a run id and resume
where a dropped connection left off. An `openai/*` slug is built as OpenAI's own
Responses model and routed provider-native, which is what its reasoning models need
in order to take function tools, and which carries no run id: a stream that dies
there ends its turn and fails its step job, and the work carries on through the
workflow's retry rather than through a continuation. `src/think/model/catalog.ts` is
the home of that trade, and of why no provider credential leaves the Worker on
either path.

Nothing here classifies a disconnect into Think's bounded recovery:
`classifyChatError` covers context overflow, and `src/think/session.ts` says what
every other error costs and how a consumer widens it. Everything deployment-specific
stays out: which AI Gateway, which credential, which model.

---

## Peers

`@dynamicagents/agents-core` is a `peerDependency` held inside one minor: a
deployment installs one copy, and a session reaches its identity and its run ledger
through it. The `devDependency` is what this repository builds and tests against.

`agents` and `@cloudflare/think` have ceilings because both have broken across most
of their recent minors, and this package is coupled to them about as deeply as a
consumer can be: Think's base class and hooks, `Agent`, `Session`, the container
harness. `npm run verify:peer-ranges -- --latest` reports when a release lands outside
a range, so widening one is a deliberate act after a green suite.

**`just-bash` and `@cloudflare/computer` are peers this package never imports.** Think
imports `agents/skills/runner`, which imports `just-bash`, so it is in the module
graph of anything that bundles `/think`, and `agents` declares it only as an
_optional_ peer. A consumer should be told what it is installing rather than receive
it as a peer of a peer, and the day `@cloudflare/computer` stopped carrying it, every
consumer's build failed on an unresolved import with nothing in any manifest naming
the cause. Nothing here calls it, so no import will ever tell you it is missing:
`verify:peer-ranges` is the only thing holding it.

**Each harness's own packages are optional peers.** An agent runs one harness, and npm
checks an optional peer's range when it is present but never installs it, so a CLI
agent installs no Think and a Think agent no sandbox. `/think` needs `@cloudflare/think`,
`just-bash` and `@cloudflare/computer`, and `@ai-sdk/openai` for an `openai/*` catalog
slug; the CLI harnesses and the sandbox object need `@cloudflare/sandbox`. A consumer
lists its own harness's, as a scaffolded project does, and one it leaves out fails its
build on an unresolved import. The required peers are those every agent installs
anyway: core, `agents`, `ai` and `zod`.

---

## Comments

This repo comments heavily, and that is deliberate: a lot of what is here was
expensive to learn and invisible in the code. The cost is that comments rot, so
they are held to the same bar as the code.

A comment states a **constraint, a measurement, or a coupling** — something that
changes a decision. Not what changed, not when, not what a previous version said;
`git log` owns that. In particular:

- **No changelog.** "This used to…", "removed in 0.8.2", "the design plan called
  for…", "this is not a reversal of…" are all history. Write the rule that
  survives it. A measurement is worth keeping; the date it was taken is not.
- **No package versions or dates** in prose. They are stale on the next bump and
  nothing checks them.
- **One home per fact.** Put the explanation in the file somebody edits when they
  change that behaviour, and a pointer everywhere else — comments here have
  `{@link file://../path/to.ts Name}` for exactly this. Four copies of the same
  paragraph in four files do not stay in step: they diverge, and then the reader
  cannot tell which one is current. This applies across the publish train too: a
  rule core enforces is explained in core, and pointed at from here.
- **No counts.** "the three harnesses", "the four families below",
  spec counts. Every one of these was wrong within a release. Name the thing, not
  how many there are.
- **Cross-file references name a real path**, and a path in a comment is
  checkable — so `check` checks it, through `npm run verify:references`. That is
  the checker from the `@dynamicagents/devkit` devDependency, whose README is
  where what it reads is explained; this package
  scans what the `references` section of `devkit.config.mjs` says and allows
  what it lists, each entry with its reason. Both classes are covered now, a
  relative reference and one from the repository root, so a path in a README
  example of a consumer's layout needs an entry rather than passing unseen. A
  path into another repo of the train is not checkable from a consumer's
  checkout: name the module in prose instead of writing a path that resolves
  only in a full workspace.

If a comment is longer than the code it explains, ask what decision it is
protecting. Usually one paragraph of that is doing the work.

---

## Publishing

**Development lands on `main`, and a release is a PR that bumps the version.** npm is
the released line, not a branch: a merge without a bump ships nothing, so changes
batch on `main` until someone decides to release them.

A version bump reaching `main` is what ships it: on the first green Test run for
a commit carrying that version, `.github/workflows/release.yml` calls the train's
release protocol, which publishes it to npm over OIDC and only then cuts the tag.
The protocol is devkit's `.github/workflows/npm-release.yml`, and its comments
hold the rest.

**Core ships first, and plugins after this package.** A version here whose peer range
admits a core that is not yet on the registry is one nobody can install, and the
same holds for plugins' range on this one.

**A minor is for a break a consumer's build cannot see**, and everything else is a
patch, a break the build names included; the line is the `releases` skill's, installed
in the workspace. Here that makes a minor of a core floor raised onto a newer core
minor, a tool's name or input the model already calls (a deployment's prompts name
tools, and nothing compiles a prompt), a bump of `PLUGIN_CONTRACT_VERSION`, a change
to what a sandbox image must run, and a secret, binding or env var a harness reads. A
core minor this package runs on unchanged is admitted by raising the core range's
ceiling past it and keeping its floor, in a patch.

**A model family's move is a patch.** A deployment that names a family has asked for
its newest model, and a minor would reach nobody until they edited a range. The
release's notes name the move.

---

## Working here

```bash
npm run link:local   # pack the sibling agents-core (and g2a-protocol) checkout and install it
npm run check        # peer ranges, comment paths, types:check, prettier, eslint, tsc, build, verify:exports
npm test             # vitest, inside real workerd
npm run types        # regenerate worker-configuration.d.ts, then commit it
```

Run `check`, not only `test`: vitest transpiles specs without typechecking them.

Specs run inside workerd against the bindings `wrangler.jsonc` declares for
[`test/worker.ts`](test/worker.ts), which names every export of its two halves:
[`test/think/worker.ts`](test/think/worker.ts), step agents on the `think` harness
under a task host and pipeline, and [`test/sandbox/worker.ts`](test/sandbox/worker.ts),
sandboxes and CLI session sandboxes over a fake container. A class the pool should
bind is exported from `test/worker.ts` by name: one that arrives through `export *`
never reaches `ctx.exports`.

**Why `vitest` stays a major behind** is core's `AGENTS.md`'s to say, and core's
`vitest` peer range bounds it. Lift it here only in the round that lifts it there.

---

## Updating Claude Code

The `claude-code` harness's sandbox egress (`src/claude-code/egress.ts`) and
stream parser (`src/claude-code/events.ts`) are written against one CLI version's traffic:
its auth header, its `anthropic-beta` list, the endpoints it calls, the fields of its
`stream-json` lines. A newer CLI can move any of it, and a deployment would find out
only in a running container. So the version is pinned. `VERIFIED_CLAUDE_CODE_VERSION`
(`src/claude-code/verified.ts`) is the one this package was last checked against, and
a deployment's image pins the same one. It moves only after the probe passes on the
new version, and the workspace's weekly dependency round runs it.

```bash
npm run probe:claude-code                  # the registry's latest; stops if already verified
npm run probe:claude-code -- <version>     # a version, or any dist-tag
npm run probe:claude-code -- --record      # and make it the verified version
npm run probe:claude-code -- --live        # through AI Gateway to the real API
npm run probe:claude-code -- --keep        # keep the temporary directory
```

**What it runs.** It stands in for a session sandbox. The CLI is installed into a
temporary directory, never over the machine's own `claude`, and run by the real
`sessionAdapter` and `claudeCodeDriver`, as an image's daemon runs them: one
long-lived process per session, with the run's Definition rendered into the session's
home and read by the driver's own parser. A stand-in for the session host serves the
prelude, takes the memory writes and answers the session's tools. The CLI's traffic
goes to the placeholder hosts over plain HTTP, through a local proxy standing in for
the platform's interception, so every request to Anthropic goes through the real
`sandboxEgress` and `claudeCodeEgress`, and on through a fake `AI` binding to a fake
Anthropic, or with `--live` through AI Gateway to the real API.

Offline, one session runs: a plain run; an input steered in while a tool runs; one
sent while the answer streams; an abort with an input queued behind it; a new
Definition version, which respawns the CLI on the same conversation; and `/compact`.
The session then opens again on an empty disk from what the adapter kept, as in a new
container, and resumes on another family; each family in `CLAUDE_FAMILIES` runs once in
a session of its own; a family the gateway refuses must fail its run; and a session
whose conversation is gone must make no model call. `--live` runs the plain run, the new version, the new container, the families and
the missing conversation, since the rest is scripted by the fake. Its client's own startup
requests are expected; `/v1/messages` is what the missing conversation must not reach.

**It fails when:**

- a `stream-json` line does not parse;
- a run does not end `done` with the fake's reply, or ends before every line it wrote
  is `completed` or `cancelled`;
- a result's usage, turns, duration or cost do not read back. The fake reports a
  distinct count for each field, because the parser reads a renamed field as zero
  rather than failing;
- the session's own tools are searched for rather than offered, or the soul or memory
  is not sent;
- an input sent while a tool runs is not folded into that turn, or one sent while the
  answer streams does not run as a turn of its own inside the same run;
- an abort does not end the turn, cancel the input queued behind it and leave the CLI
  running;
- a new Definition version does not respawn the CLI with `--resume` on the same
  conversation and send the new soul;
- `/compact` does not run on the same process with the instructions the `PreCompact`
  hook prints;
- a new container does not restore the conversation and resume it, or resumes it on the
  model it was saved with rather than the one its deployment names;
- a family is not resolved to one model of its own, or one the gateway refuses is
  answered on another model;
- a resume of a conversation that is gone does not end the run saying why, or spends a
  model call doing it;
- a model call does not reach the gateway at Anthropic's path;
- a forwarded request still carries the placeholder, an `x-api-key` or an
  `authorization`, or does not name its sandbox in `cf-aig-metadata`.

**What changed is reported, not failed.** The run is compared with the verified
version's capture: each endpoint's header values, with `anthropic-beta` split into its
flags, endpoints added or gone, each kind of line's fields, and the model each family
resolves to. The report also lists what the fake answered with a 404, what the egress did not forward, and any host
outside Anthropic the proxy refused.
That is what a reviewer reads before taking the bump, so it goes in the PR.

**The capture** is `test/fixtures/claude-code-probe-capture.json`: the verified
version's requests and its runs' lines, and what the fake answered them with. Header
values that vary by machine or run are recorded as `*`, and temporary paths are taken
out of the lines. `egress.spec.ts` and `events.spec.ts` read it, so `npm test`
checks the egress and the parser against what the verified version actually sends and
prints. The probe writes it and prettier skips it; do not edit it by hand. It is not a
VCR cassette: a cassette holds what a Worker's `fetch` gets back, and this holds what a
CLI we do not write sends and prints.

**`--record`** writes the capture and `verified.ts` together, and a spec fails when
their versions differ. It takes only a passing, offline run: a live run's traffic
depends on the gateway it ran on.

**`--live`** forwards to AI Gateway's REST endpoint for the gateway named by
`AI_GATEWAY` (`default` when unset) on `CLOUDFLARE_ACCOUNT_ID`, authorized by
`AI_GATEWAY_TOKEN`, so the gateway pays as it would in a deployment. The probe reads
the token from the environment and never prints it.

**A bump is:**

1. `npm run probe:claude-code` passes;
2. the same run with `--record`, then `npm test` against the new capture;
3. both files committed in the round's PR, with the report of what changed;
4. once that is on `main`, a deployment that pins the image (Looping-AI/coding-agents
   does) moves its pin, and its `npm run check` fails until the two agree.

If the probe fails, the pin stays where it is and the round says which check failed.

**What it cannot see** is the container itself: the agent user, the platform's
interception of the placeholder hosts, the daemon's own `fetch` to the session host,
and the `AI` binding's own `fetch`. A deployment's smoke test covers those after it
ships.

It needs `npm` on the PATH, and no credential unless `--live`. It imports the package
from `dist/`, so the npm script builds first.

## Updating Codex

The `codex` harness's driver (`src/codex/daemon/index.ts`) and egress rule
(`src/codex/egress.ts`) are written against one Codex version's app-server and
traffic: its JSON-RPC methods and items, the configuration keys it honours, the tools
it offers the model, the backend paths it calls. So the version is pinned the same way:
`VERIFIED_CODEX_VERSION` (`src/codex/verified.ts`), which a deployment's image installs,
moves only after `probe:codex` passes on the new version, in the weekly dependency round.

```bash
npm run probe:codex                  # the registry's latest; stops if already verified
npm run probe:codex -- <version>     # a version, or any dist-tag
npm run probe:codex -- --record      # and make it the verified version
npm run probe:codex -- --live        # through AI Gateway to the real API
npm run probe:codex -- --keep        # keep the temporary directory, its requests and lines
```

**What it runs** is what `probe:claude-code` runs, with Codex: the real `sessionAdapter`,
`codexDriver` and `codexEgress`, over a local proxy, through a fake `AI` binding to a
fake Responses API, or with `--live` through AI Gateway to the real one, as
`probe:claude-code`'s `--live` does.

Offline, one session runs: a plain run; an input steered in while a tool runs; one sent
while the answer streams; an abort with an input folded into the turn; a message Codex
sends the person mid-turn, and a question its own tool asks; a request to remember,
whose note syncs; an agent the model starts and leaves working, and one it starts
before an abort; a new Definition version; and `/compact`. The session then moves to a
new container twice, the second time with nothing new for Codex's memory, and a session
whose conversation is gone starts anew.
Each family in `CODEX_MODELS` then runs once in a session of its own. `--live` runs the
plain run, the new version, the new container, the missing conversation and the
families, so it is what shows that AI Gateway serves each of them.

**It fails when:**

- a line is not JSON-RPC, or a run does not end with the fake's reply;
- the soul, the memory summary, a skill or the session's own tools do not reach the
  model, or Codex's own question tool or its agents are not offered;
- a steer is not folded into the running turn, an answer being streamed survives an
  input sent meanwhile, or an abort does not end the turn and leave Codex running and
  idle;
- a message Codex sends the person mid-turn does not reach them as text, or becomes the
  answer;
- a question Codex's own tool asks is not the run's ask, or is said as text;
- a note the model writes does not reach the identity, or Codex's own files do;
- an agent left working at the end of a run, or at an abort, is not stopped;
- a new Definition version does not respawn Codex on the same conversation and compact
  it so the new soul is sent, or a compaction does not carry Codex's prompt and the
  deployment's instructions;
- a new container does not resume the conversation, or resumes it on the model or effort
  it was saved with rather than those its deployment names;
- a family's model is not one Codex lists, or not the one it asks for;
- Codex does not consolidate memory it
  has not seen, or it consolidates memory it has;
- a conversation Codex cannot resume is not started anew with a note;
- a request is forwarded anywhere but the gateway's `v1/responses`, carries an
  `authorization` or an `x-api-key`, or does not name its sandbox in
  `cf-aig-metadata`;
- Codex reports a configuration key the driver writes as unknown.

**What changed is reported, not failed**, as for Claude Code: each endpoint's headers,
each kind of line's fields and each item type, the tools the model is offered and each
family's model, against the verified version's capture. The report also lists what the
egress did not forward, what each family is offered, and a family Codex lists a newer
model of than `CODEX_MODELS` names. It goes in the PR.

**The capture** is `test/fixtures/codex-probe-capture.json`, written with
`verified.ts` by `--record` and read by `src/codex/daemon/index.spec.ts`. The probe
writes it; do not edit it by hand.

**A bump is** the same four steps as Claude Code's, with `probe:codex`.

**What it cannot see** is the container: the agent user, the platform's interception,
how Codex sandboxes its own memory agent on Linux, and the `AI` binding's own `fetch`.
How the real API answers what the egress forwards is `--live`'s, and spends the
gateway's credit.

---

## Copilot reviews a pull request once

Opening a pull request ready for review gets it one Copilot review, requested
automatically, and that is the only one it gets. A push asks for nothing, and a
second review happens only when a person requests one by hand.

So **never wait for a second review**: once Copilot's review has landed, answer
it and hand over, because polling for another waits on something that will not
come. Never request one either, since every review is billed. The workspace's
AGENTS.md, under "Pull requests", has how to tell a review has landed and how to
answer it.

## Moving a model family

A deployment names a family, `opus` or `sol`, and this package decides which model that
is today. The workspace's `dependency-round` skill looks for a newer one every round,
and names the pages it reads.

**Claude's families move with the Claude Code pin.** The CLI resolves them, so there is
no table to edit here: "Updating Claude Code" is the whole of it, and its report names
what each family became. AI Gateway has to serve those models before the pin moves,
because the driver keeps the CLI from answering a refused family on an older one.

**OpenAI's are `CODEX_MODELS`** (`src/models/openai.ts`), one mapping for `/codex` and
`/think`, because a family that meant two models would be two intentions under one name.
An entry moves when both hold:

- **AI Gateway serves the new model.** ChatGPT can have one first, and the family waits:
  Unified Billing refuses a model the API does not serve (error 2049), and `/think` has
  no other route. A deployment that wants it sooner names its full id.
- **`npm run probe:codex -- <the verified version> --record` passes on it.** Codex has to
  list the model and ask for it. `npm test` fails on an entry the capture did not run.

`probe:codex -- --live` runs every family through AI Gateway, which is the only check
here that it serves them. A round without the credentials says so in its PR.
