// kilocode_change - new file (CannonBolt): Settings > Indexing has no switch that does nothing
import { it } from "bun:test"
import { fixture } from "../fixtures/run"

it("has only switches that act, and saves a change where Global or Local says", () => fixture("indexing-scope"), 60_000)
