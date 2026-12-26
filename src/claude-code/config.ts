/**
 * The Claude model families, each of which Claude Code resolves to its newest
 * model.
 *
 * There is no table of what each one is: the pinned CLI is the table, so a
 * family moves with `VERIFIED_CLAUDE_CODE_VERSION`, and `probe:claude-code`
 * records what each became.
 */
export const CLAUDE_FAMILIES = ["opus", "sonnet", "haiku", "fable"] as const;

export type ClaudeFamily = (typeof CLAUDE_FAMILIES)[number];

/**
 * A family, or a full model id to stay on that model. The CLI refuses a name it
 * does not know only when a session starts, so a misspelt one is a type error
 * here. Its other aliases are left out: `default` and `best` say nothing of
 * which family answers, and `opusplan` is for a plan mode no session enters.
 */
export type ClaudeModel = ClaudeFamily | `${string}claude-${string}`;

/**
 * The effort levels `claude --effort` accepts: a driver option
 * (`./daemon/index.ts`).
 *
 * Spelled out rather than `string`, because an unrecognised effort is **warned
 * about on stderr and then ignored**, leaving the session at the model's
 * default. A typo here does not fail, it quietly buys nothing, and stderr from a
 * headless session reaches an operator far less reliably than a type error
 * reaches a developer.
 *
 * A model that does not carry a level is the same silence: the CLI clamps down
 * to `high` rather than refusing, so asking for more than a model offers is
 * indistinguishable from asking for `high`.
 */
export type EffortLevel = "low" | "medium" | "high" | "xhigh" | "max";
