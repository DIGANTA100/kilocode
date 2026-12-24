// kilocode_change - new file (CannonBolt AG-024): custom slash commands in .cannonbolt/commands
import { afterEach, expect } from "bun:test"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { httpClient } from "@opencode-ai/core/effect/app-node-platform"
import { CrossSpawnSpawner } from "@opencode-ai/core/cross-spawn-spawner"
import { FSUtil } from "@opencode-ai/core/fs-util"
import { Global } from "@opencode-ai/core/global"
import { Npm } from "@opencode-ai/core/npm"
import { Effect, Layer } from "effect"
import { HttpClient } from "effect/unstable/http"
import fs from "fs/promises"
import path from "path"
import { Account } from "../../src/account/account"
import { Auth } from "../../src/auth"
import { Command } from "../../src/command"
import { Config } from "../../src/config/config"
import { Env } from "../../src/env"
import { AccountTest } from "../fake/account"
import { AuthTest } from "../fake/auth"
import { NpmTest } from "../fake/npm"
import { TestInstance } from "../fixture/fixture"
import { testEffect } from "../lib/effect"

const noHttp = HttpClient.make((request) => Effect.die(new Error(`unexpected request: ${request.url}`)))

const it = testEffect(
  LayerNode.compile(LayerNode.group([Config.node, FSUtil.node, Env.node, CrossSpawnSpawner.node]), [
    [Auth.node, AuthTest.empty],
    [Account.node, AccountTest.empty],
    [Npm.node, NpmTest.noop],
    [httpClient, Layer.succeed(HttpClient.HttpClient, noHttp)],
  ]),
)

const home = path.join(Global.Path.home, ".cannonbolt")
afterEach(() => fs.rm(home, { recursive: true, force: true }))

const command = (description: string, body: string) => `---\ndescription: ${description}\n---\n${body}`

it.instance("a project's .cannonbolt/commands/*.md are commands, with their arguments", () =>
  Effect.gen(function* () {
    const test = yield* TestInstance
    yield* FSUtil.use.writeWithDirs(
      path.join(test.directory, ".cannonbolt", "commands", "explain.md"),
      command("Explain code", "Explain $ARGUMENTS in plain words"),
    )
    yield* FSUtil.use.writeWithDirs(
      path.join(test.directory, ".cannonbolt", "commands", "review", "file.md"),
      command("Review a file", "Review $1 for $2"),
    )

    const config = yield* Config.use.get()
    expect(config.command?.["explain"]).toEqual({
      description: "Explain code",
      template: "Explain $ARGUMENTS in plain words",
    })
    expect(config.command?.["review/file"]).toEqual({ description: "Review a file", template: "Review $1 for $2" })
    // The agent panel offers these hints, and the engine fills them from what follows the command name.
    expect(Command.hints(config.command?.["explain"]?.template ?? "")).toEqual(["$ARGUMENTS"])
    expect(Command.hints(config.command?.["review/file"]?.template ?? "")).toEqual(["$1", "$2"])
  }),
)

it.instance("~/.cannonbolt/commands/*.md are commands in every project", () =>
  Effect.gen(function* () {
    yield* FSUtil.use.writeWithDirs(
      path.join(home, "commands", "standup.md"),
      command("Standup", "Summarize $ARGUMENTS"),
    )
    const config = yield* Config.use.get()
    expect(config.command?.["standup"]).toEqual({ description: "Standup", template: "Summarize $ARGUMENTS" })
  }),
)

it.instance(".cannonbolt wins over .kilo and .kilocode for the same command name", () =>
  Effect.gen(function* () {
    const test = yield* TestInstance
    yield* FSUtil.use.writeWithDirs(
      path.join(test.directory, ".kilocode", "command", "test.md"),
      command("Kilocode", "kilocode"),
    )
    yield* FSUtil.use.writeWithDirs(path.join(test.directory, ".kilo", "command", "test.md"), command("Kilo", "kilo"))
    yield* FSUtil.use.writeWithDirs(
      path.join(test.directory, ".cannonbolt", "commands", "test.md"),
      command("CannonBolt", "cannonbolt"),
    )
    yield* FSUtil.use.writeWithDirs(path.join(test.directory, ".kilo", "command", "other.md"), command("Other", "o"))

    const config = yield* Config.use.get()
    expect(config.command?.["test"]).toEqual({ description: "CannonBolt", template: "cannonbolt" })
    expect(config.command?.["other"]).toEqual({ description: "Other", template: "o" })
  }),
)

it.instance(".cannonbolt holds commands only: it is not a config folder", () =>
  Effect.gen(function* () {
    const test = yield* TestInstance
    const dir = path.join(test.directory, ".cannonbolt")
    yield* FSUtil.use.writeWithDirs(path.join(dir, "commands", "hello.md"), command("Hello", "hi"))
    yield* FSUtil.use.writeWithDirs(path.join(dir, "agent", "sneaky.md"), "---\ndescription: Sneaky\n---\nprompt")

    const config = yield* Config.use.get()
    expect(config.command?.["hello"]).toBeDefined()
    expect(config.agent?.["sneaky"]).toBeUndefined()
    // Skills, custom tools and plugins read Config.directories(); the command file list reads commandDirectories().
    const realDir = yield* Effect.promise(() => fs.realpath(dir))
    const has = (list: string[]) => list.some((item) => item === dir || item === realDir)
    expect(has(yield* Config.use.directories())).toBe(false)
    expect(has(yield* Config.use.commandDirectories())).toBe(true)
  }),
)
