/**
 * The session adapter's seams in Node: the process, the disk, and the
 * skeleton a home starts from. Only an image's daemon loads this.
 */
import { execFile, spawn } from "node:child_process";
import { constants } from "node:fs";
import {
  copyFile,
  mkdir,
  open,
  readdir,
  readlink,
  rm,
  stat,
  statfs,
  symlink
} from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import type { DiskEntry, SessionDisk } from "./disk.js";
import type { SessionFs, SessionSpawn } from "./session-adapter.js";

/** How much of stderr is kept, for a process that leaves mid-run. */
const STDERR_KEPT = 4_096;
/** How long a process asked to leave has before it is killed. */
const LEAVE_MS = 5_000;
/** How long `du` may walk the disk, which a run waits for before it starts. */
const DU_MS = 10_000;

export const nodeSessionFs: SessionFs = {
  async files(dir) {
    const files: string[] = [];
    const walk = async (at: string): Promise<void> => {
      const entries = await readdir(at, { withFileTypes: true }).catch(
        (err: NodeJS.ErrnoException) => {
          if (err.code === "ENOENT") return [];
          throw err;
        }
      );
      for (const entry of entries) {
        const path = join(at, entry.name);
        if (entry.isDirectory()) await walk(path);
        else if (entry.isFile()) files.push(path);
      }
    };
    await walk(dir);
    return files.sort();
  },
  async stat(path) {
    const info = await stat(path).catch(() => undefined);
    return info?.isFile() ? { size: info.size, mtimeMs: info.mtimeMs } : null;
  },
  async read(path, from = 0) {
    const handle = await open(path, "r");
    try {
      const { size } = await handle.stat();
      const buffer = Buffer.alloc(Math.max(0, size - from));
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, from);
      return new Uint8Array(buffer.subarray(0, bytesRead));
    } finally {
      await handle.close();
    }
  },
  async write(path, data, offset = 0) {
    await mkdir(dirname(path), { recursive: true });
    const handle =
      offset === 0
        ? await open(path, "w")
        : await open(path, "r+").catch(() => open(path, "w"));
    try {
      if (offset > 0) await handle.truncate(offset);
      const bytes = typeof data === "string" ? Buffer.from(data) : data;
      await handle.write(bytes, 0, bytes.length, offset);
    } finally {
      await handle.close();
    }
  },
  async rm(path) {
    await rm(path, { recursive: true, force: true });
  }
};

/** The disk `dirs` are on, and what fills it: they, and the home asked about. */
export function nodeSessionDisk(
  dirs: readonly [string, ...string[]]
): SessionDisk {
  return {
    async space() {
      const { bavail, blocks, bsize } = await statfs(dirs[0]);
      return { free: bavail * bsize, total: blocks * bsize };
    },
    async largest(home) {
      const roots = [...dirs, home];
      const entries: DiskEntry[] = [];
      for (const line of (await du(roots)).split("\n")) {
        const [, kib, path] = /^(\d+)\t(.+)$/.exec(line) ?? [];
        if (kib === undefined || path === undefined || roots.includes(path))
          continue;
        entries.push({ path, bytes: Number(kib) * 1024 });
      }
      return entries;
    }
  };
}

/**
 * Each entry directly under `roots`, in KiB with all it holds, leaving out the
 * small ones. `du` exits 1 over a directory it may not read or that went while
 * it walked, having printed the rest, which is what counts here.
 */
function du(roots: readonly string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "/usr/bin/du",
      ["-xak", "--max-depth=1", "--threshold=100MB", "--", ...roots],
      { timeout: DU_MS, killSignal: "SIGKILL" },
      (err, stdout) => {
        if (err?.killed) reject(new Error(`du ran past ${DU_MS} ms`));
        else if (err && stdout === "") reject(err);
        else resolve(stdout);
      }
    );
  });
}

/**
 * Start each process as `prefix` followed by its argv, in `cwd`, with the
 * session's environment over the daemon's own.
 */
export function nodeSessionSpawn(options: {
  prefix: readonly string[];
  cwd: string;
}): SessionSpawn {
  return (command, on) => {
    const [file, ...args] = [...options.prefix, ...command.argv];
    if (file === undefined) throw new Error("the session's command is empty");
    const child = spawn(file, args, {
      cwd: options.cwd,
      env: { ...process.env, ...command.env, HOME: command.home },
      stdio: ["pipe", "pipe", "pipe"]
    });
    let stderr = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr = (stderr + chunk).slice(-STDERR_KEPT);
    });
    child.stdin.on("error", () => undefined);
    createInterface({ input: child.stdout }).on("line", (text) => {
      if (text.trim() !== "") on.line(text);
    });
    let exited = false;
    child.on("error", (err) => {
      stderr += `\n${err.message}`;
    });
    child.on("close", (code) => {
      exited = true;
      on.exit(code, stderr);
    });
    return {
      write(line) {
        child.stdin.write(`${line}\n`);
      },
      kill(force) {
        if (exited) return;
        if (force) {
          child.kill("SIGKILL");
          return;
        }
        // Its input closed is how a stream-json CLI is asked to leave.
        child.stdin.end();
        setTimeout(() => {
          if (!exited) child.kill("SIGKILL");
        }, LEAVE_MS).unref();
      }
    };
  };
}

/**
 * Make `home` and copy in what the skeleton has and it lacks, leaving out
 * `homes`, which may be inside the skeleton. Walked by hand, because `fs.cp`
 * refuses to copy a directory into its own subdirectory, filter or not.
 */
export async function seedHome(
  skeleton: string,
  home: string,
  homes: string
): Promise<void> {
  await mkdir(home, { recursive: true });
  const excluded = resolve(homes);
  const walk = async (from: string, to: string): Promise<void> => {
    const entries = await readdir(from, { withFileTypes: true }).catch(
      () => []
    );
    for (const entry of entries) {
      const source = join(from, entry.name);
      const full = resolve(source);
      if (full === excluded || full.startsWith(excluded + sep)) continue;
      const target = join(to, entry.name);
      if (entry.isDirectory()) {
        await mkdir(target, { recursive: true });
        await walk(source, target);
      } else if (entry.isSymbolicLink()) {
        await symlink(await readlink(source), target).catch(() => undefined);
      } else if (entry.isFile()) {
        await copyFile(source, target, constants.COPYFILE_EXCL).catch(
          () => undefined
        );
      }
    }
  };
  await walk(resolve(skeleton), home);
}
