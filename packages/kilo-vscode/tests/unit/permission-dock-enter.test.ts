// kilocode_change - new file (CannonBolt SC-010): an approval is never given by accident
import { test } from "bun:test"
import { fixture } from "../fixtures/run"

test("Enter meant for a message doesn't approve a waiting command", () => fixture("permission-dock-enter"), 30_000)
