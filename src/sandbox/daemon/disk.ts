/**
 * What a run is told when its session's disk is running low.
 *
 * The disk is kept between runs, in the container's snapshot, so every clone
 * and install a session made is on it until something deletes it. Nothing here
 * does: only the agent can say what is still needed, an unpushed commit for
 * one. It is told as a run starts and never during one.
 *
 * What it prevents is a full disk, which ends the CLI, and after which no run
 * starts: the adapter cannot write the session's home. That session is stuck
 * until a new image or a reclaim gives it an empty disk.
 */

/** Something on the disk, and the room it takes, in bytes. */
export interface DiskEntry {
  path: string;
  bytes: number;
}

/** The session's disk, as the adapter asks after it. */
export interface SessionDisk {
  /** What the agent may still write, and the size of the disk, in bytes. */
  space(): Promise<{ free: number; total: number }>;
  /**
   * What takes the most room in the workspace, in `home` and in `/tmp`, each
   * directory with all it holds. It walks them, so it is slow, and asked only
   * of a disk that is low.
   */
  largest(home: string): Promise<DiskEntry[]>;
}

/** A run that starts with less than this share of the disk free is told. */
const LOW_SHARE = 0.33;
/** How many of the largest entries the notice names. */
const NAMED = 8;

/** A low disk, in a line for the log and in the words the agent reads. */
export interface LowDisk {
  summary: string;
  notice: string;
}

/**
 * The disk, if it is low. `own` is what the CLI keeps under `home`, its
 * conversation included: never named, since the notice asks for what it names
 * to be looked at for deletion.
 */
export async function lowDisk(
  disk: SessionDisk,
  home: string,
  own: readonly string[],
  log: (message: string) => void
): Promise<LowDisk | undefined> {
  const { free, total } = await disk.space();
  if (!(total > 0) || free / total >= LOW_SHARE) return undefined;
  const entries = await disk.largest(home).catch((err: unknown) => {
    log(`the largest directories were not read: ${String(err)}`);
    return [];
  });
  const largest = entries
    .filter(({ path }) => !own.includes(path))
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, NAMED)
    .map(({ path, bytes }) => `- ${path}: ${gigabytes(bytes)}`);
  const full = `${Math.round((1 - free / total) * 100)}% full: ${gigabytes(free)} free of ${gigabytes(total)}`;
  return {
    summary: `the session's disk is ${full}`,
    notice: [
      "<workspace_disk>",
      `This session's disk is ${full}. If it fills up, you stop working and cannot be restarted.`,
      "It is kept between tasks, so what earlier tasks left is still on it. Before starting, make room for this task: delete what is no longer needed, such as node_modules, package caches and clones whose work is pushed. Check for unpushed work first.",
      ...(largest.length > 0 ? ["Largest:", ...largest] : []),
      "</workspace_disk>"
    ].join("\n")
  };
}

function gigabytes(bytes: number): string {
  return `${(bytes / 1e9).toFixed(1)} GB`;
}
