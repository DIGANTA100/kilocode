// kilocode_change - new file (CannonBolt AG-013): /config/rules also says which rule files the agent loads.
import { afterEach, describe, expect, test } from "bun:test"
import fs from "fs/promises"
import path from "path"
import * as Log from "@opencode-ai/core/util/log"
import { Server } from "../../../src/server/server"
import { resetDatabase } from "../../fixture/db"
import { disposeAllInstances, tmpdir } from "../../fixture/fixture"

void Log.init({ print: false })

type Loaded = { path: string; scope: "project" | "global" }
type Rules = { files: Array<{ name: string; exists: boolean }>; loaded: Loaded[] }

afterEach(async () => {
  await disposeAllInstances()
  await resetDatabase()
})

async function rules(dir: string) {
  const response = await Server.Default().app.request("/config/rules", { headers: { "x-kilo-directory": dir } })
  expect(response.status).toBe(200)
  return (await response.json()) as Rules
}

const project = (body: Rules, root: string) =>
  body.loaded
    .filter((item) => item.scope === "project")
    .map((item) => path.relative(root, item.path))
    .toSorted()

describe("rules the agent loads", () => {
  test.serial("AGENTS.md and the files in .cannonbolt/rules, as the agent reads them", async () => {
    await using tmp = await tmpdir({
      init: async (dir) => {
        await Bun.write(path.join(dir, "AGENTS.md"), "Use small changes.")
        // Not loaded: the first of AGENTS.md and CLAUDE.md found wins.
        await Bun.write(path.join(dir, "CLAUDE.md"), "Legacy rules")
        await fs.mkdir(path.join(dir, ".cannonbolt", "rules"), { recursive: true })
        await Bun.write(path.join(dir, ".cannonbolt", "rules", "style.md"), "Two spaces.")
      },
    })

    const body = await rules(tmp.path)

    expect(project(body, tmp.path)).toEqual(["AGENTS.md", path.join(".cannonbolt", "rules", "style.md")].toSorted())
    // The file list the route already had is unchanged.
    expect(body.files.find((file) => file.name === "CLAUDE.md")).toMatchObject({ exists: true })
  })

  test.serial("an empty project loads no project rules", async () => {
    await using tmp = await tmpdir()
    const body = await rules(tmp.path)
    expect(project(body, tmp.path)).toEqual([])
    for (const item of body.loaded) expect(path.isAbsolute(item.path)).toBe(true)
  })
})
