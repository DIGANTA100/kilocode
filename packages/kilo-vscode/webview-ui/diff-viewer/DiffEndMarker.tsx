import type { Component } from "solid-js"
import { useLanguage } from "../src/context/language"

// kilocode_change (CannonBolt): a plain end line; Kilo's mascot stood here
export const DiffEndMarker: Component = () => {
  const { t } = useLanguage()

  return (
    <div class="am-diff-end-marker">
      <p class="am-diff-end-text">{t("agentManager.review.endOfLongDiff")}</p>
    </div>
  )
}
