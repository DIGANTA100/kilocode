// kilocode_change - new file (CannonBolt): starts processes from a worker thread.
//
// On Windows `spawn()` returns only when the process exists. With an antivirus that is 0.1 to 1 second, and several
// seconds while it scans a new program. In the extension host everything else stands still meanwhile: typing help,
// the agent's panel, every other extension. The agent asks git some 20 times when the editor starts, which held it up
// for 19 of the first 40 seconds. Here the worker waits, and the caller gets an object that behaves like a ChildProcess
// with piped stdin, stdout and stderr. `spawn` is also what simple-git gets in the bundle (script/simple-git-spawn.js).
import type { ChildProcess, SpawnOptions } from "child_process"
import { EventEmitter } from "events"
import { Readable, Writable } from "stream"
import { Worker } from "worker_threads"

interface Failure {
  message: string
  code?: string
  errno?: number
  syscall?: string
  path?: string
}

type Message =
  | { id: number; type: "spawn"; pid: number }
  | { id: number; type: "stdout"; chunk: Uint8Array }
  | { id: number; type: "stderr"; chunk: Uint8Array }
  | { id: number; type: "error"; error: Failure }
  | { id: number; type: "exit" | "close"; code: number | null; signal: NodeJS.Signals | null }

// Plain JavaScript in a string, so that it needs no file of its own beside the bundle.
const CODE = `
const { spawn } = require("child_process")
const { parentPort } = require("worker_threads")
const running = new Map()
const start = ({ id, cmd, args, cwd, env }) => {
  const post = (type, rest, transfer) => parentPort.postMessage({ id, type, ...rest }, transfer)
  const fail = (e) => post("error", { error: { message: e.message, code: e.code, errno: e.errno, syscall: e.syscall, path: e.path } })
  let child
  try {
    child = spawn(cmd, args, { cwd, env, stdio: "pipe", windowsHide: true })
  } catch (error) {
    fail(error)
    post("close", { code: -1, signal: null })
    return
  }
  running.set(id, child)
  for (const name of ["stdout", "stderr"]) child[name].on("data", (data) => {
    const chunk = new Uint8Array(data)
    post(name, { chunk }, [chunk.buffer])
  })
  // A process that ends before it has read its input: its exit code says what happened.
  child.stdin.on("error", () => {})
  child.on("spawn", () => post("spawn", { pid: child.pid }))
  child.on("error", fail)
  child.on("exit", (code, signal) => post("exit", { code, signal }))
  child.on("close", (code, signal) => {
    running.delete(id)
    post("close", { code, signal })
  })
}
parentPort.on("message", (message) => {
  if (message.type === "start") return start(message)
  const child = running.get(message.id)
  if (!child) return
  if (message.type === "kill") child.kill(message.signal)
  if (message.type === "write") child.stdin.write(message.chunk)
  if (message.type === "end") child.stdin.end()
})
`

class Child extends EventEmitter {
  pid: number | undefined
  killed = false
  exitCode: number | null = null
  signalCode: NodeJS.Signals | null = null
  readonly stdout = new Readable({ read() {} })
  readonly stderr = new Readable({ read() {} })
  readonly stdin: Writable
  private over = false

  constructor(private readonly post: (message: object) => void) {
    super()
    this.stdin = new Writable({
      write: (chunk: Buffer, _encoding, done) => {
        post({ type: "write", chunk: new Uint8Array(chunk) })
        done()
      },
      final: (done) => {
        post({ type: "end" })
        done()
      },
    })
  }

  kill(signal: NodeJS.Signals = "SIGTERM"): boolean {
    if (this.over) return false
    this.killed = true
    this.post({ type: "kill", signal })
    return true
  }

  receive(message: Message): void {
    if (message.type === "spawn") {
      this.pid = message.pid
      this.emit("spawn")
      return
    }
    if (message.type === "stdout" || message.type === "stderr") {
      this[message.type].push(Buffer.from(message.chunk.buffer, message.chunk.byteOffset, message.chunk.byteLength))
      return
    }
    if (message.type === "error") {
      const { message: text, ...rest } = message.error
      this.emit("error", Object.assign(new Error(text), rest))
      return
    }
    this.over = true
    this.exitCode = message.code
    this.signalCode = message.signal
    if (message.type === "exit") {
      this.emit("exit", message.code, message.signal)
      return
    }
    this.close(message.code, message.signal)
  }

  /** "close" comes after the last of the output, as with a real process. */
  private close(code: number | null, signal: NodeJS.Signals | null) {
    const open = new Set([this.stdout, this.stderr].filter((stream) => !stream.destroyed))
    const done = () => {
      if (open.size === 0) this.emit("close", code, signal)
    }
    for (const stream of open) {
      stream.once("close", () => {
        open.delete(stream)
        done()
      })
      stream.push(null)
      // Output that nobody reads must not keep the process open.
      if (stream.readableFlowing === null) stream.resume()
    }
    done()
  }
}

const children = new Map<number, Child>()
const state: { worker?: Worker; next: number } = { next: 0 }

function lose(worker: Worker, reason: string) {
  if (state.worker !== worker) return
  state.worker = undefined
  for (const [id, child] of [...children]) {
    children.delete(id)
    child.receive({ id, type: "error", error: { message: reason } })
    child.receive({ id, type: "close", code: -1, signal: null })
  }
}

function connect(): Worker {
  if (state.worker) return state.worker
  const worker = new Worker(CODE, { eval: true })
  const deliver = (message: Message) => {
    const child = children.get(message.id)
    if (message.type === "close") children.delete(message.id)
    // Keeps the program open only while something runs.
    if (children.size === 0) worker.unref()
    child?.receive(message)
  }
  // Not inside the message event: Bun's `expect().rejects` runs the event loop within its caller, and a worker's
  // messages don't arrive while one of them is still being handled. Immediates keep their order.
  worker.on("message", (message: Message) => setImmediate(deliver, message))
  worker.on("error", (error) => lose(worker, `The process thread failed: ${error.message}`))
  worker.on("exit", () => lose(worker, "The process thread ended."))
  state.worker = worker
  return worker
}

/** `child_process.spawn` with piped stdio, without holding up the caller's thread. Only `cwd` and `env` are used. */
export function spawn(cmd: string, args: readonly string[] = [], options: SpawnOptions = {}): ChildProcess {
  const worker = connect()
  const id = state.next++
  const child = new Child((message) => worker.postMessage({ id, ...message }))
  children.set(id, child)
  worker.ref()
  const cwd = options.cwd === undefined ? undefined : String(options.cwd)
  worker.postMessage({ id, type: "start", cmd, args: [...args], cwd, env: { ...(options.env ?? process.env) } })
  return child as unknown as ChildProcess
}
