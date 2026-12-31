// kilocode_change - new file (CannonBolt IQ-020): whether the line under each answer (model, provider, tokens, time) shows.
import * as vscode from "vscode"

type Post = (msg: unknown) => void

export function buildAnswerDetailsSettingMessage() {
  const config = vscode.workspace.getConfiguration("cannonbolt.agent")
  return {
    type: "answerDetailsSettingLoaded" as const,
    visible: config.get<boolean>("showAnswerDetails", true),
  }
}

export function watchAnswerDetailsConfig(post: Post): vscode.Disposable {
  return vscode.workspace.onDidChangeConfiguration((event) => {
    if (event.affectsConfiguration("cannonbolt.agent.showAnswerDetails")) post(buildAnswerDetailsSettingMessage())
  })
}
