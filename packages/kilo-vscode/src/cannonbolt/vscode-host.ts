// kilocode_change - new file (CannonBolt AG-006): the editor side of the Gateway-Lite provider.
import * as vscode from "vscode"
import { DEFAULT_GATEWAY_BASE_URL, type GatewayHost } from "./gateway-provider"

/** Reads cannonbolt.gateway.baseUrl and runs commands through VS Code. */
export const vscodeGatewayHost: GatewayHost = {
  baseUrl: () =>
    vscode.workspace.getConfiguration("cannonbolt.gateway").get<string>("baseUrl", DEFAULT_GATEWAY_BASE_URL),
  runCommand: (command, ...args) => vscode.commands.executeCommand(command, ...args),
  onBaseUrlChange: (listener) =>
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("cannonbolt.gateway.baseUrl")) listener()
    }),
}
