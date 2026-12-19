import { afterEach, beforeEach, expect, setDefaultTimeout, test } from "bun:test" // kilocode_change
import { createHash } from "node:crypto"
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { TELEMETRY_SINK_CONFIGURED } from "../client"

// kilocode_change start - CannonBolt builds have no analytics sink (SC-001), so tests that expect an
// upload only run in a build that configures one. cannonbolt-no-telemetry.test.ts covers ours.
const sends = TELEMETRY_SINK_CONFIGURED ? test : test.skip
// kilocode_change end

// kilocode_change start - CannonBolt QA-025: each case starts a Bun process. That takes about 0.4 s on an
// idle machine but about 7 s with the CPU oversubscribed (process start and module import; nothing waits on
// I/O), past bun's 5 s default. A child gets CHILD_LIMIT_MS, a case starts at most two, and a child still
// running at the limit is stopped and fails its case with what it printed.
const CHILD_LIMIT_MS = 20_000
setDefaultTimeout(2 * CHILD_LIMIT_MS + 10_000)
// kilocode_change end

let dir: string
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "kilo-delivery-"))
  await Bun.write(path.join(dir, "telemetry-id"), "test-machine")
  await Bun.write(
    path.join(dir, "telemetry-profile.json"),
    JSON.stringify({
      token: createHash("sha256").update("test-token").digest("hex"),
      email: "test@example.com",
      fetchedAt: Date.now(),
    }),
  )
})
afterEach(() => rm(dir, { recursive: true, force: true }))

async function run(env: Record<string, string> = {}) {
  const child = Bun.spawn([process.execPath, path.join(import.meta.dir, "fixtures/identity-process.ts")], {
    env: {
      ...process.env,
      KILO_TELEMETRY_LEVEL: "all",
      KILO_TELEMETRY_HOST_DISABLED: "0",
      KILO_APP_NAME: "kilo-cli",
      KILO_APP_VERSION: "",
      KILO_MACHINE_ID: "",
      TEST_DATA: dir,
      ...env,
    },
    stdout: "pipe",
    stderr: "pipe",
  })
  const limit = setTimeout(() => child.kill(), CHILD_LIMIT_MS) // kilocode_change
  const output = await new Response(child.stdout).text()
  const error = await new Response(child.stderr).text()
  // kilocode_change start
  const code = await child.exited
  clearTimeout(limit)
  expect(
    child.signalCode,
    `identity-process.ts was still running after ${CHILD_LIMIT_MS} ms and was stopped. It printed: ${error}`,
  ).toBeNull()
  expect(code, error).toBe(0)
  // kilocode_change end
  const result: {
    event: string
    distinct_id: string
    properties: { alias?: string; $set?: Record<string, unknown> }
  }[] = JSON.parse(output)
  expect(result.filter((event) => event.event === "$identify")).toEqual([])
  return result
}

sends("startup sends one alias and preserves identity across restarts", async () => {
  const first = await run()
  expect(first.filter((event) => event.event === "$create_alias")).toHaveLength(1)
  expect(first.find((event) => event.event === "$create_alias")?.properties.alias).toBe("test-machine")
  const next = await run({ TEST_VERSION: "2.0.0", TEST_ORG: "org-new" })
  expect(next).toHaveLength(1)
  expect(next.at(0)).toMatchObject({
    event: "CLI Start",
    distinct_id: "test@example.com",
    properties: { $set: { appName: "kilo-cli", appVersion: "2.0.0", kilocodeOrganizationId: "org-new" } },
  })
})

sends("failed uploads do not suppress identity events on the next process", async () => {
  await run({ TEST_FAIL: "1" })
  const next = await run()
  expect(next.filter((event) => event.event === "$create_alias")).toHaveLength(1)
}, 20000)

sends("disabled telemetry writes no alias marker and a later enabled run sends the alias", async () => {
  expect(await run({ KILO_TELEMETRY_LEVEL: "off" })).toEqual([])
  expect((await readdir(dir)).filter((file) => file.startsWith("telemetry-alias-"))).toEqual([])
  const events = await run()
  expect(events.filter((event) => event.event === "$create_alias")).toHaveLength(1)
})

test.each(["OFF", "0", "false", "unexpected"])("disables telemetry with KILO_TELEMETRY_LEVEL=%j", async (level) => {
  expect(await run({ KILO_TELEMETRY_LEVEL: level })).toEqual([])
})

sends("allows telemetry with KILO_TELEMETRY_LEVEL=ON", async () => {
  expect(await run({ KILO_TELEMETRY_LEVEL: "ON" })).not.toEqual([])
})

test("a config opt-out wins over a client that sets KILO_TELEMETRY_LEVEL=all", async () => {
  expect(await run({ KILO_TELEMETRY_LEVEL: "all", TEST_CONFIG_ENABLED: "0" })).toEqual([])
  expect((await readdir(dir)).filter((file) => file.startsWith("telemetry-alias-"))).toEqual([])
})

sends("a blank telemetry environment defers to the Kilo preference", async () => {
  expect(await run({ KILO_TELEMETRY_LEVEL: "  ", TEST_CONFIG_ENABLED: "0" })).toEqual([])
  expect(await run({ KILO_TELEMETRY_LEVEL: "" })).not.toEqual([])
})

test("runtime updates cannot turn on telemetry against an environment or host opt-out", async () => {
  expect(await run({ KILO_TELEMETRY_LEVEL: "off", TEST_HOST_ENABLED: "1", TEST_RUNTIME_ENABLED: "1" })).toEqual([])
  expect(await run({ KILO_TELEMETRY_HOST_DISABLED: "1", TEST_RUNTIME_ENABLED: "1" })).toEqual([])
})

sends("lifting the host opt-out only resumes telemetry if Kilo allows it", async () => {
  expect(await run({ KILO_TELEMETRY_HOST_DISABLED: "1", TEST_HOST_ENABLED: "1", TEST_CONFIG_ENABLED: "0" })).toEqual([])
  expect(await run({ KILO_TELEMETRY_HOST_DISABLED: "1", TEST_HOST_ENABLED: "1" })).not.toEqual([])
})

sends.each(["corrupt", "unreadable"])("an alias marker that is %s does not suppress the alias", async (kind) => {
  await run()
  const name = (await readdir(dir)).find((file) => file.startsWith("telemetry-alias-"))
  expect(name).toBeDefined()
  const file = path.join(dir, name!)
  await rm(file)
  if (kind === "corrupt") await Bun.write(file, "invalid")
  if (kind === "unreadable") await mkdir(file)
  const events = await run()
  expect(events.filter((event) => event.event === "$create_alias")).toHaveLength(1)
})

sends("a new machine gets its own alias even when the user properties are unchanged", async () => {
  await run()
  const events = await run({ KILO_MACHINE_ID: "second-machine" })
  expect(events.filter((event) => event.event === "$create_alias")).toHaveLength(1)
  expect(events.find((event) => event.event === "$create_alias")?.properties.alias).toBe("second-machine")
  expect(events.every((event) => event.distinct_id === "test@example.com")).toBe(true)
})

sends("login updates person properties on Auth Success without adding an identify event", async () => {
  const events = await run({ TEST_LOGIN: "1", TEST_ORG: "org-login" })
  const start = events.find((event) => event.event === "CLI Start")
  expect(start?.distinct_id).toBe("test-machine")
  expect(start?.properties.$set).toBeUndefined()
  const auth = events.find((event) => event.event === "Auth Success")
  expect(auth?.distinct_id).toBe("test@example.com")
  expect(auth?.properties.$set).toMatchObject({ appVersion: "1.0.0", kilocodeOrganizationId: "org-login" })
  const exit = events.find((event) => event.event === "CLI Exit")
  expect(exit?.distinct_id).toBe("test@example.com")
  expect(exit?.properties.$set).toBeUndefined()
})
