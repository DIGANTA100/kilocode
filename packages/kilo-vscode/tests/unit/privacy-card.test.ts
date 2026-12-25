// kilocode_change - new file (CannonBolt SC-009)
import { it } from "bun:test"
import { fixture } from "../fixtures/run"

it("the privacy switch shows, changes and never misstates the setting", () => fixture("privacy-card"), 30_000)
