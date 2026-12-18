import { describe, expect, it } from "vitest";
import {
  DEFAULT_INSTALL_PLAN,
  installFingerprint,
  resolveInstallCommand,
  type InstallProbe
} from "./install-plan.js";

/** A checkout holding exactly `files`, each reading as its own name. */
function checkout(files: readonly string[]): InstallProbe {
  const present = new Set(files.map((name) => `/workspace/a/${name}`));
  return {
    exists: async (path) => present.has(path),
    readFile: async (path) => {
      if (!present.has(path))
        throw Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
      return path.endsWith("package.json") ? "{}" : path;
    }
  };
}

describe("the default install plan", () => {
  it("installs for npm-shrinkwrap.json over package-lock.json, as npm does", async () => {
    const both = checkout([
      "package.json",
      "package-lock.json",
      "npm-shrinkwrap.json"
    ]);
    const resolution = await resolveInstallCommand(
      both,
      "/workspace/a",
      DEFAULT_INSTALL_PLAN
    );
    expect(resolution).toMatchObject({
      kind: "run",
      lockfiles: ["npm-shrinkwrap.json"]
    });
    // So a change to the shrinkwrap alone is a tree to install again.
    const before = await installFingerprint(both, "/workspace/a", resolution);
    const changed: InstallProbe = {
      ...both,
      readFile: async (path, encoding) =>
        path.endsWith("npm-shrinkwrap.json")
          ? "moved"
          : both.readFile(path, encoding)
    };
    expect(
      await installFingerprint(changed, "/workspace/a", resolution)
    ).not.toBe(before);
  });
});
