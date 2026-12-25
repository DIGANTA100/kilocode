// kilocode_change - new file (CannonBolt AG-025): a project's permission rules on top of the user's own
import type { ConfigPermissionV1 } from "@opencode-ai/core/v1/config/permission"
import { Wildcard } from "@opencode-ai/core/util/wildcard"
import { PermissionLevel } from "./level"

/**
 * Puts a project's permission rules on top of the user's rules for all projects.
 *
 * Within one tool, `*` is the level and every other pattern is an exception to it. The project's rules
 * come last, so they win, with two limits, because a project's rules can arrive with a cloned repository:
 *
 * - A pattern the user denied for all projects stays denied.
 * - A project's level never lifts the user's exceptions; `ask` and `deny` tighten them.
 *
 * Merging the two objects key by key gets both wrong: a project's `"bash": "allow"` replaces every bash
 * rule the user has, and `{ "*": "allow" }` lands after the user's `"rm *": "deny"` and undoes it.
 */
export namespace ProjectRules {
  type Info = ConfigPermissionV1.Info
  type Action = ConfigPermissionV1.Action
  type Rules = Record<string, Action>
  /** Which scope last set each tool's patterns, as `Config.permission_origins` records it. */
  type Origins = Record<string, Record<string, "global" | "local">> | undefined

  const rules = (rule: unknown): Rules => {
    if (typeof rule === "string") return { "*": rule as Action }
    return rule && typeof rule === "object" ? { ...(rule as Rules) } : {}
  }
  const wild = (tool: string) => tool.includes("*")

  /** One tool: the user's rules, then the project's, then what the user denied. */
  function tool(user: Rules, project: Rules, held: (pattern: string) => boolean): Rules {
    const base = PermissionLevel.split(Object.entries(user))
    const own = PermissionLevel.split(Object.entries(project))
    const level = own.level ?? base.level
    const mine = base.exceptions
    const stopped = mine.filter(([pattern, action]) => action === "deny" && held(pattern)).map(([pattern]) => pattern)
    const first = mine.findIndex(([pattern]) => stopped.includes(pattern))
    const out = new Map<string, Action>()
    if (level) out.set("*", level)

    const tighter = (action: Action) =>
      (own.level === "deny" && action !== "deny") || (own.level === "ask" && action === "allow")
    const kept = mine.filter(([, action]) => !tighter(action))
    for (const [pattern, action] of kept) out.set(pattern, action)
    for (const [pattern, action] of own.exceptions) {
      out.delete(pattern)
      out.set(pattern, action)
    }

    // The denied patterns go last, with the exceptions the user made to them.
    for (const [pattern, action] of mine.slice(Math.max(first, 0))) {
      const denied = stopped.includes(pattern)
      const exception =
        !denied && kept.some(([item]) => item === pattern) && stopped.some((item) => Wildcard.match(pattern, item))
      if (!denied && (!exception || project[pattern])) continue
      out.delete(pattern)
      out.set(pattern, action)
    }
    return Object.fromEntries(out)
  }

  /** A project's rule for many tools (`"*": "allow"`) becomes the level of each tool it covers. */
  function spread(user: Info, project: Info) {
    const out: Record<string, Rules> = {}
    for (const [name, rule] of Object.entries(project)) {
      if (rule === null || rule === undefined) continue
      const own = rules(rule)
      const level = own["*"]
      if (wild(name) && level) {
        // It comes after these in the file, so it replaces them.
        for (const earlier of Object.keys(out)) if (Wildcard.match(earlier, name)) out[earlier] = { "*": level }
        for (const known of Object.keys(user)) {
          if (known !== name && Wildcard.match(known, name)) out[known] = { "*": level }
        }
      }
      out[name] = out[name] ? { ...out[name], ...own } : own
    }
    return out
  }

  /** Whether the user denied exactly this pattern for all projects. */
  export function holds(
    user: Info | undefined,
    scopes: Record<string, "global" | "local">,
    name: string,
    pattern: string,
  ) {
    return pattern !== "*" && scopes[pattern] !== "local" && rules(user?.[name])[pattern] === "deny"
  }

  export function merge(user: Info | undefined, project: Info, origins: Origins): Info {
    if (!user) return project
    const added = spread(user, project)
    const out: Array<[string, Rules]> = Object.entries(user)
      .filter(([, rule]) => rule !== null && rule !== undefined)
      .map(([name, rule]) => [
        name,
        added[name]
          ? tool(rules(rule), added[name], (pattern) => holds(user, origins?.[name] ?? {}, name, pattern))
          : rules(rule),
      ])
    for (const [name, own] of Object.entries(added)) {
      if (out.some(([item]) => item === name)) continue
      // A rule for many tools goes before the tools it covers: their own rules are more exact.
      const at = wild(name) ? out.findIndex(([item]) => Wildcard.match(item, name)) : -1
      out.splice(at < 0 ? out.length : at, 0, [name, own])
    }
    // `"webfetch": "deny"` stays as short as it was written: some tools only take a level.
    return Object.fromEntries(
      out.map(([name, own]) => {
        const keys = Object.keys(own)
        return [name, keys.length === 1 && keys[0] === "*" ? own["*"] : own]
      }),
    ) as Info
  }
}
