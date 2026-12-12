// kilocode_change - new file (CannonBolt AG-016): inline edit and quick ask on selected code.
//
// The editor sends the selected code, a bounded slice of the code around it and the user's request.
// "edit" returns only the code that replaces the selection, which the editor applies in place and
// the user then accepts or rejects; "ask" returns a short Markdown answer about the selection. Like
// enhance-prompt it is a single model call with no agent identity, tools or plugins, but it uses
// the user's default model rather than the small one: an edit has to compile.
import { generateText } from "ai"
import { randomUUID } from "crypto"
import { mergeDeep } from "remeda"
import { Provider } from "@/provider/provider"
import { ProviderTransform } from "@/provider/transform"
import { AppRuntime } from "@/effect/app-runtime"
import { Effect } from "effect"
import * as Log from "@opencode-ai/core/util/log"
import { opencodeSessionHeaders } from "@/kilocode/provider/opencode-session-headers"

const log = Log.create({ service: "inline-edit" })

export type InlineEditMode = "edit" | "ask"

export interface InlineEditRequest {
  mode: InlineEditMode
  instruction: string
  /** The code the request is about. Empty for an edit at the cursor: the reply is inserted there. */
  selection: string
  /** Code just before and after the selection, as context only. */
  before?: string
  after?: string
  /** Editor language id, such as "typescript". */
  language?: string
  /** File path relative to the workspace, shown to the model for context. */
  path?: string
}

/** Longest reply waited for before giving up. */
export const TIMEOUT_MS = 60_000

export const EDIT_INSTRUCTION = [
  "You edit code in the user's editor.",
  "The user message holds the code before the selection, the SELECTION and the code after it, followed by the user's request.",
  "Return only the code that replaces the SELECTION, written so it fits between the code before and after it.",
  "Keep the selection's indentation, style and line endings, and leave the code outside the selection alone.",
  "If the selection is empty, return the code to insert at the cursor.",
  "Do not include explanations, comments about the change, the surrounding code, or markdown fences.",
].join(" ")

export const ASK_INSTRUCTION = [
  "You answer questions about code in the user's editor.",
  "The user message holds the code before the selection, the SELECTION and the code after it, followed by the user's question.",
  "Answer the question about the SELECTION briefly and concretely, in Markdown.",
  "Do not rewrite the whole selection unless the question asks for it.",
].join(" ")

function fence(code: string) {
  // A fence longer than any run of backticks in the code, so the code cannot close it early.
  const longest = Math.max(2, ...(code.match(/`+/g) ?? []).map((run) => run.length))
  return "`".repeat(longest + 1)
}

function block(label: string, code: string, language = "") {
  const f = fence(code)
  return `${label}:\n${f}${language}\n${code}\n${f}`
}

/** The single user message sent to the model. */
export function buildUserMessage(request: InlineEditRequest) {
  const language = request.language ?? ""
  const parts = [
    request.path ? `File: ${request.path}` : undefined,
    block("Code before the selection", request.before ?? "", language),
    block("SELECTION", request.selection, language),
    block("Code after the selection", request.after ?? "", language),
    request.mode === "edit" ? `Request: ${request.instruction}` : `Question: ${request.instruction}`,
  ]
  return parts.filter((part): part is string => part !== undefined).join("\n\n")
}

const FENCE_LINE = /^\s*(`{3,})(.*)$/

/**
 * The fenced code blocks of a Markdown reply, in order. A closing fence is a line of at least as
 * many backticks and nothing else; a block the reply never closed runs to its end.
 */
export function codeBlocks(text: string) {
  const blocks: string[] = []
  let open: { ticks: number; lines: string[] } | undefined
  for (const line of text.split("\n")) {
    const fence = line.match(FENCE_LINE)
    if (!open) {
      if (fence) open = { ticks: fence[1].length, lines: [] }
      continue
    }
    if (fence && fence[1].length >= open.ticks && fence[2].trim() === "") {
      blocks.push(open.lines.join("\n"))
      open = undefined
      continue
    }
    open.lines.push(line)
  }
  if (open) blocks.push(open.lines.join("\n"))
  return blocks
}

/**
 * The replacement code from an edit reply, the selection's leading and trailing line breaks
 * matched, and its line endings used. Models are told to send bare code, but some wrap it in a
 * fence, or quote the selection, explain, and give the new code in a later block: the last code
 * block is the edit. When the selection itself has fence lines (a Markdown file), they are part of
 * the code, and only a single fence around the whole reply is removed.
 */
export function cleanEdit(reply: string, selection: string) {
  let text = reply.replace(/\r\n/g, "\n")
  const plain = selection.replace(/\r\n/g, "\n")
  if (!plain.split("\n").some((line) => FENCE_LINE.test(line))) {
    const blocks = codeBlocks(text)
    if (blocks.length > 0) text = blocks[blocks.length - 1]
  } else {
    const whole = text.match(/^\s*(`{3,})[^\n`]*\n([\s\S]*)\n\1\s*$/)
    if (whole && codeBlocks(text).length === 1) text = whole[2]
  }
  text = text.replace(/^\n+/, "").replace(/\s+$/, "")
  if (plain.startsWith("\n")) text = "\n" + text
  if (plain.endsWith("\n")) text += "\n"
  return selection.includes("\r\n") ? text.replace(/\n/g, "\r\n") : text
}

export async function inlineEdit(request: InlineEditRequest): Promise<string> {
  log.info("request", { mode: request.mode, selection: request.selection.length })

  const resolved = await AppRuntime.runPromise(
    Provider.Service.use((svc) =>
      Effect.gen(function* () {
        const ref = yield* svc.defaultModel()
        const model = yield* svc.getModel(ref.providerID, ref.modelID)
        const language = yield* svc.getLanguage(model)
        return { model, language }
      }),
    ),
  )

  // A standalone request, not part of a conversation; a fresh ID per call still satisfies the
  // opencode API's "stable per-conversation ID" requirement.
  const sessionID = randomUUID()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const result = await generateText({
      model: resolved.language,
      temperature: resolved.model.capabilities.temperature ? 0.2 : undefined,
      providerOptions: ProviderTransform.providerOptions(
        resolved.model,
        mergeDeep(ProviderTransform.options({ model: resolved.model, sessionID }), resolved.model.options),
      ),
      maxRetries: 2,
      abortSignal: controller.signal,
      system: request.mode === "edit" ? EDIT_INSTRUCTION : ASK_INSTRUCTION,
      headers: opencodeSessionHeaders({ providerID: resolved.model.providerID, sessionID }),
      messages: [{ role: "user" as const, content: buildUserMessage(request) }],
    })
    log.info("answered", { mode: request.mode, length: result.text.length })
    return request.mode === "edit" ? cleanEdit(result.text, request.selection) : result.text.trim()
  } catch (error) {
    if (controller.signal.aborted) throw new Error(`No answer from the model within ${TIMEOUT_MS / 1000} seconds`)
    throw error
  } finally {
    clearTimeout(timer)
  }
}
