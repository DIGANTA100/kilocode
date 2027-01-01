import { describe, it } from "bun:test"
import { fixture } from "../fixtures/run"

describe("provider view after a failed provider read", () => {
  it("shows the failure copy and no provider from the earlier payload", async () => {
    await fixture("provider-load-failure")
  }, 120_000) // kilocode_change - it waits for real timers, 9 to 60 seconds on a busy machine
})
