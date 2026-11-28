import * as vscode from "vscode"

export class CannonBoltCodeActionProvider implements vscode.CodeActionProvider {
  static readonly metadata: vscode.CodeActionProviderMetadata = {
    providedCodeActionKinds: [vscode.CodeActionKind.QuickFix, vscode.CodeActionKind.RefactorRewrite],
  }

  provideCodeActions(
    document: vscode.TextDocument,
    range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext,
  ): vscode.CodeAction[] {
    if (range.isEmpty) return []

    const actions: vscode.CodeAction[] = []

    const add = new vscode.CodeAction("Add to CannonBolt AI", vscode.CodeActionKind.RefactorRewrite)
    add.command = { command: "cannonbolt.agent.addToContext", title: "Add to CannonBolt AI" }
    actions.push(add)

    const hasDiagnostics = context.diagnostics.length > 0

    if (hasDiagnostics) {
      const fix = new vscode.CodeAction("Fix with CannonBolt AI", vscode.CodeActionKind.QuickFix)
      fix.command = { command: "cannonbolt.agent.fixCode", title: "Fix with CannonBolt AI" }
      fix.isPreferred = true
      actions.push(fix)
    }

    if (!hasDiagnostics) {
      const explain = new vscode.CodeAction("Explain with CannonBolt AI", vscode.CodeActionKind.RefactorRewrite)
      explain.command = { command: "cannonbolt.agent.explainCode", title: "Explain with CannonBolt AI" }
      actions.push(explain)

      const improve = new vscode.CodeAction("Improve with CannonBolt AI", vscode.CodeActionKind.RefactorRewrite)
      improve.command = { command: "cannonbolt.agent.improveCode", title: "Improve with CannonBolt AI" }
      actions.push(improve)
    }

    return actions
  }
}
