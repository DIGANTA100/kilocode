// kilocode_change - new file (CannonBolt PV-014): one connect wizard for every provider: what it gives and costs, sign-in or key, then a live test that adds the working models to Agent

/** How a provider is connected. */
export type ConnectMethod = "oauth" | "device" | "key" | "local"

/** What the first step of the wizard says about a provider. */
export type ConnectGuide = {
  method: ConnectMethod
  /** What connecting gives. */
  gives: string
  /** What it costs, as the provider's own pages state it. */
  cost: string
  /** The provider's official page for a key or a sign-up, opened in the browser. */
  keyPage?: { url: string; label: string }
  /** Anything else to know before connecting. */
  note?: string
}

/** The fields of a provider the wizard reads (Gateway-Lite's /admin/providers entry). */
export type WizardProvider = {
  id: string
  friendlyName: string
  type?: string
  authStyle?: string
  baseUrl?: string
  accounts: Array<{ id?: string; hasKey: boolean }>
  models: WizardModel[]
}
export type WizardModel = {
  id: string
  visible?: boolean
  verified?: boolean
  agentEnabled?: boolean
  chatEligible?: boolean
}

// Each line is sourced from the provider's own pages (see the PV-014 pull request). Plans that need an
// account name no price: what they include changes, and the provider's page says it.
const GUIDES: Record<string, ConnectGuide> = {
  "codebuddy-intl": {
    method: "device",
    gives: "CodeBuddy's models, with your CodeBuddy account.",
    cost: "Uses your CodeBuddy plan's limits.",
  },
  "openai-codex": {
    method: "oauth",
    gives: "OpenAI's Codex models, with your ChatGPT account.",
    cost: "Uses your ChatGPT plan's Codex limits.",
  },
  "grok-build": {
    method: "device",
    gives: "xAI's Grok Build models, with your xAI account.",
    cost: "Uses your xAI plan's limits.",
  },
  gemini: {
    method: "key",
    gives: "Google's Gemini models through the Gemini API.",
    cost: "Free tier with rate limits; Pro models need a paid plan. Google may use free-tier prompts to improve its products.",
    keyPage: { url: "https://aistudio.google.com/apikey", label: "Get a key in Google AI Studio" },
  },
  antigravity: {
    method: "oauth",
    gives: "The models in Google Antigravity, with your Google account.",
    cost: "Uses your Google account's Antigravity limits.",
  },
  openrouter: {
    method: "key",
    gives: "Many labs' models through one key.",
    cost: "Models marked :free cost nothing (50 requests a day; 1,000 after buying 10 credits). Other models are paid from credits.",
    keyPage: { url: "https://openrouter.ai/keys", label: "Create a key on OpenRouter" },
    note: "OpenRouter recommends a credit limit on every key.",
  },
  groq: {
    method: "key",
    gives: "Fast hosted open-weight models on Groq.",
    cost: "Free plan with rate limits; the Developer plan needs a payment method.",
    keyPage: { url: "https://console.groq.com/keys", label: "Create a key in the Groq console" },
  },
  cerebras: {
    method: "key",
    gives: "Fast hosted open-weight models on Cerebras.",
    cost: "A one-time $5 credit for 30 days after you add a payment method; Cerebras says it doesn't move you to paid use on its own.",
    keyPage: { url: "https://cloud.cerebras.ai", label: "Get a key in Cerebras Cloud" },
  },
  nvidia: {
    method: "key",
    gives: "Models hosted in NVIDIA's API catalog.",
    cost: "Free inference for development and prototyping, with an NVIDIA Developer account.",
    keyPage: { url: "https://build.nvidia.com", label: "Open NVIDIA's catalog, then Get API Key on a model page" },
  },
  mistral: {
    method: "key",
    gives: "Mistral's models through La Plateforme.",
    cost: "Needs a Mistral plan with API access (billing set up in the console).",
    keyPage: { url: "https://console.mistral.ai/api-keys", label: "Create a key in the Mistral console" },
  },
  "github-copilot": {
    method: "device",
    gives: "GitHub Copilot's models, with your GitHub account.",
    cost: "Copilot Free costs nothing (2,000 completions a month, models picked automatically); paid Copilot plans give more.",
  },
  cursor: {
    method: "oauth",
    gives: "Cursor's models, with your Cursor account.",
    cost: "Uses your Cursor plan's limits.",
  },
  github: {
    method: "key",
    gives: "GitHub Models, with a GitHub token.",
    cost: "No longer offered.",
    note: "GitHub retired GitHub Models on 30 July 2026, so a new token won't connect.",
  },
  ollama: {
    method: "local",
    gives: "Models you run on this PC with Ollama.",
    cost: "Free: the models run on this PC.",
    keyPage: { url: "https://ollama.com", label: "Get Ollama" },
  },
  lmstudio: {
    method: "local",
    gives: "Models you run on this PC with LM Studio.",
    cost: "Free plan for local models.",
    keyPage: { url: "https://lmstudio.ai", label: "Get LM Studio" },
  },
  custom: { method: "key", gives: "Any OpenAI-compatible service you choose.", cost: "Set by that service." },
}

/** What the wizard says about a provider; one it doesn't know is connected with a key, or locally. */
export function connectGuide(
  provider: Pick<WizardProvider, "id" | "friendlyName" | "type" | "authStyle">,
): ConnectGuide {
  const known = GUIDES[provider.id]
  if (known) return known
  if (provider.type === "local" || provider.authStyle === "none") {
    return {
      method: "local",
      gives: `Models you run on this PC with ${provider.friendlyName}.`,
      cost: "Free: the models run on this PC.",
    }
  }
  return { method: "key", gives: `${provider.friendlyName}'s models.`, cost: `Set by ${provider.friendlyName}.` }
}

export type WizardStep = "about" | "connect" | "test"
export const WIZARD_STEPS: WizardStep[] = ["about", "connect", "test"]

/** The step names the wizard shows, for a connect method. */
export function stepLabels(method: ConnectMethod): Record<WizardStep, string> {
  const connect = method === "key" ? "Add key" : method === "local" ? "Find it" : "Sign in"
  return { about: "About", connect, test: "Test and add" }
}

/** "1 model", "3 models": a count and its noun, for the wizard's sentences. */
export function countText(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`
}

/** How the About step says the provider connects. */
export function methodText(method: ConnectMethod): string {
  if (method === "oauth") return "Sign in with your account in the browser. Gateway-Lite keeps the tokens."
  if (method === "device")
    return "Sign in in the browser, with a code if it asks for one. Gateway-Lite keeps the tokens."
  if (method === "local") return "Nothing to sign in to: Gateway-Lite talks to it on this PC."
  return "Paste an API key. Gateway-Lite keeps it and leaves it out of its metadata files."
}

/** Accounts that hold a credential: a new one means the connect step worked. */
export function accountsWithKey(provider: Pick<WizardProvider, "accounts"> | undefined): number {
  return provider?.accounts.filter((account) => account.hasKey).length ?? 0
}

/** Whether the provider has gained an account since the wizard counted `before`. */
export function connectedSince(before: number, provider: Pick<WizardProvider, "accounts"> | undefined): boolean {
  return accountsWithKey(provider) > before
}

/** What stops the key form from saving, or undefined. The label is optional everywhere. */
export function keyFormProblem(form: { secret: string }): string | undefined {
  return form.secret.trim() ? undefined : "Paste the API key to continue."
}

/** Models a test can be run on: chat models, and one of Antigravity's Gemini 4 Hydrogen levels. */
export function testableModels<M extends WizardModel>(provider: { id: string; models: M[] }): M[] {
  return provider.models.filter(
    (model) =>
      model.chatEligible !== false &&
      (provider.id !== "antigravity" ||
        !/^gemini-4-hydrogen(?:-(?:xhigh|high|medium|low))?$/.test(model.id) ||
        model.id === "gemini-4-hydrogen-high"),
  )
}

/** The wizard tests at most this many models; a provider that lists more is tested from its page. */
export const WIZARD_TEST_LIMIT = 12

/** The models the wizard tests: visible testable ones first, at most WIZARD_TEST_LIMIT. */
export function wizardTestModels<M extends WizardModel>(
  provider: { id: string; models: M[] },
  limit = WIZARD_TEST_LIMIT,
): M[] {
  const models = testableModels(provider)
  const visible = models.filter((model) => model.visible !== false)
  return [...visible, ...models.filter((model) => model.visible === false)].slice(0, limit)
}

/** Tested models that passed and aren't in Agent yet: what the last step offers to add. */
export function modelsToAdd<M extends WizardModel>(
  provider: { models: M[] },
  tested: string[],
  passed: (modelId: string) => boolean,
): M[] {
  const ids = new Set(tested)
  return provider.models.filter(
    (model) =>
      ids.has(model.id) &&
      model.chatEligible !== false &&
      model.agentEnabled !== true &&
      (model.verified === true || passed(model.id)),
  )
}

/** The accounts the wizard added: those with a key now that had none when it opened. */
export function accountsAdded(before: string[], provider: Pick<WizardProvider, "accounts"> | undefined): string[] {
  return (provider?.accounts ?? []).flatMap((account) =>
    account.hasKey && account.id && !before.includes(account.id) ? [account.id] : [],
  )
}

/**
 * Tested models already in Agent that answered just now (GW-038): nothing to add, but no failure either.
 * A test tries every account, so the answer must come from an account the wizard `added`: another key's
 * success says nothing about the new one. A provider without accounts has none to compare.
 */
export function answeredInAgent(
  provider: { models: WizardModel[] },
  tested: string[],
  result: (modelId: string) => { ok: boolean; accounts?: string[] } | undefined,
  added: string[],
): number {
  const ids = new Set(tested)
  return provider.models.filter((model) => {
    if (!ids.has(model.id) || model.chatEligible === false || model.agentEnabled !== true) return false
    const found = result(model.id)
    if (!found?.ok) return false
    return !added.length || !found.accounts || found.accounts.some((id) => added.includes(id))
  }).length
}

/** The last step's result in words: `offer` models can be added, `inAgent` more answered and are in Agent already. */
export function wizardResultText(tested: number, offer: number, inAgent: number): string {
  if (!offer && !inAgent)
    return `None of the ${countText(tested, "tested model")} answered. Check the credential, or test models from the provider's model list.`
  const answered = `${offer + inAgent} of ${countText(tested, "tested model")} answered.`
  if (!offer) return `${answered} ${inAgent === 1 ? "It is" : "They are"} already in Agent.`
  if (!inAgent) return `${answered} Add them to Agent:`
  return `${answered} ${inAgent} ${inAgent === 1 ? "is" : "are"} already in Agent. Add the rest:`
}
