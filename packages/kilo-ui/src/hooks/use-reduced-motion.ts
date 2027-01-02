import { isHydrated } from "@solid-primitives/lifecycle"
import { createMediaQuery } from "@solid-primitives/media"
import { createHydratableSingletonRoot } from "@solid-primitives/rootless"
import { createSignal, onCleanup } from "solid-js" // kilocode_change

const query = "(prefers-reduced-motion: reduce)"

// kilocode_change start - CannonBolt: the editor's own "Reduce Motion" setting, which it marks on the page's body
function createEditorSetting() {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") return () => false
  const read = () => document.body.classList.contains("vscode-reduce-motion")
  const [value, setValue] = createSignal(read())
  const observer = new MutationObserver(() => setValue(read()))
  observer.observe(document.body, { attributeFilter: ["class"] })
  onCleanup(() => observer.disconnect())
  return value
}
// kilocode_change end

export const useReducedMotion = createHydratableSingletonRoot(() => {
  const value = createMediaQuery(query)
  const editor = createEditorSetting() // kilocode_change
  return () => !isHydrated() || value() || editor() // kilocode_change
})
