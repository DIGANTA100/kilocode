// kilocode_change - new file (CannonBolt AG-016): the inline edit prompt and reply cleanup.
import { describe, it, expect } from "bun:test"
import { ASK_INSTRUCTION, buildUserMessage, cleanEdit, EDIT_INSTRUCTION } from "../../src/kilocode/inline-edit"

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
})
