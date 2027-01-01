export * as KiloOauthCallbackPage from "./page"

import { OauthCallbackPage, type CallbackPageOptions } from "../../oauth/page"

const MARK = `<svg class="wordmark" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 28" fill="none" aria-label="CannonBolt" role="img">
        <text x="75" y="21" text-anchor="middle" fill="currentColor" font-family="system-ui, -apple-system, sans-serif" font-size="24" font-weight="600">CannonBolt</text>
      </svg>`

function brand(page: string) {
  return page.replace(/<svg class="wordmark"[\s\S]*?<\/svg>/, MARK).replaceAll("OpenCode", "CannonBolt")
}

export function success(options?: CallbackPageOptions) {
  return brand(OauthCallbackPage.success(options))
}

export function error(detail: string, options?: CallbackPageOptions) {
  return brand(OauthCallbackPage.error(detail, options))
}
