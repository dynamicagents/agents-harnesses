import type { HarnessStore, JsonValue } from "agents/harness/store";
import { COMPACT_OPERATION_PREFIX } from "../constants.js";

/**
 * The conversation a session's object keeps for its next container, held to a
 * size the object can load.
 *
 * The adapter keeps it as a log of file pieces (`../daemon/session-adapter.ts`)
 * that only grows, and the harness reads the whole log to restore a container.
 * Past what the isolate holds, that read resets the object, whose alarm tries
 * again: the session then runs nothing and says nothing. So the log is bounded
 * here, before anything attaches: first without loss, by dropping what a later
 * entry replaced, and then by starting a fresh conversation.
 */

/**
 * The most a saved conversation may take, in bytes of the log.
 *
 * A restore holds the log about twice over, as rows and then as the entries
 * parsed from them, in an isolate of 128 MB that other objects may share. A
 * deployment restored logs just under 60 MB and was reset by ones just over.
 */
export const SAVED_LIMIT_BYTES = 40 * 1024 * 1024;

/** What the first input of a fresh conversation carries, for the model. */
export const FRESH_CONVERSATION_NOTICE = [
  "<fresh_conversation>",
  "The conversation before this message grew too large to load, and is gone. The person is being told.",
  "Look in your memory and your workspace for what you need of it before asking them to repeat it.",
  "</fresh_conversation>"
].join("\n");

/** What the person is told as a fresh conversation starts. */
export const FRESH_CONVERSATION_TEXT =
  "This conversation got too long to reopen, so I'm starting a fresh one. " +
  "I no longer have what was said earlier, so please repeat anything I need.";

/** The harness's own table and log, under its default prefix. Pinned by the session's spec. */
const LOG_TABLE = "container_log";
const ENGINE_LOG = "engine";

/**
 * Whether the container `runtimeId` names holds the conversation, and so is
 * never sent it. A frame of this session's from it is the proof: the harness
 * records the container as soon as it has written the restore, which a reset
 * can still cut, but the daemon numbers a frame only once the session is open.
 */
export function holdsSession(
  store: HarnessStore,
  session: string,
  runtimeId: string | undefined
): boolean {
  const cursor = stateOf(store, session).cursor as
    { runtimeId?: unknown; seq?: unknown } | null | undefined;
  return (
    runtimeId !== undefined &&
    cursor?.runtimeId === runtimeId &&
    typeof cursor.seq === "number" &&
    cursor.seq > 0
  );
}

/** What bounding a saved conversation did, and its size in bytes before and after. */
export interface Bounded {
  did: "nothing" | "trimmed" | "dropped";
  before: number;
  after: number;
}

/**
 * Bound `session`'s saved conversation. Only for one no container holds: a
 * change moves the session's generation, which has the container that attaches
 * next open it anew, without what a restore cut short left there.
 *
 * `onDrop` runs in the transaction that drops the conversation.
 */
export function boundSaved(
  storage: DurableObjectStorage,
  store: HarnessStore,
  session: string,
  onDrop: () => void
): Bounded {
  const before = savedBytes(storage, session);
  if (before <= SAVED_LIMIT_BYTES)
    return { did: "nothing", before, after: before };
  return store.transaction(() => {
    const trimmed = trim(storage, session);
    const after = trimmed ? savedBytes(storage, session) : before;
    if (after <= SAVED_LIMIT_BYTES) {
      reopen(store, session);
      return { did: "trimmed", before, after };
    }
    store.clear(session, ENGINE_LOG);
    // There is nothing left to compact, and one still open would take the
    // notice meant for the model's first input.
    for (const operation of store.operations({
      session,
      status: ["queued", "running"]
    })) {
      if (operation.id.startsWith(COMPACT_OPERATION_PREFIX))
        store.settle(session, operation.id, {
          status: "unanswered",
          reason: "conversation_dropped"
        });
    }
    reopen(store, session, FRESH_CONVERSATION_NOTICE);
    onDrop();
    return { did: "dropped", before, after: 0 };
  });
}

/** The log's size. `octet_length`, which reads a row's header and not its text. */
function savedBytes(storage: DurableObjectStorage, session: string): number {
  return (
    storage.sql
      .exec<{ bytes: number | null }>(
        `SELECT SUM(octet_length(data)) AS bytes FROM ${LOG_TABLE}
         WHERE session = ? AND log = ?`,
        session,
        ENGINE_LOG
      )
      .one().bytes ?? 0
  );
}

/**
 * Drop every entry a later one replaced, and answer whether there was any.
 *
 * A file's piece at offset 0 begins the whole file again, and a removal ends
 * it, so nothing kept of that path before either is ever read. The removal goes
 * too: a restore starts from empty directories. Read newest first and one row
 * at a time, without the pieces' own data, so this never holds the log.
 */
function trim(storage: DurableObjectStorage, session: string): boolean {
  const rows = storage.sql.exec<{
    seq: number;
    kind: SqlStorageValue;
    path: SqlStorageValue;
    offset: SqlStorageValue;
  }>(
    `SELECT seq, json_extract(data, '$.kind') AS kind,
            json_extract(data, '$.path') AS path,
            json_extract(data, '$.offset') AS "offset"
     FROM ${LOG_TABLE}
     WHERE session = ? AND log = ? AND part = 0 AND json_valid(data)
     ORDER BY seq DESC`,
    session,
    ENGINE_LOG
  );
  const settled = new Set<string>();
  const replaced: number[] = [];
  for (const { seq, kind, path, offset } of rows) {
    if (typeof path !== "string") continue;
    if (settled.has(path)) {
      replaced.push(seq);
    } else if (kind === "removed") {
      settled.add(path);
      replaced.push(seq);
    } else if (kind === "file" && offset === 0) {
      settled.add(path);
    }
  }
  for (const seq of replaced)
    storage.sql.exec(
      `DELETE FROM ${LOG_TABLE} WHERE session = ? AND log = ? AND seq = ?`,
      session,
      ENGINE_LOG,
      seq
    );
  return replaced.length > 0;
}

/** Have the next container open the session anew, its first input after `handoff`. */
function reopen(store: HarnessStore, session: string, handoff?: string): void {
  const state = stateOf(store, session);
  store.setSessionState(session, {
    ...state,
    generation:
      (typeof state.generation === "number" ? state.generation : 1) + 1,
    ...(handoff === undefined ? {} : { handoff })
  });
}

function stateOf(
  store: HarnessStore,
  session: string
): { [key: string]: JsonValue } {
  const state = store.session(session)?.state;
  return typeof state === "object" && state !== null && !Array.isArray(state)
    ? (state as { [key: string]: JsonValue })
    : {};
}
