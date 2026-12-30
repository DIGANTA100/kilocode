// kilocode_change - new file (CannonBolt IQ-018)
import { it } from "bun:test"
import { fixture } from "../fixtures/run"

it("the strict mode switch shows, changes and never misstates the setting", () => fixture("strict-card"), 30_000)
it("the composer's menu offers only models in strict mode and asks for one", () => fixture("strict-picker"), 30_000)
