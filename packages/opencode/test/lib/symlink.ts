// kilocode_change - new file (CannonBolt QA-022): whether this process may create symlinks
import fs from "fs"
import os from "os"
import path from "path"

// Windows lets only an elevated process, or any process once Developer Mode is on, create a
// symlink; otherwise it fails with EPERM. The GitHub Windows runner is elevated, so tests that
// need one still run in CI and are skipped, with this reason, on a developer machine without it.
export const SYMLINK_SKIP_REASON = "creating a symlink on Windows needs Developer Mode or an elevated shell"

function probe() {
  if (process.platform !== "win32") return true
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cb-symlink-probe-"))
  try {
    fs.writeFileSync(path.join(dir, "file"), "")
    fs.mkdirSync(path.join(dir, "dir"))
    fs.symlinkSync(path.join(dir, "file"), path.join(dir, "file-link"), "file")
    fs.symlinkSync(path.join(dir, "dir"), path.join(dir, "dir-link"), "dir")
    return true
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "EPERM") return false
    throw error
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

export const canSymlink = probe()

/** Picks `run` or `skip`, and says once per file why the symlink tests were skipped. */
export function whenSymlinks<T>(run: T, skip: T, file: string): T {
  if (canSymlink) return run
  console.warn(`Skipping the symlink tests in ${path.basename(file)}: ${SYMLINK_SKIP_REASON}.`)
  return skip
}
