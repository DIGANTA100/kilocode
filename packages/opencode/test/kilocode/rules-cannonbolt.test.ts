// kilocode_change - new file (CannonBolt AG-013): rules in .cannonbolt/rules, beside .kilo/rules.
import { test, expect, describe } from "bun:test"
import { RulesMigrator } from "../../src/kilocode/rules-migrator"
import { tmpdir } from "../fixture/fixture"
import path from "path"
import fs from "fs/promises"

// Project tests use an empty home of their own, so no global rule is found.
async function withHome<T>(home: string, fn: () => Promise<T>): Promise<T> {
  const prev = process.env.HOME
  const prevTest = process.env.KILO_TEST_HOME
  process.env.HOME = home
  process.env.KILO_TEST_HOME = home
  try {
    return await fn()
  } finally {
    if (prev) process.env.HOME = prev
    else delete process.env.HOME
    if (prevTest) process.env.KILO_TEST_HOME = prevTest
    else delete process.env.KILO_TEST_HOME
  }
}

const write = async (file: string, text: string) => {
  await fs.mkdir(path.dirname(file), { recursive: true })
  await Bun.write(file, text)
}

describe("rules in .cannonbolt", () => {
  test("a project's .cannonbolt/rules/*.md are rules for every mode", async () => {
    await using tmp = await tmpdir({
      init: async (dir) => {
        await write(path.join(dir, ".cannonbolt", "rules", "style.md"), "# Style")
        await write(path.join(dir, ".cannonbolt", "rules", "notes.txt"), "not a rule")
      },
    })
    const rules = await withHome(path.join(tmp.path, "home"), () => RulesMigrator.discoverRules(tmp.path))
    expect(rules).toEqual([{ path: path.join(tmp.path, ".cannonbolt", "rules", "style.md"), source: "project" }])
  })

  test(".cannonbolt/rules wins over .kilo/rules and .kilocode/rules for the same file name", async () => {
    await using tmp = await tmpdir({
      init: async (dir) => {
        await write(path.join(dir, ".cannonbolt", "rules", "main.md"), "# CannonBolt")
        await write(path.join(dir, ".kilo", "rules", "main.md"), "# Kilo")
        await write(path.join(dir, ".kilocode", "rules", "main.md"), "# Kilocode")
        await write(path.join(dir, ".kilo", "rules", "other.md"), "# Other")
      },
    })
    const rules = await withHome(path.join(tmp.path, "home"), () => RulesMigrator.discoverRules(tmp.path))
    expect(rules.map((r) => path.relative(tmp.path, r.path)).toSorted()).toEqual(
      [path.join(".cannonbolt", "rules", "main.md"), path.join(".kilo", "rules", "other.md")].toSorted(),
    )
  })

  test("mode rules in .cannonbolt/rules-{mode}", async () => {
    await using tmp = await tmpdir({
      init: async (dir) => {
        await write(path.join(dir, ".cannonbolt", "rules-code", "tests.md"), "# Tests")
        await write(path.join(dir, ".kilo", "rules-code", "tests.md"), "# Kilo tests")
      },
    })
    const rules = await withHome(path.join(tmp.path, "home"), () => RulesMigrator.discoverRules(tmp.path))
    expect(rules).toEqual([
      { path: path.join(tmp.path, ".cannonbolt", "rules-code", "tests.md"), source: "project", mode: "code" },
    ])
  })

  test("global rules in ~/.cannonbolt/rules", async () => {
    await using tmp = await tmpdir({
      init: async (dir) => {
        await write(path.join(dir, ".cannonbolt", "rules", "me.md"), "# Mine")
        await write(path.join(dir, ".kilo", "rules", "me.md"), "# Kilo")
        await fs.mkdir(path.join(dir, "repo"), { recursive: true })
      },
    })
    const rules = await withHome(tmp.path, () => RulesMigrator.discoverRules(path.join(tmp.path, "repo")))
    expect(rules).toEqual([{ path: path.join(tmp.path, ".cannonbolt", "rules", "me.md"), source: "global" }])
  })

  test("they reach the agent's instructions", async () => {
    await using tmp = await tmpdir({
      init: async (dir) => {
        await write(path.join(dir, ".cannonbolt", "rules", "style.md"), "# Style")
      },
    })
    const result = await withHome(path.join(tmp.path, "home"), () => RulesMigrator.migrate({ projectDir: tmp.path }))
    expect(result.instructions).toEqual([path.join(tmp.path, ".cannonbolt", "rules", "style.md")])
  })
})
