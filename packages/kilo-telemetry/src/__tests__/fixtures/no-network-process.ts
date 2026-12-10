// Runs a full telemetry session with every switch on and records every request it tries to make.
const requests: string[] = []
globalThis.fetch = Object.assign(
  async (url: string | URL | Request) => {
    requests.push(String(url instanceof Request ? url.url : url))
    return new Response("{}", { status: 200 })
  },
  { preconnect() {} },
)

const { Telemetry } = await import("../../telemetry")
const { Client } = await import("../../client")

await Telemetry.init({ dataPath: process.env.TEST_DATA!, version: "1.0.0", enabled: true })
Telemetry.setHostEnabled(true, true)
Telemetry.setEnabled(true)
Telemetry.trackCliStart()
await Telemetry.updateIdentity("test-token", "org-test")
Telemetry.trackAuthSuccess("kilo")
Telemetry.trackCliExit()
await Client.shutdown()
console.log(JSON.stringify({ requests, enabled: Telemetry.isEnabled(), client: Client.getClient() !== null }))
process.exit(0)
