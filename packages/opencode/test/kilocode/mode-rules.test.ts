// kilocode_change - new file (CannonBolt): a rule in .cannonbolt/rules-{mode} reached every mode, and one for
// plan, spec or a mode of the user's own was never read
import { expect, test } from "bun:test"
import path from "node:path"
import z from "zod"
import { RulesMigrator } from "../../src/kilocode/rules-migrator"
import { Server } from "../../src/server/server"
import { tmpdir } from "../fixture/fixture"

const files = {
  ".cannonbolt/rules/all.md": "RULE-EVERY-MODE",
  ".cannonbolt/rules-code/code.md": "RULE-CODE",
  ".cannonbolt/rules-plan/plan.md": "RULE-PLAN",
  ".cannonbolt/rules-writer/writer.md": "RULE-WRITER",
  ".kilo/rules-architect/old.md": "RULE-ARCHITECT",
  ".kilocoderules-ask": "RULE-ASK",
}

test("each mode gets the rules for every mode and its own, and no other mode's", async () => {
  await using tmp = await tmpdir({ git: true })
  const received: string[] = []
  using llm = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      received.push(await request.text())
      const chunks = [
        { choices: [{ index: 0, delta: { role: "assistant", content: "done" } }] },
        {
          choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
          usage: { prompt_tokens: 1, completion_tokens: 1 },
        },
      ]
      return new Response(chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("") + "data: [DONE]\n\n", {
        headers: { "content-type": "text/event-stream" },
      })
    },
  })
  for (const [file, text] of Object.entries(files)) await Bun.write(path.join(tmp.path, file), text)
  await Bun.write(
    path.join(tmp.path, "kilo.json"),
    JSON.stringify({
      model: "fixture/model",
      small_model: "fixture/model",
      enabled_providers: ["fixture"],
      snapshot: false,
      provider: {
        fixture: {
          npm: "@ai-sdk/openai-compatible",
          options: { apiKey: "synthetic-fixture-key", baseURL: `${llm.url}v1` },
          models: { model: { name: "Fixture", limit: { context: 100000, output: 1000 } } },
        },
      },
      agent: { writer: { mode: "primary", description: "Writes docs", prompt: "You write docs." } },
    }),
  )
  const server = await Server.listen({ hostname: "127.0.0.1", port: 0, mdns: false })
  const headers = { "content-type": "application/json", "x-kilo-directory": tmp.path }
  const rulesOf = async (agent: string) => {
    const created = await fetch(new URL("session", server.url), { method: "POST", headers, body: "{}" })
    const session = z.object({ id: z.string() }).parse(await created.json())
    received.length = 0
    const response = await fetch(new URL(`session/${session.id}/message`, server.url), {
      method: "POST",
      headers,
      body: JSON.stringify({ agent, parts: [{ type: "text", text: "hello" }] }),
    })
    expect({ status: response.status, result: await response.text() }).toMatchObject({ status: 200 })
    return [...new Set(received.flatMap((body) => body.match(/RULE-[A-Z-]+/g) ?? []))].sort()
  }
  try {
    expect(await rulesOf("code")).toEqual(["RULE-CODE", "RULE-EVERY-MODE"])
    // Plan was called Architect once.
    expect(await rulesOf("plan")).toEqual(["RULE-ARCHITECT", "RULE-EVERY-MODE", "RULE-PLAN"])
    expect(await rulesOf("ask")).toEqual(["RULE-ASK", "RULE-EVERY-MODE"])
    expect(await rulesOf("writer")).toEqual(["RULE-EVERY-MODE", "RULE-WRITER"])
  } finally {
    await server.stop(true)
  }
}, 90_000)

test("only a file in a rules folder is a rule for one mode", () => {
  const applies = (file: string, agent: string) => RulesMigrator.appliesTo(path.resolve("/repo", file), agent)
  expect(applies(".kilocode/rules-Docs/a.md", "docs")).toBe(true)
  expect(applies(".kilocode/rules-docs/a.md", "code")).toBe(false)
  expect(applies("AGENTS.md", "code")).toBe(true)
  // A folder of the project's own with such a name is no rules folder.
  expect(applies("packages/rules-code/AGENTS.md", "ask")).toBe(true)
})
