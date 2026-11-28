// English runtime translations for autocomplete (cannonbolt:autocomplete.* namespace)
// Source: src/i18n/locales/en/cannonbolt.json → "autocomplete" section

export const dict = {
  "cannonbolt:autocomplete.statusBar.enabled": "$(kilo-logo) Autocomplete",
  "cannonbolt:autocomplete.statusBar.snoozed": "snoozed",
  "cannonbolt:autocomplete.statusBar.warning": "$(warning) Autocomplete",
  "cannonbolt:autocomplete.statusBar.tooltip.basic": "CannonBolt AI Autocomplete",
  "cannonbolt:autocomplete.statusBar.tooltip.noUsableProvider":
    "**No autocomplete model configured**\n\nTo enable autocomplete, add a profile with one of these supported providers: {{providers}}.\n\n[Open Settings]({{command}})",
  "cannonbolt:autocomplete.statusBar.tooltip.completionSummary":
    "Performed {{count}} completions between {{startTime}} and {{endTime}}, for a total cost of {{cost}}.",
  "cannonbolt:autocomplete.statusBar.tooltip.providerInfo": "Autocompletions provided by {{model}} via {{provider}}.",
  "cannonbolt:autocomplete.statusBar.cost.zero": "$0.00",
  "cannonbolt:autocomplete.statusBar.cost.lessThanCent": "<$0.01",
  "cannonbolt:autocomplete.codeAction.title": "CannonBolt AI: Suggested Edits",
  "cannonbolt:autocomplete.incompatibilityExtensionPopup.message":
    "The CannonBolt AI Autocomplete is being blocked by a conflict with GitHub Copilot. To fix this, you must disable Copilot's inline suggestions.",
  "cannonbolt:autocomplete.incompatibilityExtensionPopup.disableCopilot": "Disable Copilot",
  "cannonbolt:autocomplete.incompatibilityExtensionPopup.disableInlineAssist": "Disable Autocomplete",
  "cannonbolt:autocomplete.creditsExhausted.message":
    "CannonBolt AI Autocomplete has been paused. Possible causes: your CannonBolt account has no remaining credits, or your configured API key (BYOK) has reached its quota limit. Add CannonBolt credits or check your API key configuration to resume autocomplete.",
  "cannonbolt:autocomplete.creditsExhausted.addCredits": "Add Credits",
  "cannonbolt:autocomplete.authError.message":
    "CannonBolt AI Autocomplete has been paused due to an authentication issue. Possible causes: you are not signed in to CannonBolt, or your API key (BYOK) is invalid or missing. Please sign in again or check your provider API key settings.",
}
