// kilocode_change - new file (CannonBolt): a saved setting must not stop the agents at work
/**
 * A saved setting starts the projects again, which stops the agents in them. With an everyday setting (the
 * default model, a display choice) that helps nobody: a project with agents at work keeps what it has, and
 * starts again with the first request after they are done.
 */
export namespace KeepRunning {
  const busy = new Map<string, Set<string>>()
  const waiting = new Set<string>()

  /** Follows the sessions' status (session/status.ts). One that waits for the user's answer is at work too. */
  export function track(directory: string, sessionID: string, working: boolean): void {
    const sessions = busy.get(directory)
    if (working) {
      if (sessions) sessions.add(sessionID)
      else busy.set(directory, new Set([sessionID]))
      return
    }
    sessions?.delete(sessionID)
    if (sessions?.size === 0) busy.delete(directory)
  }

  export const working = (directory: string) => busy.has(directory)

  /** Whether the project has agents at work. If so, it starts again once they are done. */
  export function defer(directory: string): boolean {
    if (!working(directory)) return false
    waiting.add(directory)
    return true
  }

  /** Whether the project has to start again now. Says so once. */
  export function due(directory: string): boolean {
    return !working(directory) && waiting.delete(directory)
  }

  /** The project is disposed: nothing works in it, and it will be loaded with the new settings. */
  export function forget(directory: string): void {
    busy.delete(directory)
    waiting.delete(directory)
  }
}
