import * as vscode from "vscode"
import { integratedBrowserLinkDestination } from "../services/browser-automation/chrome-setting"

type Post = (msg: unknown) => void

export function buildChatSettingsMessage() {
  const config = vscode.workspace.getConfiguration("cannonbolt.agent.chat")
  return {
    type: "chatSettingsLoaded" as const,
    settings: {
      shiftTabCyclesVariant: config.get<boolean>("shiftTabCyclesVariant", true),
      agentManagerSplash:
        vscode.workspace.getConfiguration("cannonbolt.agent.experimental").get<boolean>("agentManagerSplash", false) ===
        true,
      browserAutomation: vscode.workspace
        .getConfiguration("cannonbolt.agent.experimental")
        .get("browserAutomation", false),
      agentManagerBrowserOpenLinksIn: integratedBrowserLinkDestination(),
      workspaceTrusted: vscode.workspace.isTrusted,
    },
  }
}

export function buildTimelineSettingMessage() {
  const config = vscode.workspace.getConfiguration("cannonbolt.agent")
  return {
    type: "timelineSettingLoaded" as const,
    visible: config.get<boolean>("showTaskTimeline", true),
  }
}

export function watchChatConfig(post: Post): vscode.Disposable {
  return vscode.workspace.onDidChangeConfiguration((event) => {
    if (
      event.affectsConfiguration("cannonbolt.agent.chat") ||
      event.affectsConfiguration("cannonbolt.agent.experimental.agentManagerSplash") ||
      event.affectsConfiguration("cannonbolt.agent.experimental.browserAutomation") ||
      event.affectsConfiguration("cannonbolt.agent.agentManager.browser.openLinksIn")
    ) {
      post(buildChatSettingsMessage())
    }
    if (event.affectsConfiguration("cannonbolt.agent.showTaskTimeline")) {
      post(buildTimelineSettingMessage())
    }
  })
}

export function validChatSetting(key: string, value: unknown) {
  return key === "shiftTabCyclesVariant" && typeof value === "boolean"
}
