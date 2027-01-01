export * as PermissionV1 from "./permission"

import { Schema } from "effect"
export * from "@opencode-ai/schema/permission-v1"
import { ID } from "@opencode-ai/schema/permission-v1"

export class RejectedError extends Schema.TaggedErrorClass<RejectedError>()("PermissionRejectedError", {}) {
  override get message() {
    return "The user rejected permission to use this specific tool call."
  }
}

export class CorrectedError extends Schema.TaggedErrorClass<CorrectedError>()("PermissionCorrectedError", {
  feedback: Schema.String,
}) {
  override get message() {
    return `The user rejected permission to use this specific tool call with the following feedback: ${this.feedback}`
  }
}

// kilocode_change start - CannonBolt: the rules in words, because the user reads a refusal in the chat too
/** "edit is not allowed, except for “plans/*.md”", from one rule or a list in which the last match wins. */
function rulesText(ruleset: unknown): string {
  type Loose = { permission?: string; pattern?: string; action?: string }
  const rules = (Array.isArray(ruleset) ? ruleset : [ruleset]).filter(
    (rule: Loose | undefined) => rule?.action,
  ) as Loose[]
  const tool = rules.findLast((rule) => rule.permission && rule.permission !== "*")?.permission ?? "this tool"
  // A rule for everything overrides the ones before it.
  const all = rules.findLastIndex((rule) => !rule.pattern || rule.pattern === "*")
  const denied = rules[all]?.action === "deny"
  const patterns = rules
    .slice(all + 1)
    .filter((rule) => (rule.action === "deny") !== denied)
    .map((rule) => `“${rule.pattern}”`)
    .join(", ")
  if (denied) return `${tool} is not allowed${patterns ? `, except for ${patterns}` : ""}`
  return patterns ? `${tool} is not allowed for ${patterns}` : ""
}
// kilocode_change end

export class DeniedError extends Schema.TaggedErrorClass<DeniedError>()("PermissionDeniedError", {
  ruleset: Schema.Any,
  reason: Schema.optional(Schema.String), // kilocode_change - SC-010: why the command is never run, whatever the rules say
}) {
  override get message() {
    // kilocode_change start - SC-010: no rule is involved, so don't send the model looking for one. The user reads this too
    if (this.reason)
      return `CannonBolt blocked this command: ${this.reason}. No permission rule or auto-approve setting can allow it, so the agent must not retry it or do the same thing another way. If it's really wanted, the user can run it in a terminal.`
    // kilocode_change end
    // kilocode_change start - CannonBolt: words instead of JSON
    const rules = rulesText(this.ruleset)
    return `The user has specified a rule which prevents you from using this specific tool call${rules ? `: ${rules}` : ""}.`
    // kilocode_change end
  }
}

export class NotFoundError extends Schema.TaggedErrorClass<NotFoundError>()("Permission.NotFoundError", {
  requestID: ID,
}) {}

export type Error = DeniedError | RejectedError | CorrectedError
