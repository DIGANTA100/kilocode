import * as vscode from "vscode"
import { TelemetryEventName, type TelemetryPropertiesProvider } from "./types"

/** Code-level telemetry kill switch: capture and consent operations are inert. */
export class TelemetryProxy {
  private static singleton: TelemetryProxy | undefined
  private readonly change = new vscode.EventEmitter<void>()
  readonly onChange = this.change.event
  private constructor() {}
  static getInstance(): TelemetryProxy { return (TelemetryProxy.singleton ??= new TelemetryProxy()) }
  static capture(_event: TelemetryEventName, _properties?: Record<string, unknown>): void {}
  configure(_url: string, _password: string): void {}
  setProvider(_provider: TelemetryPropertiesProvider): void {}
  capture(_event: TelemetryEventName, _properties?: Record<string, unknown>): void {}
  setHostEnabled(_enabled: boolean): void {}
  async level(): Promise<boolean | null> { return false }
  async setLevel(_enabled: boolean): Promise<boolean | null> { return false }
  shutdown(): void {}
}
