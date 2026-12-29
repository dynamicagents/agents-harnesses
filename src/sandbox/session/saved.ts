/**
 * What a session's object keeps of the CLI's files for its next container, as
 * a rolling log: past a size, the oldest pieces go.
 *
 * The adapter appends to it (`../daemon/session-adapter.ts`), and a CLI's
 * conversation file only grows, a compaction included. The harness reads the
 * whole log to restore a container, so one the isolate cannot hold resets the
 * object, whose alarm tries again: the session then runs nothing and says
 * nothing. What rolls off is older than the last compaction in all but the
 * longest stretch of work, and no CLI sends its model that.
 */

/**
 * The most the log may take, in bytes as it is stored: base64, so a third more
 * than the files. A restore holds it about twice over, as rows and then as the
 * entries parsed from them, in an isolate of 128 MB that other objects may
 * share.
 */
export const SAVED_LIMIT_BYTES = 25 * 1024 * 1024;

/** The harness's own table and log, under its default prefix. Pinned by the session's spec. */
const SAVED = "container_log WHERE session = ? AND log = 'engine'";

/** The most a `state` entry takes. A size is read from a row's header, its text is not. */
const STATE_BYTES = 1024;

/**
 * Roll `session`'s log to the limit, and answer how many entries went.
 *
 * Kept whatever their age: which conversation to resume, the first piece of
 * that conversation's file, whose first line Codex resumes nothing without,
 * and the git baseline of Codex's memory, which is no log.
 */
export function rollSaved(sql: SqlStorage, session: string): number {
  const { bytes: saved } = sql
    .exec<{ bytes: number | null }>(
      `SELECT SUM(octet_length(data)) AS bytes FROM ${SAVED}`,
      session
    )
    .one();
  let over = (saved ?? 0) - SAVED_LIMIT_BYTES;
  if (over <= 0) return 0;

  const [state] = sql
    .exec<{ conversation: string | null }>(
      `SELECT json_extract(data, '$.values.conversation') AS conversation
       FROM ${SAVED} AND octet_length(data) <= ${STATE_BYTES}
         AND json_extract(data, '$.kind') = 'state'
       ORDER BY seq DESC LIMIT 1`,
      session
    )
    .toArray();
  const conversation = state?.conversation;

  const rolled: number[] = [];
  const oldestFirst = sql.exec<{
    seq: number;
    bytes: number;
    kind: string;
    path: string | null;
    offset: number | null;
  }>(
    `SELECT seq, octet_length(data) AS bytes,
            json_extract(data, '$.kind') AS kind,
            json_extract(data, '$.path') AS path,
            json_extract(data, '$.offset') AS "offset"
     FROM ${SAVED} ORDER BY seq`,
    session
  );
  for (const { seq, bytes, kind, path, offset } of oldestFirst) {
    if (over <= 0) break;
    if (kind === "state" || path?.includes("/.git/")) continue;
    if (offset === 0 && conversation && path?.endsWith(`${conversation}.jsonl`))
      continue;
    rolled.push(seq);
    over -= bytes;
  }
  for (const seq of rolled)
    sql.exec(`DELETE FROM ${SAVED} AND seq = ?`, session, seq);
  return rolled.length;
}
