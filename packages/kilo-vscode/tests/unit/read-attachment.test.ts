// kilocode_change - new file (CannonBolt): what the composer takes, and how each file is sent
import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import path from "node:path"
import {
  isAttachedFile,
  MAX_FILE_BYTES,
  MAX_TEXT_BYTES,
  readAttachment,
  type ReadFile,
} from "../../webview-ui/src/utils/read-attachment"

const webview = path.resolve(import.meta.dir, "../../webview-ui")
const source = (file: string) => readFileSync(path.join(webview, file), "utf8")

const body = (read: unknown) => {
  const { dataUrl } = read as ReadFile
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64")
}

describe("readAttachment", () => {
  it("keeps the picture types providers take", async () => {
    for (const mime of ["image/png", "image/jpeg", "image/gif", "image/webp"]) {
      const read = await readAttachment(new File([new Uint8Array([1, 0, 2])], "shot", { type: mime }))
      expect(read).toMatchObject({ filename: "shot", mime })
      expect([...body(read)]).toEqual([1, 0, 2])
    }
  })

  it("turns other pictures into PNG, and refuses one that can't be opened", async () => {
    const bmp = new File([new Uint8Array([66, 77, 0])], "scan.bmp", { type: "image/bmp" })
    const read = await readAttachment(bmp, async () => new Uint8Array([9, 9]))
    expect(read).toMatchObject({ filename: "scan.png", mime: "image/png" })
    expect([...body(read)]).toEqual([9, 9])
    expect(await readAttachment(bmp, async () => undefined)).toBe("type")
  })

  it("takes PDF, Word and Excel files by name when the system gives no type", async () => {
    const mimes: Record<string, string> = {
      "a.PDF": "application/pdf",
      "a.docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "a.xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "a.ods": "application/vnd.oasis.opendocument.spreadsheet",
    }
    for (const [name, mime] of Object.entries(mimes))
      expect(await readAttachment(new File([new Uint8Array([80, 75, 0])], name))).toMatchObject({
        filename: name,
        mime,
      })
  })

  it("sends any text file as text, whatever its name, SVG and UTF-16 included", async () => {
    const text = async (data: BlobPart, name: string, type = "") => {
      const read = await readAttachment(new File([data], name, { type }))
      expect(read).toMatchObject({ mime: "text/plain", filename: name })
      return body(read).toString("utf8")
    }
    expect(await text("héllo — naïve\n", "Makefile")).toBe("héllo — naïve\n")
    expect(await text("<svg/>", "icon.svg", "image/svg+xml")).toBe("<svg/>")
    expect(await text(Buffer.from("﻿PS log", "utf16le"), "log.txt")).toBe("PS log")
  })

  it("says why a file is refused", async () => {
    expect(await readAttachment(new File([new Uint8Array([0, 1, 2])], "app.exe"))).toBe("type")
    expect(await readAttachment(new File([new Uint8Array([0xff, 0xd8, 0xc0])], "odd.bin"))).toBe("type")
    expect(await readAttachment(new File([], "empty.txt"))).toBe("empty")
    expect(await readAttachment(new File(["a".repeat(MAX_TEXT_BYTES + 1)], "big.log"))).toBe("large-text")
    const huge = { name: "huge.pdf", type: "application/pdf", size: MAX_FILE_BYTES + 1 } as File
    expect(await readAttachment(huge)).toBe("large")
    const folder = { name: "src", type: "", size: 0, arrayBuffer: () => Promise.reject(new Error("folder")) }
    expect(await readAttachment(folder as unknown as File)).toBe("unreadable")
  })

  it("tells an attached file from a mention and from hidden context", () => {
    expect(isAttachedFile({ url: "data:text/plain;base64,eA==" })).toBe(true)
    expect(isAttachedFile({ url: "data:text/plain;charset=utf-8,a%3Bbase64,b" })).toBe(false)
    expect(isAttachedFile({ url: "data:application/pdf;base64,eA==", source: {} })).toBe(false)
    expect(isAttachedFile({ url: "file:///a.txt" })).toBe(false)
  })
})

describe("attaching in the composers", () => {
  it("both composers have the button, the list and the message about a refused file", () => {
    for (const file of ["src/components/chat/PromptInput.tsx", "agent-manager/NewWorktreeDialog.tsx"]) {
      const code = source(file)
      expect(code, file).toContain("<AttachButton")
      expect(code, file).toContain("<AttachmentList")
      expect(code, file).toContain("useImageAttachments(useRejectedFiles())")
      expect(code, file).toContain("filename: img.filename }))")
    }
  })

  it("the button stays in view when the composer's actions fold", () => {
    const code = source("src/components/chat/PromptInput.tsx")
    const pinned = code.indexOf('<div class="prompt-input-hint-pinned"')
    expect(pinned).toBeGreaterThan(0)
    expect(code.indexOf("<AttachButton")).toBeGreaterThan(pinned)
  })

  it("a sent document is shown by its name", () => {
    const part = readFileSync(path.resolve(webview, "../../kilo-ui/src/components/message-part.tsx"), "utf8")
    expect(part).toContain('<span data-slot="user-message-attachment-name">{file.filename ?? file.mime}</span>')
  })
})
