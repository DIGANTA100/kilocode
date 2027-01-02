// kilocode_change - new file (CannonBolt): git starts from a worker thread and behaves as if it had been started here.
import { afterAll, beforeAll, describe, expect, it, spyOn } from "bun:test"
import * as real from "child_process"
import * as fs from "fs"
import * as os from "os"
import * as path from "path"
import { build } from "esbuild"
import { GitOps } from "../../src/agent-manager/GitOps"
import { spawn } from "../../src/util/spawn-off-thread"
import { simpleGitSpawn } from "../../script/simple-git-spawn.js"

const state = { dir: "" }
beforeAll(() => {
  state.dir = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "cb-spawn-")))
  Bun.spawnSync(["git", "init", "-q", "-b", "main"], { cwd: state.dir })
  fs.writeFileSync(path.join(state.dir, "ü 1.txt"), "one\n")
})
afterAll(() => fs.rmSync(state.dir, { recursive: true, force: true }))

type Start = (cmd: string, args: string[], options: real.SpawnOptions) => real.ChildProcess

/** Everything a caller can see of one process, in the order of its events. */
function run(start: Start, code: string, input?: string | Buffer, act?: (child: real.ChildProcess) => void) {
  return new Promise<{ out: Buffer; err: string; events: string[]; code: number | null }>((resolve) => {
    const env = { ...process.env, CB_MARK: "mark" }
    const child = start(process.execPath, ["-e", code], { cwd: state.dir, env, stdio: "pipe", windowsHide: true })
    const out: Buffer[] = []
    const err: Buffer[] = []
    const events: string[] = []
    child.stdout!.on("data", (chunk: Buffer) => out.push(chunk))
    child.stderr!.on("data", (chunk: Buffer) => err.push(chunk))
    child.on("spawn", () => events.push(`spawn ${typeof child.pid}`))
    child.on("exit", (code) => events.push(`exit ${code}`))
    child.on("close", (code) => {
      events.push(`close ${code}`)
      resolve({ out: Buffer.concat(out), err: Buffer.concat(err).toString(), events, code })
    })
    if (input !== undefined) child.stdin!.end(input)
    act?.(child)
  })
}

describe("a process started off the thread", () => {
  it("gives the same output, errors, exit code and order of events as one started here", async () => {
    for (const code of [
      "console.log(process.cwd(), process.env.CB_MARK); console.error('wrong ü'); process.exit(3)",
      // 3 MB with every byte, so nothing is cut, joined wrongly or read as text
      "process.stdout.write(Buffer.alloc(3 << 20, Buffer.from(Array.from({ length: 256 }, (_, i) => i))))",
      "process.exit(0)", // no output at all
    ]) {
      const [here, there] = [await run(real.spawn, code), await run(spawn as Start, code)]
      expect(there.out.equals(here.out)).toBe(true)
      expect({ ...there, out: 0 }).toEqual({ ...here, out: 0 })
    }
  }, 60_000)

  it("takes its input", async () => {
    const input = Buffer.from("line ü\n".repeat(50_000))
    const echo = "process.stdin.pipe(process.stdout)"
    expect((await run(spawn as Start, echo, input)).out.equals(input)).toBe(true)
  }, 60_000)

  it("does not break when the process ends without reading its input", async () => {
    const result = await run(spawn as Start, "process.exit(4)", "x".repeat(2 << 20))
    expect(result.code).toBe(4)
  }, 60_000)

  it("ends when it is stopped, also before it has started", async () => {
    const forever = "setInterval(() => {}, 1000)"
    const at = Date.now()
    await run(spawn as Start, forever, undefined, (child) => {
      expect(child.kill("SIGTERM")).toBe(true)
      expect(child.killed).toBe(true)
    })
    await run(spawn as Start, forever, undefined, (child) => child.once("spawn", () => child.kill()))
    expect(Date.now() - at).toBeLessThan(20_000)
  }, 60_000)

  it("says when the program or the folder is not there", async () => {
    const attempt = (cmd: string, cwd: string) =>
      new Promise<string[]>((resolve) => {
        const events: string[] = []
        const child = spawn(cmd, [], { cwd })
        child.on("error", (error: NodeJS.ErrnoException) => events.push(String(error.code)))
        child.on("close", (code) => resolve([...events, code === 0 ? "close 0" : "close"]))
      })
    expect(await attempt(path.join(state.dir, "no-such-program"), state.dir)).toEqual(["ENOENT", "close"])
    expect(await attempt("git", path.join(state.dir, "gone"))).toEqual(["ENOENT", "close"])
  }, 60_000)

  it("answers a caller that waits for it inside the previous answer", async () => {
    const fail = async () => {
      for (const code of [0, 1]) if ((await run(spawn as Start, `process.exit(${code})`)).code) throw new Error("ended")
    }
    await run(spawn as Start, "process.exit(0)")
    // Bun waits here with its event loop inside this callback
    await expect(fail()).rejects.toThrow("ended")
  }, 20_000)

  it("keeps many at once apart", async () => {
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) => run(spawn as Start, `console.log(${i}); process.exit(${i})`)),
    )
    expect(results.map((r) => [r.out.toString().trim(), r.code])).toEqual(results.map((_, i) => [String(i), i]))
  }, 60_000)
})

describe("the agent's git", () => {
  it("is not started on the extension's own thread", async () => {
    const here = spyOn(real, "spawn")
    const git = new GitOps({ log: () => undefined })
    try {
      const result = await git.execGit(["ls-files", "--others", "-z"], state.dir)
      expect(result).toEqual({ code: 0, stdout: "ü 1.txt\0", stderr: "" })
      expect((await git.execGit(["cat-file", "--batch-check"], state.dir, { stdin: "HEAD\n" })).stdout).toContain(
        "HEAD",
      )
      expect(here).not.toHaveBeenCalled()
    } finally {
      here.mockRestore()
      git.dispose()
    }
  }, 60_000)

  it("is not in the bundle's simple-git either, which keeps its own checks", async () => {
    const entry = `
      import * as real from "child_process"
      import { createRequire } from "module"
      import { simpleGit } from "simple-git"
      createRequire(process.argv[1])("child_process").spawn = () => { throw new Error("started on the thread") }
      const git = simpleGit(process.argv[2])
      const top = (await git.raw(["rev-parse", "--show-toplevel"])).trim()
      const wrong = await git.raw(["rev-parse", "--verify", "no-such-ref"]).catch((error) => error.message.trim())
      const unsafe = await git.raw(["-c", "core.sshCommand=x", "status"]).catch((error) => error.plugin)
      console.log(JSON.stringify({ top, wrong, unsafe }))
    `
    const result = await build({
      stdin: { contents: entry, resolveDir: path.join(import.meta.dir, "../../src"), loader: "ts" },
      bundle: true,
      format: "esm",
      platform: "node",
      write: false,
      banner: { js: `import { createRequire as __r } from "module"; const require = __r(import.meta.url);` },
      plugins: [simpleGitSpawn],
    })
    const file = path.join(state.dir, "bundle.mjs")
    fs.writeFileSync(file, result.outputFiles[0]!.contents)
    const child = Bun.spawnSync(["node", file, state.dir], { stdout: "pipe", stderr: "pipe" })
    expect(child.stderr.toString()).toBe("")
    expect(JSON.parse(child.stdout.toString())).toEqual({
      top: state.dir.replaceAll("\\", "/"),
      wrong: "fatal: Needed a single revision",
      unsafe: "unsafe",
    })
  }, 60_000)
})
