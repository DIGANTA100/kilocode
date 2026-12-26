// kilocode_change - new file (CannonBolt ED-024): what a person sees of a terminal's raw output.

const ESC = "\\u001b"
const string = new RegExp(`${ESC}[\\]PX^_][\\s\\S]*?(?:\\u0007|${ESC}\\\\)`, "g")
const place = new RegExp(`${ESC}\\[[\\d;]*[HfE]`, "g")
const skip = new RegExp(`${ESC}\\[(\\d*)C`, "g")
const control = new RegExp(`${ESC}\\[[0-?]*[ -/]*(?:[@-~]|$)`, "g")
const escape = new RegExp(`${ESC}[ -/]*[0-~]?`, "g")
const erased = new RegExp("[^\\n\\u0008]\\u0008", "g")
const unprintable = new RegExp("[\\u0000-\\u0008\\u000b-\\u001f\\u007f]", "g")

function erase(text: string): string {
  const next = text.replace(erased, "")
  return next === text ? text : erase(next)
}

/** The last text a line showed: a progress bar rewrites its line after each carriage return. */
function shown(line: string): string {
  const parts = line.split("\r").filter((part) => part.trim())
  return (parts.at(-1) ?? "").trimEnd()
}

export function cleanTerminalOutput(raw: string): string {
  const text = raw
    .replace(string, "")
    // Windows' console moves the cursor instead of writing line breaks and runs of spaces.
    .replace(place, "\n")
    .replace(skip, (_, count) => " ".repeat(Math.min(Number(count || 1), 200)))
    .replace(control, "")
    .replace(escape, "")
  return erase(text)
    .split("\n")
    .map(shown)
    .join("\n")
    .replace(unprintable, "")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\n+|\s+$/g, "")
}
