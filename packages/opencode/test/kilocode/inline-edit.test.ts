// kilocode_change - new file (CannonBolt AG-016): the inline edit prompt and reply cleanup.
import { describe, it, expect } from "bun:test"
import { MockLanguageModelV3 } from "ai/test"
import { ProviderV2 } from "@opencode-ai/core/provider"
import { ModelV2 } from "@opencode-ai/core/model"
import type { Provider } from "../../src/provider/provider"
import {
  ASK_INSTRUCTION,
  buildUserMessage,
  cleanEdit,
  EDIT_INSTRUCTION,
  inlineEdit,
  type InlineEditOptions,
} from "../../src/kilocode/inline-edit"

const model: Provider.Model = {
  id: ModelV2.ID.make("test-model"),
  providerID: ProviderV2.ID.make("test"),
  api: { id: "test-model", url: "https://example.com", npm: "@ai-sdk/openai-compatible" },
  name: "test-model",
  family: "test",
  capabilities: {
    temperature: true,
    reasoning: false,
    attachment: false,
    toolcall: true,
    input: { text: true, audio: false, image: false, video: false, pdf: false },
    output: { text: true, audio: false, image: false, video: false, pdf: false },
    interleaved: false,
  },
  cost: { input: 0, output: 0, cache: { read: 0, write: 0 } },
  limit: { context: 128_000, output: 4096 },
  status: "active",
  options: {},
  headers: {},
  release_date: "2026-01-01",
}

const answer = (text: string) => ({
  content: [{ type: "text" as const, text }],
  finishReason: { unified: "stop" as const, raw: "stop" },
  usage: {
    inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 1, text: 1, reasoning: 0 },
  },
  warnings: [],
})

/** A resolver that hands back the test model wrapped around the given mock. */
const resolveTo =
  (language: MockLanguageModelV3, delayMs = 0): NonNullable<InlineEditOptions["resolve"]> =>
  async () => {
    if (delayMs > 0) await new Promise((done) => setTimeout(done, delayMs))
    return { model, language } as Awaited<ReturnType<NonNullable<InlineEditOptions["resolve"]>>>
  }

const request = { mode: "edit" as const, instruction: "rename x to count", selection: "let x = 0" }

describe("inline-edit", () => {
  describe("instructions", () => {
    it("asks an edit for only the replacement code", () => {
      expect(EDIT_INSTRUCTION).toContain("Return only the code that replaces the SELECTION")
      expect(EDIT_INSTRUCTION).toContain("markdown fences")
    })

    it("asks a question for an answer, not a rewrite", () => {
      expect(ASK_INSTRUCTION).toContain("Answer the question about the SELECTION")
      expect(ASK_INSTRUCTION).toContain("Do not rewrite the whole selection")
    })
  })

  describe("buildUserMessage", () => {
    it("labels the context, the selection and the request", () => {
      const message = buildUserMessage({
        mode: "edit",
        instruction: "rename x to count",
        selection: "let x = 0",
        before: "function f() {",
        after: "}",
        language: "typescript",
        path: "src/f.ts",
      })
      expect(message).toBe(
        [
          "File: src/f.ts",
          "Code before the selection:\n```typescript\nfunction f() {\n```",
          "SELECTION:\n```typescript\nlet x = 0\n```",
          "Code after the selection:\n```typescript\n}\n```",
          "Request: rename x to count",
        ].join("\n\n"),
      )
    })

    it("calls an ask a question and leaves out a missing path", () => {
      const message = buildUserMessage({ mode: "ask", instruction: "what does this do?", selection: "f()" })
      expect(message.startsWith("Code before the selection:")).toBe(true)
      expect(message.endsWith("Question: what does this do?")).toBe(true)
    })

    it("fences code that contains backticks with a longer fence", () => {
      const message = buildUserMessage({ mode: "edit", instruction: "tidy", selection: "const s = ```x```" })
      expect(message).toContain("SELECTION:\n````\nconst s = ```x```\n````")
    })
  })

  describe("cleanEdit", () => {
    it("removes one surrounding fence", () => {
      expect(cleanEdit("```ts\nlet count = 0\n```", "let x = 0")).toBe("let count = 0")
    })

    it("keeps fences inside the code", () => {
      const code = 'const doc = "```"\nlet y = 1'
      expect(cleanEdit(code, "a")).toBe(code)
    })

    // A reply seen in the dev runtime (2026-12-12): the model quoted the selection, explained, then
    // gave the new code in a second block. Only the new code may land in the file.
    it("takes the last code block from a reply with prose around its blocks", () => {
      const reply = [
        "```javascript",
        "// The extension host learns about focus changes asynchronously.",
        "```",
        "",
        "To make this comment shorter, you can replace it with:",
        "",
        "```javascript",
        "// Focus changes arrive late; wait before reading the group.",
        "```",
      ].join("\n")
      expect(cleanEdit(reply, "// The extension host learns about focus changes asynchronously.")).toBe(
        "// Focus changes arrive late; wait before reading the group.",
      )
    })

    it("takes the code from a block the reply never closed", () => {
      expect(cleanEdit("Here you go:\n\n```ts\nlet count = 0\n", "let x = 0")).toBe("let count = 0")
    })

    // A second reply seen in the dev runtime (2026-12-12): asked to change one line of a CRLF file
    // (selected from its first character, after the indentation), the model sent the whole function.
    it("drops the lines a reply repeats from around the selection, and the indentation already there", () => {
      const before = "function total(items) {\r\n  let sum = 0\r\n  "
      const selection = "for (const item of items) sum += item.price"
      const after = "\r\n  return sum\r\n}\r\n"
      const reply = [
        "```javascript",
        "function total(items) {",
        "  let sum = 0",
        "  for (const item of items) {",
        "    if (item.price) sum += item.price",
        "  }",
        "",
        "  return sum",
        "}",
        "```",
      ].join("\n")
      expect(cleanEdit(reply, selection, { before, after })).toBe(
        // One line was selected, so the reply has LF breaks; the editor writes them as the file's.
        "for (const item of items) {\n    if (item.price) sum += item.price\n  }",
      )
    })

    it("keeps a reply that is nothing but a line from around the selection", () => {
      // "Repeat the line above" at an empty selection: removing the repeat would leave nothing.
      expect(cleanEdit("  let sum = 0\n", "", { before: "  let sum = 0\n", after: "  return sum\n" })).toBe(
        "  let sum = 0",
      )
    })

    it("drops only lines that touch the selection", () => {
      // a() is in the code before, but not the line just above the selection: it is new code.
      const context = { before: "a()\nb()\n", after: "c()\nd()\n" }
      expect(cleanEdit("a()\nx()\nd()", "y()\n", context)).toBe("a()\nx()\nd()\n")
      expect(cleanEdit("b()\nx()\nc()", "y()\n", context)).toBe("x()\n")
    })

    it("keeps fence lines that belong to the code when the selection has them too", () => {
      const markdown = "Intro\n\n```sh\nnpm test\n```"
      expect(cleanEdit(markdown, "Intro\n\n```sh\nbun test\n```")).toBe(markdown)
    })

    it("matches the selection's trailing line break", () => {
      expect(cleanEdit("a()\n\n", "b()")).toBe("a()")
      expect(cleanEdit("a()", "b()\n")).toBe("a()\n")
    })

    it("matches the selection's leading line break", () => {
      expect(cleanEdit("\n\na()", "b()")).toBe("a()")
      expect(cleanEdit("a()", "\nb()")).toBe("\na()")
    })

    it("keeps the first line's indentation", () => {
      expect(cleanEdit("    return 1\n", "    return 0")).toBe("    return 1")
    })

    it("uses the selection's line endings", () => {
      expect(cleanEdit("a()\nb()", "x()\r\ny()\r\n")).toBe("a()\r\nb()\r\n")
      expect(cleanEdit("a()\r\nb()", "x()\ny()")).toBe("a()\nb()")
    })
  })

  describe("inlineEdit", () => {
    // Seen in the dev runtime (2026-12-12): the first request after the engine started stalled while
    // the default model was resolved, before the timer started, and never answered or failed.
    it("gives up when resolving the model stalls", async () => {
      const started = Date.now()
      await expect(inlineEdit(request, { resolve: () => new Promise(() => {}), timeoutMs: 50 })).rejects.toThrow(
        "No answer from the model within 0.05 seconds",
      )
      expect(Date.now() - started).toBeLessThan(2_000)
    })

    it("counts resolving the model and the reply against one budget", async () => {
      // Neither step alone is over the limit; together they are.
      const language = new MockLanguageModelV3({
        doGenerate: async ({ abortSignal }) => {
          await new Promise((done) => setTimeout(done, 120))
          abortSignal?.throwIfAborted()
          return answer("let count = 0")
        },
      })
      await expect(inlineEdit(request, { resolve: resolveTo(language, 120), timeoutMs: 200 })).rejects.toThrow(
        "No answer from the model within 0.2 seconds",
      )
    })

    it("passes on a failure to resolve the model as it is", async () => {
      const resolve = () => Promise.reject(new Error("No default model"))
      await expect(inlineEdit(request, { resolve, timeoutMs: 1_000 })).rejects.toThrow("No default model")
    })

    it("sends the edit prompt and returns the cleaned replacement", async () => {
      const language = new MockLanguageModelV3({ doGenerate: answer("```ts\nlet count = 0\n```") })
      expect(await inlineEdit(request, { resolve: resolveTo(language), timeoutMs: 1_000 })).toBe("let count = 0")
      const call = language.doGenerateCalls[0]
      expect(call.prompt[0]).toEqual({ role: "system", content: EDIT_INSTRUCTION })
      expect(JSON.stringify(call.prompt[1])).toContain("Request: rename x to count")
    })

    it("returns an answer to a question as Markdown", async () => {
      const language = new MockLanguageModelV3({ doGenerate: answer("  It sets `x` to 0.\n") })
      const ask = { mode: "ask" as const, instruction: "what does this do?", selection: "let x = 0" }
      expect(await inlineEdit(ask, { resolve: resolveTo(language), timeoutMs: 1_000 })).toBe("It sets `x` to 0.")
      expect(language.doGenerateCalls[0].prompt[0]).toEqual({ role: "system", content: ASK_INSTRUCTION })
    })
  })
})
