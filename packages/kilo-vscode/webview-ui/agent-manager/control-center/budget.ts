// kilocode_change - new file (CannonBolt GW-026): spend and budgets in words. Gateway-Lite works out the amounts.

/** included: a plan or this PC pays. free: the key is on a free plan. paid: tokens cost money. */
export type Billing = "included" | "free" | "paid"

/** `GET /admin/budget`. Amounts are USD. */
export interface Budget {
  daily: number | null
  monthly: number | null
  action: "warn" | "block"
  /** Providers whose key you marked as free. */
  free: string[]
  todayUsd: number
  monthUsd: number
  state: "ok" | "near" | "reached"
  billing: Record<string, Billing>
}

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })

/** 0 → "$0.00", 0.0004 → "< $0.01", 1234.5 → "$1,234.50". */
export function formatUsd(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "$0.00"
  return value < 0.01 ? "< $0.01" : dollars.format(value)
}

const answers = (count: number) => `${count} ${count === 1 ? "answer" : "answers"}`

/** An amount beside a row: a dash when all it could say is that the price is unknown. */
export function spendText(cost: number, unpriced: number): string {
  if (cost <= 0 && unpriced > 0) return "—"
  return unpriced > 0 ? `${formatUsd(cost)} +` : formatUsd(cost)
}

/** What an amount leaves out, for a tooltip. */
export function unpricedNote(unpriced: number): string | undefined {
  return unpriced > 0 ? `${answers(unpriced)} not counted: the model's price is not known` : undefined
}

/** What was typed as a limit: an amount, null for no limit, or undefined when it is neither. */
export function parseLimit(text: string): number | null | undefined {
  const plain = text.trim().replace(/^\$\s*/, "")
  if (!plain) return null
  // 1,000.50 is an amount; 1,5 could be 1.50 or 15, so it is asked again instead of guessed.
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(plain)) return undefined
  const value = Number(plain.replaceAll(",", ""))
  return value > 0 && value <= 1_000_000 ? value : undefined
}

export const limitText = (limit: number | null): string => (limit === null ? "" : String(limit))

/** The line under the card's title. */
export function budgetText(budget: Pick<Budget, "daily" | "monthly" | "action" | "state">): string {
  if (budget.daily === null && budget.monthly === null)
    return "No limit is set. CannonBolt only counts what paid models cost."
  const stop = budget.action === "block"
  if (budget.state === "reached")
    return stop
      ? "Used up: only free and local models answer now."
      : "Used up. Paid models still answer, because the budget only warns."
  if (budget.state === "near") return "80% or more is used."
  return stop
    ? "When it is used up, only free and local models answer."
    : "When it is nearly used up, the AI Pool in the status bar says so."
}
