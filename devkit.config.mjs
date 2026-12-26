/**
 * What the devkit checkers read here, a section per checker.
 *
 * The checkers themselves are the `@dynamicagents/devkit` devDependency; its
 * README is the home of what each one fails on and of every key below. This file is only what is this package's.
 */
export default {
  references: {
    scan: ["src", "test", "scripts"],

    // `AGENTS.md` is in. It documents the `{@link file://…}` convention, so one
    // path in it is the example rather than a reference, and that one is allowed
    // below; every other pointer in it is into this package and is exactly the
    // kind that rots.
    loose: ["README.md", "AGENTS.md", "wrangler.jsonc"],

    /**
     * Paths that are deliberately not this package's, with the reason.
     *
     * Add to this only for a path that genuinely lives elsewhere, or is the
     * example rather than a reference. Never to silence a path that has simply
     * gone stale: that one is the finding.
     */
    external: new Map([
      [
        "../path/to.ts",
        "the shape of a `{@link file://…}` pointer, in the comment rule that teaches it"
      ],
      [
        "src/agents/coder/agent.ts",
        "a consumer's layout, naming the file a README example would go in"
      ]
    ])
  },

  exports: {
    /** Subpaths that are a container image's entrypoint, never a Worker's import. */
    nodeOnly: ["./sandbox/daemon"],

    /**
     * The subpaths a subpath may reach besides its own, by declaration. Its
     * presence is what turns the own-directory rule on for this package.
     */
    buildsOn: {
      // The image's entrypoint shares the object's constants and its session wire.
      "./sandbox/daemon": ["./sandbox"],
      // A sandbox reached from outside its object: its leaf modules, never the object.
      "./sandbox/client": ["./sandbox"],
      // The fake container a spec runs a sandbox over: the object's constants.
      "./sandbox/testing": ["./sandbox"],
      // A session sandbox: its object, its harness and its egress rule.
      "./claude-code": ["./sandbox"],
      // The Claude Code CLI as a sandbox daemon's driver, with this harness's parser and cards.
      "./claude-code/daemon": [
        "./claude-code",
        "./sandbox",
        "./sandbox/daemon"
      ],
      // OpenAI's model families: no subpath, but the one mapping `/codex` and
      // `/think/model` share, so that neither reaches the other's directory.
      "./think/model": ["./models"],
      // A session sandbox: its object, its harness and its egress rule.
      "./codex": ["./models", "./sandbox"],
      // The Codex app-server as a sandbox daemon's driver, with this harness's cards.
      "./codex/daemon": ["./codex", "./models", "./sandbox", "./sandbox/daemon"]
    },

    /**
     * A root barrel re-exports every harness, so importing one would pull in
     * all of them: an agent runs exactly one, and its bundle carries only that.
     */
    forbidRootExport: true
  },

  linkLocal: {
    /** Checkouts this package builds against. A missing one is an error. */
    siblings: ["agents-core"],

    /**
     * Packed too when present, skipped when not.
     *
     * `g2a-protocol` is core's own dependency rather than this package's,
     * nothing here imports it, so it normally arrives transitively from the
     * registry. But a local core built against an unpublished protocol change
     * needs that change installed too, or the tarball resolves the published
     * copy and the two disagree.
     */
    optional: ["g2a-protocol"]
  }
};
