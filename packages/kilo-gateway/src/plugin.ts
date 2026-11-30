import type { Plugin } from "@kilocode/plugin"
import { authenticateWithDeviceAuthTUI } from "./auth/device-auth-tui.js"

/**
 * Kilo Gateway Authentication Plugin
 *
 * Provides device authorization flow for Kilo Gateway
 * to integrate with OpenCode's auth system.
 *
 * This version uses the TUI-compatible flow that works with both CLI and TUI contexts.
 */
export const KiloAuthPlugin: Plugin = async (ctx) => {
  return {
    auth: {
      provider: "kilo",
      async loader(getAuth, providerInfo) {
        // Get the stored auth
        const auth = await getAuth()
        if (!auth) return {}

        // For API auth, the key is the token directly
        if (auth.type === "api") {
          return {
            kilocodeToken: auth.key,
          }
        }

        // For OAuth auth, access token contains the Kilo token
        // The accountId field is in OpenCode's Auth type but not exposed to SDK
        // so we access it as a property on the auth object
        if (auth.type === "oauth") {
          const result: Record<string, string> = {
            kilocodeToken: auth.access,
          }
          // accountId is present in OpenCode's OAuth schema but not in SDK's
          const maybeAccountId = (auth as any).accountId
          if (maybeAccountId) {
            result.kilocodeOrganizationId = maybeAccountId
          }
          return result
        }

        return {}
      },
      methods: [
        {
          type: "oauth",
          label: "CannonBolt Gateway (Device Authorization)",
          async authorize(inputs) {
            // Editor clients open the returned URL through their host API. CLI
            // clients keep the default behavior and open it from the process.
            return await authenticateWithDeviceAuthTUI({
              openBrowser: inputs?.openBrowser ?? "true",
            })
          },
        },
      ],
    },
  }
}

export default KiloAuthPlugin
