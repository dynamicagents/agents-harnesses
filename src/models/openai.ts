/**
 * The newest model of each OpenAI family, by the name a deployment writes once.
 *
 * An entry moves only when AI Gateway serves the new model and `probe:codex`
 * passes on it, so a family is the same model for `/codex` and for `/think`,
 * whoever pays for the call. AGENTS.md's "Moving a model family" is the
 * procedure. It belongs to neither harness's directory, so that an agent on one
 * bundles nothing of the other.
 */
export const CODEX_MODELS = {
  astra: "gpt-6.3-astra",
  sol: "gpt-6.2-sol",
  terra: "gpt-6.1-terra",
  luna: "gpt-6-luna"
} as const;

/** An OpenAI model family, which resolves to its newest model. */
export type CodexFamily = keyof typeof CODEX_MODELS;

/**
 * A family, or a full model id to stay on that model. An id has a dash or is
 * one of the `o3` kind, which is what makes a misspelt family a type error
 * rather than a refusal on the first turn.
 */
export type CodexModel = CodexFamily | `${string}-${string}` | `o${number}`;

/** The id OpenAI knows `name` by: a family's newest model, or `name` itself. */
export function codexModel(name: string): string {
  return Object.hasOwn(CODEX_MODELS, name)
    ? CODEX_MODELS[name as CodexFamily]
    : name;
}
