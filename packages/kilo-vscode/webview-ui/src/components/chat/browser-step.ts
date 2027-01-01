// kilocode_change - new file (CannonBolt AG-022): what the agent does in its browser, in words.

const MAX = 200
const MAX_ELEMENT = 120

/** `button "Delete account"`, which only the approval prompt knows. The page writes it, so a long name is cut. */
function target(input: Record<string, unknown>, word = ""): string {
  if (typeof input.element !== "string" || !input.element) return ""
  const name = input.element.length > MAX_ELEMENT ? `${input.element.slice(0, MAX_ELEMENT)}…` : input.element
  return ` ${word}${name}`
}

/**
 * One step of the agent in its browser, such as `Click`, `Type "hello"` or `Press Enter`. The approval prompt and the
 * session show the same words. Undefined when the step is unknown. The text is the model's: escape it where it is shown.
 */
export function browserStep(action: unknown, input: Record<string, unknown> = {}): string | undefined {
  if (action === "open") return "Open"
  if (action === "look") return "Look"
  if (action === "click") return `Click${target(input)}`
  if (action === "scroll") return input.direction === "up" ? "Scroll up" : "Scroll down"
  if (action === "press")
    return typeof input.key === "string" ? `Press ${input.key}${target(input, "in ")}` : "Press a key"
  if (action !== "type") return undefined
  const into = target(input, "in ")
  if (typeof input.text !== "string") return `Type${into}`
  if (input.text.length <= MAX) return `Type "${input.text}"${into}`
  return `Type "${input.text.slice(0, MAX)}…" (${input.text.length} characters)${into}`
}
