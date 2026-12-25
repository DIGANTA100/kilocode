// kilocode_change - new file (CannonBolt AG-025): the sidebar's Settings button opens the settings
import { test } from "bun:test"
import { fixture } from "../fixtures/run"

test(
  "Settings opens the agent's settings for the project being worked on",
  () => fixture("agent-settings-button"),
  30_000,
)
