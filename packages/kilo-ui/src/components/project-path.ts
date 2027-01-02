// kilocode_change - new file (CannonBolt): moved out of message-part.tsx to be tested on its own

/** A path as seen from the project: "src/cart.js", or the whole path when it lies elsewhere. */
export function relativizeProjectPath(path: string, directory?: string) {
  if (!path) return ""
  if (!directory) return path
  if (directory === "/") return path
  if (directory === "\\") return path

  // Windows workspaces arrive with mixed separators (e.g. `C:\Sources/`), so compare with `/` only.
  // Windows ignores case too: the editor says `c:\`, the engine `C:\`, for the same folder.
  const windows = /^[a-z]:[\\/]/i.test(directory)
  const plain = (value: string) => {
    const text = value.replaceAll("\\", "/").replace(/\/+$/, "")
    return windows ? text.toLowerCase() : text
  }
  const root = plain(directory)
  if (plain(path) === root) return ""
  if (!plain(path).startsWith(root + "/")) return path
  return path.slice(root.length + 1)
}
