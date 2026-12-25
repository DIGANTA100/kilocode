// kilocode_change - new file (CannonBolt AG-029): the agents whose model Settings > Models can set.
import type { AgentInfo } from "../../types/messages"

export const isSubagent = (agent: Pick<AgentInfo, "mode">) => agent.mode === "subagent"

/** The modes the user picks, then the sub-agents they hand work to. Hidden ones, such as the title writer, stay out. */
export function agentsWithModel(modes: AgentInfo[], all: AgentInfo[]) {
  return [...modes, ...all.filter((agent) => isSubagent(agent) && !agent.hidden)]
}
