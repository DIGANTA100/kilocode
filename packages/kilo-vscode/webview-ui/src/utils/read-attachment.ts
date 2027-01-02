// kilocode_change - new file (CannonBolt): what the composer takes, and how each file is sent
import { isAcceptedImageType } from "../hooks/image-attachments-utils"

export interface ReadFile {
  filename: string
  mime: string
  dataUrl: string
}

/** Why a file was not attached. `type`: no model can use it. `large`: over the limit of its kind. */
export type Rejection = "type" | "large" | "large-text" | "empty" | "unreadable"

const MB = 1024 * 1024
/** Images and documents. The engine makes a big image smaller before it is sent. */
export const MAX_FILE_BYTES = 20 * MB
/** Text goes into the conversation as it is, so a longer file would fill it. */
export const MAX_TEXT_BYTES = 400 * 1024

const DOCUMENTS: Record<string, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
}

/** Pictures the webview can open but providers don't take. They are sent as PNG. */
const CONVERTED = new Set(["bmp", "avif", "ico", "jfif"])

/**
 * A document or text file sent with a message. An @mention carries its source, and context the composer adds
 * by itself (terminal, git changes) is percent-encoded and stays hidden.
 */
export const isAttachedFile = (part: { url: string; source?: unknown }) =>
  !part.source && /^data:[^,]*;base64,/.test(part.url)

const extension = (name: string) => /\.([^.]+)$/.exec(name)?.[1]?.toLowerCase() ?? ""

export const isImage = (mime: string) => mime.startsWith("image/")

/** The text of a file, or undefined when it isn't text. Windows tools often write UTF-16. */
export function decodeText(bytes: Uint8Array<ArrayBuffer>): string | undefined {
  const wide = bytes[0] === 0xff && bytes[1] === 0xfe
  if (!wide && bytes.subarray(0, 8192).includes(0)) return undefined
  try {
    return new TextDecoder(wide ? "utf-16le" : "utf-8", { fatal: true }).decode(bytes)
  } catch {
    return undefined
  }
}

function dataUrl(mime: string, bytes: Uint8Array) {
  let binary = ""
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return `data:${mime};base64,${btoa(binary)}`
}

async function toPng(file: Blob): Promise<Uint8Array | undefined> {
  const bitmap = await createImageBitmap(file).catch(() => undefined)
  if (!bitmap) return undefined
  const canvas = document.createElement("canvas")
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"))
  return blob ? new Uint8Array(await blob.arrayBuffer()) : undefined
}

/** Reads a picked, pasted or dropped file into what the engine takes, or says why it can't. */
export async function readAttachment(
  file: File,
  convert: (file: Blob) => Promise<Uint8Array | undefined> = toPng,
): Promise<ReadFile | Rejection> {
  const filename = file.name || "image"
  const ext = extension(filename)
  if (file.size > MAX_FILE_BYTES) return "large"
  const bytes = await file.arrayBuffer().then(
    (buffer) => new Uint8Array(buffer),
    () => undefined,
  )
  // A dropped folder arrives as a file that can't be read.
  if (!bytes) return "unreadable"
  if (bytes.length === 0) return "empty"

  const ready = (mime: string, data: Uint8Array = bytes, name = filename) => ({
    filename: name,
    mime,
    dataUrl: dataUrl(mime, data),
  })
  if (isAcceptedImageType(file.type)) return ready(file.type)
  if (file.type === "application/pdf" || ext === "pdf") return ready("application/pdf")
  const document = DOCUMENTS[ext]
  if (document) return ready(document)
  if ((isImage(file.type) && file.type !== "image/svg+xml") || CONVERTED.has(ext)) {
    const png = await convert(file)
    return png ? ready("image/png", png, filename.replace(/\.[^.]+$/, "") + ".png") : "type"
  }
  const text = decodeText(bytes)
  if (text === undefined) return "type"
  const encoded = new TextEncoder().encode(text)
  return encoded.length > MAX_TEXT_BYTES ? "large-text" : ready("text/plain", encoded)
}
