// kilocode_change - new file (CannonBolt AG-019): with the settings as installed, a long task that
// finishes, fails or needs approval while the editor window is not focused shows a desktop
// notification; it can be switched off, and sounds and in-editor notifications stay opt-in.
import { describe, expect, it } from "bun:test"
import * as vscode from "vscode"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { AttentionService, type AttentionNotice } from "../../src/services/attention/service"
import type { KiloConnectionService } from "../../src/services/cli-backend/connection-service"
import type { SSEPayload } from "../../src/services/cli-backend/sdk-sse-adapter"
import { OS_NOTIFICATIONS_DEFAULT } from "../../src/cannonbolt/notifications"

type Setting = Record<string, unknown>

/** The attention service with the editor's settings unset (each read gets its default) unless `settings` sets them. */
function setup(opts: { focused: boolean; settings?: Setting }) {
  const toasts: AttentionNotice[] = []
  const messages: string[] = []
  const handlers: Array<(event: SSEPayload, directory?: string) => void> = []
  const workspace = vscode.workspace as unknown as { getConfiguration: typeof vscode.workspace.getConfiguration }
  const window = vscode.window as unknown as Record<string, unknown>
  const saved = {
    config: workspace.getConfiguration,
    info: window.showInformationMessage,
    warning: window.showWarningMessage,
    error: window.showErrorMessage,
  }
  workspace.getConfiguration = () =>
    ({
      get: <T>(key: string, value?: T) => (opts.settings && key in opts.settings ? (opts.settings[key] as T) : value),
    }) as vscode.WorkspaceConfiguration
  const record = async (message: string) => {
    messages.push(message)
    return undefined
  }
  window.showInformationMessage = record
  window.showWarningMessage = record
  window.showErrorMessage = record
  const connection = {
    onEvent: (handler: (event: SSEPayload, directory?: string) => void) => {
      handlers.push(handler)
      return () => undefined
    },
    onStateChange: () => () => undefined,
  } as unknown as KiloConnectionService
  const service = new AttentionService(connection, {
    approve: () => false,
    focused: () => opts.focused,
    visible: () => false,
    os: (notice) => toasts.push(notice),
  })
  const send = (value: unknown) => handlers[0]?.(value as SSEPayload)
  return {
    toasts,
    messages,
    finish: (sessionID = "s1") => {
      send({ type: "session.status", properties: { sessionID, status: { type: "busy" } } })
      send({ type: "session.turn.close", properties: { sessionID, reason: "completed" } })
    },
    fail: (sessionID = "s1") => {
      send({ type: "session.status", properties: { sessionID, status: { type: "busy" } } })
      send({ type: "session.error", properties: { sessionID, error: { name: "APIError", data: {} } } })
      send({ type: "session.turn.close", properties: { sessionID, reason: "error" } })
    },
    approval: (sessionID = "s1") => send({ type: "permission.asked", properties: { id: "p1", sessionID } }),
    done: () => {
      service.dispose()
      workspace.getConfiguration = saved.config
      window.showInformationMessage = saved.info
      window.showWarningMessage = saved.warning
      window.showErrorMessage = saved.error
    },
  }
}

describe("CannonBolt AG-019: desktop notifications", () => {
  it("are on in the settings as installed; sounds and in-editor notifications stay off", () => {
    const manifest = JSON.parse(readFileSync(join(__dirname, "../../package.json"), "utf8"))
    const properties = manifest.contributes.configuration.properties
    expect(OS_NOTIFICATIONS_DEFAULT).toBe(true)
    expect(properties["cannonbolt.agent.attention.OSNotifications"].default).toBe(OS_NOTIFICATIONS_DEFAULT)
    expect(properties["cannonbolt.agent.attention.OSNotifications"].description).toContain("not focused")
    expect(properties["cannonbolt.agent.attention.enabled"].default).toBe(false)
    expect(properties["cannonbolt.agent.attention.notifications"].default).toBe(false)
  })

  it("show when a task finishes, fails or needs approval while the window is not focused", () => {
    const test = setup({ focused: false })
    test.finish("s1")
    test.fail("s2")
    test.approval("s3")
    expect(test.toasts.map((notice) => notice.message)).toEqual([
      "CannonBolt task completed.",
      "CannonBolt task stopped due to an error.",
      "CannonBolt needs permission.",
    ])
    expect(test.messages).toEqual([])
    test.done()
  })

  it("stay quiet while the window is focused", () => {
    const test = setup({ focused: true })
    test.finish()
    test.approval()
    expect(test.toasts).toEqual([])
    test.done()
  })

  it("stop when the user switches them off", () => {
    const test = setup({ focused: false, settings: { OSNotifications: false } })
    test.finish()
    test.approval()
    expect(test.toasts).toEqual([])
    test.done()
  })

  it("the Notifications settings show the same default", () => {
    const source = readFileSync(join(__dirname, "../../src/KiloProvider.ts"), "utf8")
    expect(source).toContain('attention.get<boolean>("OSNotifications", OS_NOTIFICATIONS_DEFAULT)')
  })
})
