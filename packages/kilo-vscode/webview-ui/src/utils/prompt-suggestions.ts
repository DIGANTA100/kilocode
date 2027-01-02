// kilocode_change - new file (CannonBolt): the start screen's suggestions

/** Puts a text in the composer that is on screen. It is never sent by itself. */
export const FILL_PROMPT = "cannonbolt:fillPrompt"

export const SUGGESTIONS = [
  { key: "prompt.suggest.explain", icon: "magnifying-glass" },
  { key: "prompt.suggest.fix", icon: "circle-check" },
  { key: "prompt.suggest.tests", icon: "checklist" },
  { key: "prompt.suggest.review", icon: "branch" },
] as const

/** The composer's text after a suggestion: it takes the place of an untouched one, and never of typed words. */
export function filled(current: string, last: string | undefined, next: string) {
  if (!current.trim() || current === last) return next
  return `${current}${current.endsWith("\n") ? "" : "\n\n"}${next}`
}
