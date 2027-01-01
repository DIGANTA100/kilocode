// kilocode_change - new file (CannonBolt): in the bundle, simple-git starts git from a worker thread, so that the
// extension host doesn't wait for it (src/util/spawn-off-thread.ts). simple-git itself stays as it is, with its checks
// of arguments and environment.
const path = require("path")

/** @type {import("esbuild").Plugin} */
const simpleGitSpawn = {
  name: "simple-git-spawn",
  setup(build) {
    build.onResolve({ filter: /^(node:)?child_process$/ }, (args) =>
      /[\\/]simple-git[\\/]/.test(args.importer)
        ? { path: path.join(__dirname, "..", "src", "util", "spawn-off-thread.ts") }
        : undefined,
    )
  },
}

module.exports = { simpleGitSpawn }
