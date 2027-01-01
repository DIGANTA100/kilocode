// kilocode_change - new file (CannonBolt PV-020): Providers' "On this PC" section
// The local runtimes Gateway-Lite finds are listed with each model's size and context, how each was
// found, and a Connect button; a runtime that runs without answering says what to do.
import { describe, expect, it } from "bun:test"
import { readFileSync } from "node:fs"
import path from "node:path"
import {
  NOTHING_FOUND,
  formatContext,
  formatSize,
  foundText,
  modelFacts,
  notAnsweringText,
  runtimeSummary,
} from "../../webview-ui/agent-manager/local-runtimes"

const ROOT = path.resolve(import.meta.dir, "../..")
const modal = readFileSync(path.join(ROOT, "webview-ui/agent-manager/ProvidersModal.tsx"), "utf-8")
const css = readFileSync(path.join(ROOT, "webview-ui/agent-manager/providers-modal.css"), "utf-8")

describe("local runtime facts", () => {
  it("writes sizes in GB and MB", () => {
    expect(formatSize(4683073504)).toBe("4.7 GB")
    expect(formatSize(274290560)).toBe("274 MB")
    expect(formatSize(1000)).toBe("1 KB")
    expect(formatSize(undefined)).toBeUndefined()
    expect(formatSize(0)).toBeUndefined()
  })

  it("writes context windows the way runtimes name them", () => {
    expect(formatContext(131072)).toBe("128K context")
    // 128000 is a multiple of 1024 too: it was called "125K"
    expect(formatContext(128000)).toBe("128K context")
    expect(formatContext(1048576)).toBe("1M context")
    expect(formatContext(4096)).toBe("4K context")
    expect(formatContext(40960)).toBe("40K context")
    expect(formatContext(100000)).toBe("100K context")
    expect(formatContext(512)).toBe("512 context")
    expect(formatContext(undefined)).toBeUndefined()
  })

  it("joins what is known about a model, and says nothing when nothing is", () => {
    expect(modelFacts({ id: "m", sizeBytes: 4683073504, contextTokens: 16384 })).toBe("4.7 GB · 16K context")
    expect(modelFacts({ id: "m", contextTokens: 32768 })).toBe("32K context")
    expect(modelFacts({ id: "m" })).toBeUndefined()
  })

  it("says how each runtime was found", () => {
    expect(foundText({ baseUrl: "http://127.0.0.1:11434/v1", foundBy: ["port", "process"] })).toBe(
      "Found on port 11434",
    )
    expect(foundText({ baseUrl: "http://127.0.0.1:5005/v1", foundBy: ["process"] })).toBe(
      "Found by its process, on port 5005",
    )
    const runtime = {
      providerId: "jan",
      name: "Jan",
      baseUrl: "http://127.0.0.1:1337/v1",
      foundBy: ["port" as const],
      connected: false,
    }
    expect(runtimeSummary({ ...runtime, models: [{ id: "a" }, { id: "b" }] })).toBe("2 models · Found on port 1337")
    expect(runtimeSummary({ ...runtime, models: [] })).toBe("No model loaded · Found on port 1337")
    expect(notAnsweringText("LM Studio")).toContain("LM Studio is running, but its server doesn't answer")
    expect(NOTHING_FOUND).toContain("Ollama, LM Studio, llama.cpp, Jan or vLLM")
  })
})

describe("the On this PC section", () => {
  it("asks Gateway-Lite for the local runtimes when Providers opens and when asked again", () => {
    expect(modal).toContain('request("local.detect")')
    expect(modal).toMatch(/onMount\(\(\) => \{[^}]*detectLocal\(\)/)
    expect(modal).toContain(">Look again<")
  })

  it("says in words why it could not look, and Try again also starts Gateway-Lite", () => {
    expect(modal).toContain("Couldn't look for local runtimes. ${friendlyGatewayError(result.error)}")
    expect(modal).toContain('const retryList = () => request("providers.list", undefined, undefined, { retry: true })')
    // The loading and the failed list offer it; an empty list only asks again.
    expect(modal.match(/onClick=\{retryList\}>Try again/g)?.length).toBe(2)
  })

  it("connects a runtime at the address it was found on, then tests its models", () => {
    expect(modal).toContain('request("local.connect", runtime.providerId, undefined, { baseUrl: runtime.baseUrl })')
    const connect = modal.slice(modal.indexOf("const connectLocal = "), modal.indexOf("const connectLocal = ") + 900)
    expect(connect).toContain('openWizard(provider, "connect")')
    expect(connect).toContain("runWizardTests()")
  })

  it("shows each model's size and context, on the runtime and on the provider's model cards", () => {
    expect(modal.match(/modelFacts\(model\)/g)?.length).toBeGreaterThanOrEqual(2)
    expect(modal).toContain("notAnsweringText(")
    expect(modal).toContain("NOTHING_FOUND")
  })

  it("styles the section with the design tokens only", () => {
    const at = css.indexOf(".am-providers-local")
    expect(at).toBeGreaterThanOrEqual(0)
    const section = css.slice(at, css.indexOf("kilocode_change end (PV-020)", at))
    expect(section.length).toBeGreaterThan(0)
    expect(section).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(/i)
    expect(section).not.toMatch(/font-size:\s*\d/)
  })
})
