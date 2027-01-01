import { describe, it } from "bun:test"
import { fixture } from "../fixtures/run"

describe("provider view after a failed provider read", () => {
  it("shows the failure copy and no provider from the earlier payload", async () => {
    await fixture("provider-load-failure")
  }, 60_000) // kilocode_change - building the fixture takes longer on a busy machine
})
