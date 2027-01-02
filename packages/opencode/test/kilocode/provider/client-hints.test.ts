// kilocode_change - new file (CannonBolt): an error must not name a command the user doesn't have
import { afterEach, describe, expect, test } from "bun:test"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { ProviderV2 } from "@opencode-ai/core/provider"
import { APICallError } from "ai"
import { Cause, Effect, Exit } from "effect"
import { Auth } from "@/auth"
import { Config } from "@/config/config"
import { Env } from "@/env"
import { ProviderError } from "@/provider/error"
import { Provider } from "@/provider/provider"
import { disposeAllInstances } from "../../fixture/fixture"
import { testEffect } from "../../lib/effect"

const NAMES = ["KILO_CLIENT", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_GATEWAY_ID", "CLOUDFLARE_API_TOKEN", "CF_AIG_TOKEN"]
const original = NAMES.map((name) => [name, process.env[name]] as const)

afterEach(async () => {
  for (const [name, value] of original) {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
  await disposeAllInstances()
})

/** What the chat shows when a proxy answers 401 with its own page. */
function page() {
  const error = new APICallError({
    message: "Unauthorized",
    url: "http://127.0.0.1/v1/chat/completions",
    requestBodyValues: {},
    statusCode: 401,
    responseBody: "<!doctype html><html><body>Sign in</body></html>",
  })
  return ProviderError.parseAPICallError({ providerID: ProviderV2.ID.make("mine"), error }).message
}

describe("a proxy's 401 page", () => {
  test("sends a CannonBolt user to Providers", () => {
    process.env.KILO_CLIENT = "vscode"
    expect(page()).toContain("Providers")
    expect(page()).not.toContain("`kilo")
  })

  test("still names the command in the terminal", () => {
    process.env.KILO_CLIENT = "cli"
    expect(page()).toContain("kilo auth login")
  })
})

const it = testEffect(LayerNode.compile(LayerNode.group([Provider.node, Env.node, Config.node, Auth.node])))

it.instance(
  "Cloudflare AI Gateway without a token leaves the other providers alone and says what is missing",
  () =>
    Effect.gen(function* () {
      process.env.KILO_CLIENT = "vscode"
      for (const name of NAMES.slice(3)) yield* Env.use.remove(name)
      yield* Env.use.set("CLOUDFLARE_ACCOUNT_ID", "test-account")
      yield* Env.use.set("CLOUDFLARE_GATEWAY_ID", "test-gateway")
      const providers = yield* Provider.use.list()
      expect(Object.keys(providers)).toContain("mine")

      const cloudflare = providers[ProviderV2.ID.make("cloudflare-ai-gateway")]!
      const exit = yield* Provider.use.getLanguage(Object.values(cloudflare.models)[0]!).pipe(Effect.exit)
      const said = Exit.isFailure(exit) ? Cause.pretty(exit.cause) : ""
      expect(said).toContain("CLOUDFLARE_API_TOKEN (or CF_AIG_TOKEN) is required")
      expect(said).toContain("under Providers")
      expect(said).not.toContain("`kilo")
    }),
  {
    config: {
      provider: {
        mine: {
          npm: "@ai-sdk/openai-compatible",
          options: { baseURL: "http://127.0.0.1:9/v1", apiKey: "none" },
          models: { one: { name: "One" } },
        },
      },
    },
  },
)
