import { tool, type Tool } from "ai";
import { z } from "zod";
import {
  ASKED,
  UNAPPROVABLE_ARTIFACT,
  askUserInputSchema,
  askUserTool,
  type AskUserInput
} from "@dynamicagents/agents-core/agent";

/**
 * The tools `think` gives every session beside the identity's: `ask_user`
 * as the session offers it, and its search over the conversation's history.
 * The `ask_user` tool itself, its schema and what it answers, are
 * agents-core's, which a harness whose model asks through the tool server
 * checks against too.
 */

const nonBlank = (label: string) =>
  z
    .string()
    .min(1)
    .regex(/\S/, { error: `${label} must not be blank` });

/**
 * `ask_user` as an agent offers it: each `artifact` checked when the model
 * calls it, and the question recorded by `ask`, keyed by the call. A refused
 * one fails the call, and the model reads the error and carries on.
 *
 * It returns {@link ASKED} at once and the run goes on: the task parks on the
 * question, and the answer arrives as an input of its own, steered in if the
 * run is still going. `needsApproval` would park the submission instead,
 * which holds the run.
 */
export function askUserToolFor(
  mayAskApproval: (artifact: string, version: string) => Promise<boolean>,
  ask: (input: AskUserInput, toolCallId: string) => Promise<void>
): typeof askUserTool {
  return {
    ...askUserTool,
    execute: async (input: AskUserInput, { toolCallId }) => {
      await ask(input, toolCallId);
      return ASKED;
    },
    inputSchema: askUserInputSchema.superRefine(async ({ questions }, ctx) => {
      for (const [i, q] of questions.entries()) {
        // A version left out is the schema's own refusal, above.
        if (q.artifact === undefined || q.version === undefined) continue;
        if (!(await mayAskApproval(q.artifact, q.version))) {
          ctx.addIssue({
            code: "custom",
            path: ["questions", i, "artifact"],
            message: UNAPPROVABLE_ARTIFACT
          });
        }
      }
    })
  };
}

// --- search_history ----------------------------------------------------------

export const SEARCH_HISTORY_TOOL_NAME = "search_history";

/** One hit, as the model reads it. */
export interface HistoryHit {
  role: string;
  content: string;
  createdAt?: string;
}

/**
 * Full-text search over this conversation's own history, compacted rows
 * included — compaction folds rows into a summary for the prompt and keeps
 * them in storage, so an old detail is still findable here.
 */
export function searchHistoryTool(
  search: (query: string, limit: number) => Promise<HistoryHit[]>
): Tool<{ query: string; limit?: number }> {
  return tool({
    description:
      "Search everything said earlier in this conversation with the caller, including what has scrolled out of view. Use it before asking the caller something they may already have told you.",
    inputSchema: z.object({
      query: nonBlank("query").describe(
        "Words to look for. Matches whole words, not meaning."
      ),
      limit: z
        .number()
        .int()
        .min(1)
        .max(50)
        .optional()
        .describe("How many matches to return. Defaults to 10.")
    }),
    execute: async ({ query, limit }) => {
      const hits = await search(query, limit ?? 10);
      return hits.length > 0 ? hits : "Nothing earlier matches that.";
    }
  });
}
