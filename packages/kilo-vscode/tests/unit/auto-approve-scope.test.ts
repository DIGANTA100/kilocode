// kilocode_change - new file (CannonBolt AG-025): the Auto-Approve page keeps the two sets of rules apart
import { test } from "bun:test"
import { fixture } from "../fixtures/run"

test(
  "the rules for all projects and this project's rules are shown and saved apart",
  () => fixture("auto-approve-scope"),
  30_000,
)
