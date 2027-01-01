// kilocode_change - new file (CannonBolt)
import { it } from "bun:test"
import { fixture } from "../fixtures/run"

it("Try again in Combos and Usage starts a Gateway-Lite that failed to start", () => fixture("control-center-retry"), 90_000)
