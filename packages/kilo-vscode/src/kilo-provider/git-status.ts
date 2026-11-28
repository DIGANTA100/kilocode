import type { CannonBoltClient } from "@cannonbolt/sdk/v2/client"

export async function hasGit(client: CannonBoltClient, directory: string): Promise<boolean> {
  return Promise.resolve()
    .then(() => client.project.current({ directory }))
    .then((r) => r.data?.vcs === "git")
    .catch(() => false)
}
