// kilocode_change - new file (CannonBolt): a model that several providers offer comes from the user's own gateway.
import { expect, test } from "bun:test"
import { selectModel } from "@/kilocode/tool/model-selection"

type Providers = Parameters<typeof selectModel>[1]

const providers = Object.fromEntries(
  ["other", "kilo", "cannonbolt"].map((id) => [id, { id, models: { m: { id: "m", providerID: id, name: "Shared", variants: {} } } }]),
) as unknown as Providers

test("the current turn's provider first, then the CannonBolt gateway", () => {
  expect(selectModel({ model: "Shared" }, providers)).toMatchObject({ model: { providerID: "cannonbolt" } })
  expect(selectModel({ model: "Shared" }, providers, undefined, "other")).toMatchObject({
    model: { providerID: "other" },
  })
  const { cannonbolt: _, ...rest } = providers
  expect(selectModel({ model: "Shared" }, rest)).toMatchObject({ model: { providerID: "kilo" } })
})
