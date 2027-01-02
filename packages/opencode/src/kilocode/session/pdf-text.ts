// kilocode_change - new file (CannonBolt): the text of a PDF, for models that don't take PDF files
import { Hash } from "@opencode-ai/core/util/hash"
import type { Provider } from "@/provider/provider"

/**
 * Most models take text and images but no PDF files, and the request then carried a line that says
 * the file can't be read. The text is taken when a request is built, not when the file is attached:
 * the saved message keeps the PDF, so a model that does take PDFs still gets the file itself.
 */
export namespace KiloPdf {
  /** Characters of one PDF in a request: about 50,000 tokens. */
  export const MAX_CHARS = 200_000
  const KEEP = 16
  /** A session repeats its files in every request, so the text of the latest ones is kept. */
  const cache = new Map<string, Promise<string>>()

  const MIME = "application/pdf"

  /** What to send as text in place of this file, or undefined when the model takes the file itself. */
  export async function replace(
    file: { mime: string; url: string; filename?: string },
    model: Provider.Model,
  ): Promise<string | undefined> {
    if (file.mime !== MIME || model.capabilities.input.pdf) return undefined
    const mark = ";base64,"
    const at = file.url.indexOf(mark)
    if (!file.url.startsWith("data:") || at < 0) return undefined
    const name = JSON.stringify(file.filename ?? "document.pdf")
    const key = Hash.fast(file.url)
    const text = cache.get(key) ?? read(Buffer.from(file.url.slice(at + mark.length), "base64"))
    cache.delete(key)
    cache.set(key, text)
    const oldest = cache.keys().next().value
    if (cache.size > KEEP && oldest !== undefined) cache.delete(oldest)
    return `Text of the PDF file ${name}:\n${await text}`
  }

  async function read(data: Buffer): Promise<string> {
    const pages = await load(data)
    if (!pages) return "(The file could not be read: it is damaged or protected by a password. Tell the user.)"
    if (pages.every((page) => !page.trim()))
      return "(The file holds no text, only pictures of its pages, and this model does not take PDF files. Tell the user, and suggest attaching pictures of the pages.)"
    const full = pages.map((page, i) => `[Page ${i + 1} of ${pages.length}]\n${page.trim()}`).join("\n\n")
    if (full.length <= MAX_CHARS) return full
    return `${full.slice(0, MAX_CHARS)}\n\n(The text was cut here: the file is longer than fits in one message.)`
  }

  async function load(data: Buffer): Promise<string[] | undefined> {
    // Loaded on first use: most sessions never see a PDF.
    const { extractText, getDocumentProxy } = await import("unpdf")
    const pdf = await getDocumentProxy(new Uint8Array(data), { verbosity: 0 }).catch(() => undefined)
    if (!pdf) return undefined
    try {
      return (await extractText(pdf, { mergePages: false })).text
    } catch {
      return undefined
    } finally {
      await pdf.loadingTask.destroy().catch(() => undefined)
    }
  }
}
