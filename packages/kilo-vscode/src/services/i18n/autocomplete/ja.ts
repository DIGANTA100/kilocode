export const dict = {
  "cannonbolt:autocomplete.statusBar.enabled": "$(kilo-logo) オートコンプリート",
  "cannonbolt:autocomplete.statusBar.snoozed": "一時停止中",
  "cannonbolt:autocomplete.statusBar.warning": "$(warning) オートコンプリート",
  "cannonbolt:autocomplete.statusBar.tooltip.basic": "CannonBolt AI オートコンプリート",
  "cannonbolt:autocomplete.statusBar.tooltip.noUsableProvider":
    "**オートコンプリートモデルが設定されていません**\n\nオートコンプリートを有効にするには、次の対応プロバイダーのいずれかを含むプロファイルを追加してください: {{providers}}。\n\n[設定を開く]({{command}})",
  "cannonbolt:autocomplete.statusBar.tooltip.completionSummary":
    "{{startTime}} から {{endTime}} までに {{count}} 件の補完を実行し、合計コストは {{cost}} でした。",
  "cannonbolt:autocomplete.statusBar.tooltip.providerInfo":
    "オートコンプリートは {{provider}} 経由の {{model}} によって提供されています。",
  "cannonbolt:autocomplete.statusBar.cost.zero": "$0.00",
  "cannonbolt:autocomplete.statusBar.cost.lessThanCent": "<$0.01",
  "cannonbolt:autocomplete.codeAction.title": "CannonBolt AI: 提案された編集",
  "cannonbolt:autocomplete.incompatibilityExtensionPopup.message":
    "CannonBolt AI オートコンプリートは GitHub Copilot との競合によりブロックされています。修正するには、Copilot のインライン提案を無効にする必要があります。",
  "cannonbolt:autocomplete.incompatibilityExtensionPopup.disableCopilot": "Copilot を無効化",
  "cannonbolt:autocomplete.incompatibilityExtensionPopup.disableInlineAssist": "オートコンプリートを無効化",
  "cannonbolt:autocomplete.creditsExhausted.message":
    "CannonBolt AI オートコンプリートは一時停止されました。考えられる原因: CannonBolt アカウントに残りクレジットがない、または設定済みの API キー (BYOK) がクォータ上限に達しています。オートコンプリートを再開するには、CannonBolt クレジットを追加するか API キー設定を確認してください。",
  "cannonbolt:autocomplete.creditsExhausted.addCredits": "クレジットを追加",
  "cannonbolt:autocomplete.authError.message":
    "CannonBolt AI オートコンプリートは認証の問題により一時停止されました。考えられる原因: CannonBolt にサインインしていない、または API キー (BYOK) が無効または不足しています。再度サインインするか、プロバイダーの API キー設定を確認してください。",
}
