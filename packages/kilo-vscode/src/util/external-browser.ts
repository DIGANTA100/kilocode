import { execFile } from "node:child_process"

/** Open a web URL in the user's default browser without VS Code's link prompt. */
export function openExternalBrowser(raw: unknown): Promise<boolean> {
  if (typeof raw !== "string") return Promise.resolve(false)

  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return Promise.resolve(false)
  }

  if (url.protocol !== "https:" && url.protocol !== "http:" && url.protocol !== "mailto:") {
    return Promise.resolve(false)
  }

  const target = url.toString()
  const [cmd, ...args] =
    process.platform === "win32"
      ? ["rundll32.exe", "url.dll,FileProtocolHandler", target]
      : process.platform === "darwin"
        ? ["open", target]
        : process.platform === "linux"
          ? ["xdg-open", target]
          : []

  if (!cmd) return Promise.resolve(false)

  const result = Promise.withResolvers<boolean>()
  execFile(cmd, args, { windowsHide: true }, (error) => {
    if (error) console.error("[CannonBolt] Could not open the default browser:", error)
    result.resolve(error === null)
  })
  return result.promise
}
