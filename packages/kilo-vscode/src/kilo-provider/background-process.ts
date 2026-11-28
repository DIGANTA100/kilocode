import type { CannonBoltClient } from "@cannonbolt/sdk/v2/client"

export async function stopSessionProcesses(
  client: CannonBoltClient | null,
  sessionID: string,
  directory: string,
): Promise<void> {
  if (!client) return
  await client.backgroundProcess
    .stopSession({ sessionID, directory })
    .catch((err: unknown) => console.warn("[CannonBolt New] CannonBoltProvider: Failed to stop background processes:", err))
}
