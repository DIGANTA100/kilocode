// kilocode_change - new file (CannonBolt AG-023): spec-first mode. The `spec` agent writes three files in
// .cannonbolt/specs/<name>/; plan_exit checks them and Plan mode's follow-up starts the implementation.
import path from "path"
import { containsPath, type InstanceContext } from "@/project/instance-context"
import type { Todo } from "@/session/todo"
import { Filesystem } from "@/util/filesystem"

export namespace KiloSpec {
  export const AGENT = "spec"
  export const FILES = ["requirements.md", "design.md", "tasks.md"] as const
  const PARENT = [".cannonbolt", "specs"]

  /** The only files the spec agent may write, in the project or in a folder below its root. */
  export function edits() {
    const files = FILES.map((file) => path.join(...PARENT, "*", file)).flatMap((file) => [file, path.join("*", file)])
    return { "*": "deny" as const, ...Object.fromEntries(files.map((file) => [file, "allow" as const])) }
  }

  /** The spec folder a file belongs to. */
  export function folder(file: string | undefined) {
    if (!file) return
    const dir = path.dirname(file)
    const parts = dir.split(/[\\/]/)
    if (parts.length < 3 || parts.at(-3) !== PARENT[0] || parts.at(-2) !== PARENT[1]) return
    return dir
  }

  /** The tasks of a task list: its top-level checkboxes, outside code blocks. */
  export function tasks(text: string) {
    let fenced = false
    return text.split(/\r?\n/).flatMap((line) => {
      if (/^\s*(```|~~~)/.test(line)) fenced = !fenced
      const match = fenced ? undefined : /^[-*] \[([ xX])\]\s+(.+?)\s*$/.exec(line)
      return match ? [{ content: match[2].replaceAll("**", ""), done: match[1] !== " " }] : []
    })
  }

  export function todos(text: string): Todo.Info[] {
    return tasks(text).map((task) => ({
      content: task.content,
      status: task.done ? "completed" : "pending",
      priority: "medium",
    }))
  }

  const read = (file: string) => Filesystem.readText(file).catch(() => "")

  export async function load(dir: string) {
    return todos(await read(path.join(dir, "tasks.md")))
  }

  /** What still keeps a spec from being implemented. */
  export async function problems(dir: string) {
    const texts = await Promise.all(FILES.map((file) => read(path.join(dir, file))))
    const empty = FILES.filter((_, i) => !texts[i].trim()).map((file) => `${file} is missing or empty`)
    if (!texts[2].trim() || tasks(texts[2]).length > 0) return empty
    return [...empty, 'tasks.md has no tasks (write each one as a top-level "- [ ] ..." line)']
  }

  /**
   * The finished spec's task list for plan_exit, or undefined when this isn't about a spec.
   * Throws, with what is missing, while the spec is incomplete.
   */
  export async function finish(input: { path?: string; agent?: string; ctx: InstanceContext }) {
    const file = input.path
    const root = input.ctx.worktree === "/" ? input.ctx.directory : input.ctx.worktree
    const dirs = file
      ? [root, input.ctx.directory]
          .flatMap((base) => folder(path.resolve(base, file)) ?? [])
          .filter((dir) => containsPath(dir, input.ctx))
      : []
    if (dirs.length === 0) {
      if (input.agent !== AGENT) return
      throw new Error(`Pass the path of the spec's task list: ${[...PARENT, "<name>", "tasks.md"].join("/")}.`)
    }
    const present = await Promise.all(dirs.map((dir) => Filesystem.isDir(dir)))
    const dir = dirs[Math.max(0, present.indexOf(true))]
    const issues = await problems(dir)
    if (issues.length > 0)
      throw new Error(`The spec is not ready: ${issues.join("; ")}. Finish it, then call plan_exit again.`)
    return path.join(dir, "tasks.md")
  }

  export const REFINE = "Continue refining the spec. Do not implement yet."

  /** What the implementing agent is told. Its to-do list already holds the tasks. */
  export function implement(dir: string) {
    return [
      `Implement the spec in ${dir}. Read requirements.md, design.md and tasks.md there first: they are the source of truth.`,
      "",
      "Work through tasks.md in order, one task at a time. Your to-do list already holds these tasks.",
      "1. Mark the task as in progress in the to-do list.",
      "2. Implement it, then run its check. Don't start the next task while the check fails.",
      '3. Change its "- [ ]" to "- [x]" in tasks.md, and mark it completed in the to-do list.',
      "",
      "If a requirement or the design turns out to be wrong, stop and say so instead of quietly changing it.",
      "When every task is ticked, check the result against each requirement and report which are met.",
    ].join("\n")
  }
}
