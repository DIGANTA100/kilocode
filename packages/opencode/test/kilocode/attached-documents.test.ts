// kilocode_change - new file (CannonBolt): every model can use an attached PDF, Word or Excel file
import { describe, expect, test } from "bun:test"
import { SessionV1 } from "@opencode-ai/core/v1/session"
import { ModelV2 } from "@opencode-ai/core/model"
import { ProviderV2 } from "@opencode-ai/core/provider"
import { TextReader, Uint8ArrayWriter, ZipWriter } from "@zip.js/zip.js"
import { utils, write } from "xlsx"
import { KiloAttachment } from "../../src/kilocode/session/attachment"
import { KiloPdf } from "../../src/kilocode/session/pdf-text"
import type { Provider } from "../../src/provider/provider"
import { MessageV2 } from "../../src/session/message-v2"

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

function model(pdf: boolean) {
  return {
    id: ModelV2.ID.make("m"),
    providerID: ProviderV2.ID.make("p"),
    api: { id: "m", url: "https://example.com", npm: "@ai-sdk/openai-compatible" },
    name: "M",
    capabilities: {
      attachment: true,
      toolcall: true,
      input: { text: true, audio: false, image: true, video: false, pdf },
      output: { text: true, audio: false, image: false, video: false, pdf: false },
      interleaved: false,
    },
    options: {},
    headers: {},
  } as unknown as Provider.Model
}

/** A PDF with one line of text on each page. */
function makePdf(lines: string[]) {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
  const kids: string[] = []
  for (const line of lines) {
    const content = line ? `BT /F1 18 Tf 40 100 Td (${line}) Tj ET` : ""
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`)
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200000 200] /Contents ${objects.length} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
    )
    kids.push(`${objects.length} 0 R`)
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${kids.length} >>`
  let out = "%PDF-1.4\n"
  const offsets = objects.map((body, i) => {
    const at = out.length
    out += `${i + 1} 0 obj\n${body}\nendobj\n`
    return at
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  out += offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return Buffer.from(out)
}

const dataUrl = (mime: string, data: Uint8Array) => `data:${mime};base64,${Buffer.from(data).toString("base64")}`
const pdfFile = (lines: string[], filename = "invoice.pdf") => ({
  mime: "application/pdf",
  url: dataUrl("application/pdf", makePdf(lines)),
  filename,
})

function user(...parts: object[]): SessionV1.WithParts {
  const base = { sessionID: "ses_1", messageID: "msg_1" }
  return {
    info: { id: "msg_1", sessionID: "ses_1", role: "user", time: { created: 0 } },
    parts: parts.map((part, i) => ({ id: `prt_${i}`, ...base, ...part })),
  } as unknown as SessionV1.WithParts
}

describe("an attached PDF", () => {
  test("reaches a model without PDF input as the text of its pages", async () => {
    const message = user(
      { type: "text", text: "what is the total?" },
      { type: "file", ...pdfFile(["Invoice 42", "Total 99 euro"]) },
    )
    const [sent] = await MessageV2.toModelMessages([message], model(false))
    expect(sent!.content).toEqual([
      { type: "text", text: "what is the total?" },
      {
        type: "text",
        text: 'Text of the PDF file "invoice.pdf":\n[Page 1 of 2]\nInvoice 42\n\n[Page 2 of 2]\nTotal 99 euro',
      },
    ])
  })

  test("reaches a model with PDF input as the file", async () => {
    const [sent] = await MessageV2.toModelMessages([user({ type: "file", ...pdfFile(["Invoice 42"]) })], model(true))
    expect((sent!.content as { type: string; mediaType: string }[])[0]).toMatchObject({
      type: "file",
      mediaType: "application/pdf",
    })
  })

  test("read by the read tool is answered with its text", async () => {
    const info = {
      id: "msg_2",
      sessionID: "ses_1",
      role: "assistant",
      time: { created: 0 },
      providerID: "p",
      modelID: "m",
    }
    const tool = {
      id: "prt_9",
      sessionID: "ses_1",
      messageID: "msg_2",
      type: "tool",
      callID: "call_1",
      tool: "read",
      state: {
        status: "completed",
        input: { filePath: "invoice.pdf" },
        output: "PDF read successfully",
        title: "invoice.pdf",
        metadata: {},
        time: { start: 0, end: 1 },
        attachments: [{ type: "file", ...pdfFile(["Total 99 euro"]) }],
      },
    }
    const messages = [
      user({ type: "text", text: "read it" }),
      { info, parts: [tool] } as unknown as SessionV1.WithParts,
    ]
    const sent = JSON.stringify(await MessageV2.toModelMessages(messages, model(false)))
    expect(sent).toContain("Total 99 euro")
    expect(sent).not.toContain("application/pdf")
  })

  test("without text, damaged or very long says so", async () => {
    const scanned = await KiloPdf.replace(pdfFile([""]), model(false))
    expect(scanned).toContain("only pictures of its pages")
    const damaged = { mime: "application/pdf", url: dataUrl("application/pdf", Buffer.from("%PDF-1.4\nnope")) }
    expect(await KiloPdf.replace(damaged, model(false))).toContain("could not be read")
    const long = await KiloPdf.replace(pdfFile(Array.from({ length: 30 }, () => "x".repeat(8000))), model(false))
    expect(long!.length).toBeLessThan(KiloPdf.MAX_CHARS + 300)
    expect(long).toEndWith("longer than fits in one message.)")
  }, 30_000)
})

describe("an attached Word or Excel file", () => {
  async function docx(text: string) {
    const zip = new ZipWriter(new Uint8ArrayWriter())
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`
    await zip.add(
      "[Content_Types].xml",
      new TextReader(
        `${xml}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="${DOCX}.main+xml"/></Types>`,
      ),
    )
    await zip.add(
      "_rels/.rels",
      new TextReader(
        `${xml}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
      ),
    )
    await zip.add(
      "word/document.xml",
      new TextReader(
        `${xml}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`,
      ),
    )
    return zip.close()
  }

  test("gives its text", async () => {
    const word = { mime: DOCX, url: dataUrl(DOCX, await docx("Meeting at noon")), filename: "notes.docx" }
    expect(await KiloAttachment.documentText(word)).toContain("Meeting at noon")
    expect(await KiloAttachment.documentText({ ...word, filename: undefined })).toContain("Meeting at noon")
    const book = utils.book_new()
    utils.book_append_sheet(
      book,
      utils.aoa_to_sheet([
        ["item", "price"],
        ["lamp", 30],
      ]),
      "Prices",
    )
    const sheet = {
      mime: XLSX,
      url: dataUrl(XLSX, write(book, { type: "buffer", bookType: "xlsx" })),
      filename: "p.xlsx",
    }
    expect(await KiloAttachment.documentText(sheet)).toContain("lamp")
  })

  test("that is damaged says so instead of losing the message", async () => {
    const broken = { mime: DOCX, url: dataUrl(DOCX, Buffer.from("not a zip")), filename: "notes.docx" }
    expect(await KiloAttachment.documentText(broken)).toContain("could not be read")
  })

  test("is not sent again as a file no model takes", async () => {
    const parts = [
      { type: "text", synthetic: true, text: "Text of the attached file" },
      { type: "file", mime: DOCX, url: dataUrl(DOCX, Buffer.from("x")), filename: "notes.docx" },
    ]
    const [sent] = await MessageV2.toModelMessages([user(...parts)], model(true))
    expect(sent!.content).toEqual([{ type: "text", text: "Text of the attached file" }])
  })
})
