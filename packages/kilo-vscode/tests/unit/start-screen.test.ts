// kilocode_change - new file (CannonBolt): the start screen, and the composer's one model control
import { describe, expect, it } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { filled, SUGGESTIONS } from "../../webview-ui/src/utils/prompt-suggestions"

const webview = path.resolve(import.meta.dir, "../../webview-ui")
const source = (file: string) => readFileSync(path.join(webview, file), "utf8")

describe("the start screen", () => {
  it("a suggestion replaces an untouched one and never typed words", () => {
    expect(filled("", undefined, "Fix a bug")).toBe("Fix a bug")
    expect(filled("Fix a bug", "Fix a bug", "Write tests")).toBe("Write tests")
    expect(filled("In the parser:", "Fix a bug", "Write tests")).toBe("In the parser:\n\nWrite tests")
    expect(filled("In the parser:\n", undefined, "Write tests")).toBe("In the parser:\nWrite tests")
  })

  it("shows the suggestions, and the composer only fills in the text", () => {
    expect(source("src/components/chat/WelcomeEmptyState.tsx")).toContain("<PromptSuggestions />")
    const code = source("src/components/chat/PromptInput.tsx")
    const start = code.indexOf("const onFillPrompt")
    const handler = code.slice(start, code.indexOf("window.addEventListener(FILL_PROMPT", start))
    expect(handler).toContain("filled(text(), suggestion, next)")
    expect(handler).not.toMatch(/send/i)
  })

  it("the heading is visible in Agent mode too", () => {
    const rule = source("agent-manager/agent-manager.css").match(/\.am-layout \.cb-welcome-heading \{[^}]*\}/)?.[0]
    expect(rule).toBeDefined()
    expect(rule).not.toContain("display: none")
  })

  it("every language says what the shortcut in the composer does, and has the suggestions", () => {
    const dir = path.join(webview, "src/i18n")
    const files = readdirSync(dir).filter((file) => /^[a-z]{2,3}\.ts$/.test(file))
    expect(files.length).toBe(21)
    for (const file of files) {
      const code = readFileSync(path.join(dir, file), "utf8")
      const hint = code.match(/"prompt\.placeholder\.hint": (".*")/)?.[1] ?? ""
      expect(hint, file).toContain("{{key}}")
      expect(hint, file).toContain("{{action}}")
      for (const { key } of SUGGESTIONS) expect(code, file).toContain(`"${key}":`)
    }
  })
})

describe("the composer's model control", () => {
  it("is the only one in the composer, and /models opens it", () => {
    const composer = source("src/components/chat/PromptInput.tsx")
    expect(composer).toContain("<ProviderModelsSelector")
    expect(composer).not.toContain("<ModelSelector ")
    const code = source("src/components/chat/ProviderModelsSelector.tsx")
    expect(code).toContain('window.addEventListener("openModelPicker", onOpenPicker)')
    expect(code).toContain("directModels(provider.models(), provider.connected())")
  })

  it("the agent's accent is a colour every CannonBolt theme sets", () => {
    // tab.activeBorderTop is transparent since the tabs became pills: marks and ticks drawn with it vanished.
    for (const file of ["agent-manager/agent-manager.css", "src/styles/prompt-input.css", "src/styles/welcome.css"])
      expect(source(file), file).not.toContain("tab-activeBorderTop")
  })

  it("pickers list served models, while an old session keeps its model's name", () => {
    const code = source("src/context/provider.tsx")
    expect(code).toContain("catalog().filter((model) => isServed(providers(), model.providerID, model.id))")
    expect(code).toContain("return _findModel(catalog(), selection)")
  })
})

describe("tool cards", () => {
  const css = source("src/styles/tool-cards.css")

  it("are shared by Agent mode and the AI chat", () => {
    expect(source("src/styles/chat.css")).toContain('@import "./tool-cards.css"')
    expect(css).not.toContain(".am-layout")
    // Colours only Agent mode defines need the editor's as a fallback.
    for (const use of css.match(/var\(--cb-[a-z-]+[,)]/g) ?? []) expect(use).toEndWith(",")
  })

  it("a tool wrapped twice is one card", () => {
    expect(css).toMatch(/:not\(\s*:has\(\[data-component="tool-part-wrapper"\]\)\s*\)/)
  })
})

describe("a request from the Home page", () => {
  it("waits for the agent's page and its restored tabs, then only fills a new session's composer", () => {
    const code = source("../src/extension.ts")
    const start = code.indexOf('"cannonbolt.agent.compose"')
    const handler = code.slice(start, code.indexOf("kilocode_change end", start))
    expect(start).toBeGreaterThan(0)
    expect(handler.indexOf("waitForReady()")).toBeLessThan(handler.indexOf('"agentManager.homeRequest"'))
    expect(handler).not.toContain("triggerTask")
    const app = source("../webview-ui/agent-manager/AgentManagerApp.tsx")
    expect(app).toContain('msg.type === "agentManager.homeRequest") setHomeRequest(msg.text)')
    const from = app.indexOf("const text = homeRequest()")
    const effect = app.slice(from, app.indexOf("kilocode_change end", from))
    // Before the tabs are back, a new session would be dropped with the text in it.
    expect(effect).toContain("if (text === undefined || !loaded()) return")
    // A session of its own first, so the text never lands in an old conversation.
    const draft = effect.indexOf("if (!activePendingId()) addPendingTab()")
    expect(draft).toBeGreaterThan(0)
    expect(draft).toBeLessThan(effect.indexOf("appendChatBoxMessage"))
  })
})
