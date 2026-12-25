// kilocode_change - new file (CannonBolt AG-025): a tool's level (`*`) and the exceptions to it
import type { ConfigPermissionV1 } from "@opencode-ai/core/v1/config/permission"

/**
 * One tool's rules are read top to bottom and the last match wins, so where `*` stands matters. Settings
 * shows `*` as the tool's level and the other patterns as exceptions, but it used to append `*` to the
 * file: a level of "Allow" chosen after denying `rm *` came last and allowed `rm *` again.
 *
 * So a level may tighten the patterns above it, as a closing `"*": "deny"` is meant to, but never loosens
 * them. And a level that is new to a file is written first.
 */
export namespace PermissionLevel {
  type Entry = [pattern: string, action: ConfigPermissionV1.Action]
  const STRICT = { allow: 0, ask: 1, deny: 2 }

  /** The patterns above `*` that it replaces, `*` itself, and the patterns that are exceptions to it. */
  export function split(entries: readonly Entry[]) {
    const list = entries.filter(([, action]) => action !== null)
    const at = list.findIndex(([pattern]) => pattern === "*")
    const level = at < 0 ? undefined : list[at][1]
    if (!level) return { replaced: [], level: undefined, exceptions: list }
    const holds = ([, action]: Entry) => !!action && STRICT[action] > STRICT[level]
    const above = list.slice(0, at)
    return {
      replaced: above.filter((entry) => !holds(entry)),
      level,
      exceptions: [...above.filter(holds), ...list.slice(at + 1)],
    }
  }

  /** The same rules in the order that decides them. */
  export function order(entries: readonly Entry[]): Entry[] {
    const { replaced, level, exceptions } = split(entries)
    return [...replaced, ...(level ? [["*", level] as Entry] : []), ...exceptions]
  }

  /** Where jsonc-parser puts a new key: a tool's level goes in front of its exceptions. */
  export function insertion(path: readonly (string | number)[]) {
    return path.at(-1) === "*" && path.at(-3) === "permission" ? { getInsertionIndex: () => 0 } : {}
  }
}
