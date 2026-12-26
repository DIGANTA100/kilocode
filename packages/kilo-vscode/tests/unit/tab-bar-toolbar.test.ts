// kilocode_change - new file (CannonBolt AG-021)
import { it } from "bun:test"
import { fixture } from "../fixtures/run"

it("keeps the toolbar of a worktree with one session", () => fixture("tab-bar-toolbar"), 30_000)
