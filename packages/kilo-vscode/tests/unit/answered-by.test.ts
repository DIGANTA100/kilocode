// kilocode_change - new file (CannonBolt IQ-009): the chat shows which model answered when a gateway
// combo fell back to another model than the one picked.
import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { answeredBy, modelName, showsAnsweredBy } from "../../webview-ui/src/utils/answered-by"
import type { Part, Provider } from "../../webview-ui/src/types/messages"
import { dict as en } from "../../webview-ui/src/i18n/en"

const message = { providerID: "cannonbolt", modelID: "cannonbolt/coding" }
const base = { sessionID: "s", messageID: "m" }
const text = (id: string): Part => ({ ...base, id, type: "text", text: "hi" }) as Part
const step = (id: string, modelID?: string, providerID = "cannonbolt"): Part =>
  ({ ...base, id, type: "step-finish", ...(modelID ? { model: { providerID, modelID } } : {}) }) as Part

describe("which model answered", () => {
  it("is nothing when every step was answered by the model picked", () => {
    expect(answeredBy([text("t1"), step("f1"), step("f2", "cannonbolt/coding")], message)).toBeUndefined()
  })

  it("names the model a fallen-back step came from, anchored at the last such step", () => {
    expect(answeredBy([step("f1", "b/small"), text("t1"), step("f2")], message)).toEqual({
      anchor: "f1",
      providerID: "cannonbolt",
      models: ["b/small"],
    })
  })

  it("names each model once, in order, when several steps fell back", () => {
    const parts = [step("f1", "b/small"), step("f2", "c/tiny"), step("f3", "b/small"), step("f4")]
    expect(answeredBy(parts, message)).toEqual({
      anchor: "f3",
      providerID: "cannonbolt",
      models: ["b/small", "c/tiny"],
    })
  })

  it("counts the same model id under another provider as another model", () => {
    expect(answeredBy([step("f1", "cannonbolt/coding", "other")], message)?.models).toEqual(["cannonbolt/coding"])
  })
})

describe("where the badge goes", () => {
  const found = { anchor: "f9", providerID: "cannonbolt", models: ["b/small"] }

  it("is the row that holds its step, so a message split into rows shows it once", () => {
    expect(showsAnsweredBy(found, [text("t1"), step("f8")])).toBe(false)
    expect(showsAnsweredBy(found, [text("t2"), step("f9")])).toBe(true)
  })

  it("is the message itself when it is not split into rows, and nowhere without a fallback", () => {
    expect(showsAnsweredBy(found, undefined)).toBe(true)
    expect(showsAnsweredBy(undefined, undefined)).toBe(false)
  })
})

describe("the names it shows", () => {
  const providers = {
    cannonbolt: { id: "cannonbolt", name: "CannonBolt Gateway-Lite", models: { "b/small": { name: "Small B" } } },
  } as unknown as Record<string, Provider>

  it("uses the provider's name for the model, or the model id", () => {
    expect(modelName(providers, "cannonbolt", "b/small")).toBe("Small B")
    expect(modelName(providers, "cannonbolt", "c/tiny")).toBe("c/tiny")
    expect(modelName(undefined, "cannonbolt", "b/small")).toBe("b/small")
  })

  it("has English text that names both models", () => {
    expect(en["chat.answeredBy"]).toContain("{{models}}")
    expect(en["chat.answeredBy.tooltip"]).toContain("{{picked}}")
    expect(en["chat.answeredBy.tooltip"]).toContain("{{models}}")
  })

  it("is shown by the assistant message after its parts", () => {
    const source = readFileSync(join(__dirname, "../../webview-ui/src/components/chat/AssistantMessage.tsx"), "utf8")
    expect(source).toContain("answeredBy(all, props.message)")
    expect(source).toContain("showsAnsweredBy(found, props.parts)")
    expect(source.indexOf('data-component="assistant-answered-by"')).toBeGreaterThan(source.lastIndexOf("</For>"))
  })
})
