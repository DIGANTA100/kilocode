// kilocode_change - new file (CannonBolt AG-020): `/pr` drafts a pull request's title and description.
import type { Command } from "@/command"
import PULL_REQUEST from "./pull-request.txt"

export function pullRequestCommand(): Command.Info {
  return {
    name: "pr",
    description: "draft a pull request title and description [base] [create]",
    template: PULL_REQUEST,
    hints: ["$ARGUMENTS"],
  }
}
