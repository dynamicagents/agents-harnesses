/**
 * The shapes of an `Agent`'s storage the session's own tables are written
 * through, as agents-core types its ledgers' (core keeps them internal).
 */

/** The tagged-template `sql` every `Agent` exposes. */
export type Sql = <T = Record<string, string | number | boolean | null>>(
  strings: TemplateStringsArray,
  ...values: (string | number | boolean | null)[]
) => T[];

/**
 * The object's `ctx.storage.transactionSync`: the writes a transition owes
 * commit with it or not at all.
 */
export type Transaction = <T>(fn: () => T) => T;
