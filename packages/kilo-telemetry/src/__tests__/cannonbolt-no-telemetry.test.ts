// kilocode_change - new file (SC-001): CannonBolt sends no product analytics.
import { afterEach, beforeEach, expect, test } from "bun:test"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { Client, TELEMETRY_SINK_CONFIGURED } from "../client"

let dir: string
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "cb-no-telemetry-"))
})
afterEach(() => rm(dir, { recursive: true, force: true }))

test("the build has no analytics project", async () => {
  expect(TELEMETRY_SINK_CONFIGURED).toBe(false)
  // Kilo's PostHog project key must not come back with an upstream merge.
  const source = await readFile(path.join(import.meta.dir, "..", "client.ts"), "utf8")
  expect(source).not.toMatch(/phc_[A-Za-z0-9]{20,}/)
})

test("no PostHog client is created", () => {
  Client.init(dir)
  expect(Client.getClient()).toBeNull()
  Client.setEnabled(true)
  expect(Client.isEnabled()).toBe(false)
})

test("a session with every telemetry switch on makes no network request", async () => {
  const child = Bun.spawn([process.execPath, path.join(import.meta.dir, "fixtures/no-network-process.ts")], {
    env: { ...process.env, KILO_TELEMETRY_LEVEL: "all", KILO_TELEMETRY_HOST_DISABLED: "0", TEST_DATA: dir },
    stdout: "pipe",
    stderr: "pipe",
  })
  const output = await new Response(child.stdout).text()
  const error = await new Response(child.stderr).text()
  expect(await child.exited, error).toBe(0)
  expect(JSON.parse(output)).toEqual({ requests: [], enabled: false, client: false })
}, 20000)
