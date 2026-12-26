// kilocode_change - new file (CannonBolt AG-022): what the agent does in its browser, in words.

const MAX = 200

/**
 * One step of the agent in its browser, such as `Click`, `Type "hello"` or `Press Enter`. The approval prompt and the
 * session show the same words. Undefined when the step is unknown. The text is the model's: escape it where it is shown.
 */
export function browserStep(action: unknown, input: Record<string, unknown> = {}): string | undefined {
  if (action === "open") return "Open"
  if (action === "look") return "Look"
  if (action === "click") return "Click"
  if (action === "scroll") return input.direction === "up" ? "Scroll up" : "Scroll down"
  if (action === "press") return typeof input.key === "string" ? `Press ${input.key}` : "Press a key"
  if (action !== "type") return undefined
  if (typeof input.text !== "string") return "Type"
  if (input.text.length <= MAX) return `Type "${input.text}"`
  return `Type "${input.text.slice(0, MAX)}…" (${input.text.length} characters)`
}
